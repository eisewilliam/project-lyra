import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { releaseAnimation } from './release-animation';

/**
 * How one lyric line hands over to the next:
 * - `conveyor`: the next line rises into the current slot and sharpens into
 *   the current-line style, the old line rises out, and a new next line
 *   rises in from below;
 * - `enter`: any other change (a seek, a skipped line, the first line): the
 *   old line rises out and the new lines rise in;
 * - `fade`: the same changes under Reduce Motion or Battery saver, as a
 *   short crossfade in place;
 * - `none`: nothing moves (peek, hidden surface, no text).
 *
 * A line with no `text` (a vocal countdown) hands over its next line but
 * leaves without an outgoing copy.
 *
 * Lines that change this way must not also play a CSS entrance.
 */
export type LineHandoffKind = 'none' | 'enter' | 'conveyor' | 'fade';

export type LineHandoffSelectors = { current: string; next: string };

export const MARQUEE_LINES: LineHandoffSelectors = {
  current: ':scope > .panel-lyric-active',
  next: ':scope > .panel-lyric-next:not(.lyric-handoff-ghost)',
};
export const KARAOKE_LINES: LineHandoffSelectors = {
  current: ':scope > .karaoke-current-stage > .karaoke-current',
  next: ':scope > .karaoke-next:not(.lyric-handoff-ghost)',
};

type Lines = {
  key: string;
  text: string;
  next: string;
  /** The current line is a placeholder before the first lyric. */
  preroll: boolean;
  live: boolean;
};

type HandoffState = Lines & {
  seq: number;
  kind: LineHandoffKind;
  /** The old current line, redrawn as an overlay while it leaves. */
  outgoing: { text: string; preroll: boolean } | null;
  /** The old next line, shown while it turns into the current line. */
  ghost: string | null;
  nextChanged: boolean;
};

/** A line's box in the stack, and the height of its text without padding. */
type Slot = { top: number; left: number; width: number; height: number; lineHeight: number };

/** The main window's lyric reel curve, so a line moves the same way on every
 * surface; an ease-out would cover most of the distance in the first frames. */
const REEL = 'cubic-bezier(0.4, 0, 0.2, 1)';
const MOVE_MS = 400;
const FADE_MS = 100;
/** Opacity runs linearly in time; these are fractions of MOVE_MS. The swap
 * from next-line to current-line style happens mid-travel, where the line
 * moves fastest. */
const SWAP_FROM = 0.15;
const SWAP_TO = 0.6;
const LEAVE_BY = 0.5;

/** Where an element's box sits in the stack, through any positioned
 * wrapper between them; transforms don't count. */
function offsetIn(el: Element | null, stack: HTMLElement): { top: number; left: number } {
  let top = 0;
  let left = 0;
  for (let n = el as HTMLElement | null; n && n !== stack; n = n.offsetParent as HTMLElement | null) {
    top += n.offsetTop;
    left += n.offsetLeft;
  }
  return { top, left };
}

function slotOf(el: HTMLElement, stack: HTMLElement): Slot {
  const style = getComputedStyle(el);
  const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
  return { ...offsetIn(el, stack), width: el.offsetWidth, height: el.offsetHeight, lineHeight: el.clientHeight - padding };
}

/** Puts an overlay over a recorded slot, from wherever it is positioned. */
function place(el: HTMLElement | null, slot: Slot | null, stack: HTMLElement) {
  if (!el || !slot) return;
  const base = offsetIn(el.offsetParent, stack);
  el.style.top = `${slot.top - base.top}px`;
  el.style.left = `${slot.left - base.left}px`;
  el.style.width = `${slot.width}px`;
}

function centre(slot: Slot): number {
  return slot.top + slot.height / 2;
}

function isCalm(): boolean {
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return reduce || document.documentElement.dataset.lowPower === 'true';
}

/** Where an element's text is laid out, whatever its box. */
function textRect(el: HTMLElement): DOMRect {
  const range = document.createRange();
  range.selectNodeContents(el);
  return range.getBoundingClientRect();
}

/** The transform, from the element's top-left corner, that lays its text at
 * `from` over the text at `to`. */
function toward(el: HTMLElement, from: DOMRect, to: DOMRect) {
  const box = el.getBoundingClientRect();
  const k = to.width / from.width;
  const x = to.left - box.left - k * (from.left - box.left);
  const y = (to.top + to.bottom) / 2 - box.top - k * ((from.top + from.bottom) / 2 - box.top);
  return { k, x, transform: `translate(${x}px, ${y}px) scale(${k})` };
}

function isLeftAligned(el: HTMLElement): boolean {
  const align = getComputedStyle(el).textAlign;
  return align !== 'center' && align !== 'right' && align !== 'end';
}

function handOver(prev: HandoffState, cur: Lines, nextVisible: boolean): HandoffState {
  // A new key is a new line even with the same text: a repeated line's
  // words start over.
  const nextChanged = !prev.live || prev.next !== cur.next;
  const base: HandoffState = { ...cur, seq: prev.seq + 1, kind: 'none', outgoing: null, ghost: null, nextChanged };
  if (!cur.live || !cur.text) return base;
  const shownNext = prev.live && nextVisible && prev.next !== '' ? prev.next : null;
  let kind: LineHandoffKind = 'enter';
  if (isCalm()) kind = 'fade';
  else if (shownNext === cur.text) kind = 'conveyor';
  return {
    ...base,
    kind,
    outgoing: prev.live && prev.text ? { text: prev.text, preroll: prev.preroll } : null,
    ghost: kind === 'conveyor' || (kind === 'fade' && nextChanged) ? shownNext : null,
  };
}

/**
 * Animates the change from one current line to the next inside a lyric
 * stack. The view renders `outgoing` and `ghost` as overlays in the stack
 * (the stack or a wrapper in it must be positioned); this hook places and
 * animates them.
 */
export function useLineHandoff({
  stackRef,
  selectors,
  nextVisible,
  ...lines
}: Readonly<Lines & {
  stackRef: RefObject<HTMLElement | null>;
  selectors: LineHandoffSelectors;
  /** The layout shows a next line (false in one-line layouts). */
  nextVisible: boolean;
}>) {
  const [state, setState] = useState<HandoffState>(() => ({
    ...lines, seq: 0, kind: 'none', outgoing: null, ghost: null, nextChanged: false,
  }));
  if (state.key !== lines.key) {
    setState(handOver(state, lines, nextVisible));
  } else if (
    state.text !== lines.text || state.next !== lines.next || state.preroll !== lines.preroll || state.live !== lines.live
  ) {
    setState({ ...state, ...lines });
  }

  const outgoingRef = useRef<HTMLDivElement | null>(null);
  const ghostRef = useRef<HTMLDivElement | null>(null);
  // Where the lines sat at the last commit: where the overlays start from.
  const slotsRef = useRef<{ current: Slot | null; next: Slot | null }>({ current: null, next: null });

  useLayoutEffect(() => {
    const { seq, kind, nextChanged } = state;
    const stack = stackRef.current;
    if (kind === 'none' || !stack) return;
    const current = stack.querySelector<HTMLElement>(selectors.current);
    const nextEl = nextChanged ? stack.querySelector<HTMLElement>(selectors.next) : null;
    const host = outgoingRef.current;
    const ghostEl = ghostRef.current;
    const from = slotsRef.current;
    place(host, from.current, stack);
    place(ghostEl, from.next, stack);

    const animations: Animation[] = [];
    const run = (el: Element | null, frames: Keyframe[], duration: number, easing: string, fill: FillMode) => {
      if (el && typeof (el as HTMLElement).animate === 'function') {
        animations.push(el.animate(frames, { duration, easing, fill }));
      }
    };
    // Incoming lines fill backwards only, so nothing holds them once they land.
    const move = (el: Element | null, from: string, to: string, fill: FillMode, origin = 'center center') =>
      run(el, [{ transformOrigin: origin, transform: from }, { transformOrigin: origin, transform: to }], MOVE_MS, REEL, fill);
    // Fade up to the line's resting opacity (a preroll line rests below 1).
    const fadeIn = (el: Element | null, start: number, end: number) => {
      const rest = el ? getComputedStyle(el).opacity : '1';
      run(el, [{ opacity: 0 }, { opacity: 0, offset: start }, { opacity: rest, offset: end }, { opacity: rest }], MOVE_MS, 'linear', 'backwards');
    };
    const fadeOut = (el: Element | null, start: number, end: number) => run(el, [
      { opacity: 1 }, { opacity: 1, offset: start }, { opacity: 0, offset: end }, { opacity: 0 },
    ], MOVE_MS, 'linear', 'forwards');

    if (kind === 'fade') {
      run(host, [{ opacity: 1 }, { opacity: 0 }], FADE_MS, 'linear', 'forwards');
      run(ghostEl, [{ opacity: 1 }, { opacity: 0 }], FADE_MS, 'linear', 'forwards');
      run(current, [{ opacity: 0 }, {}], FADE_MS, 'linear', 'backwards');
      run(nextEl, [{ opacity: 0 }, {}], FADE_MS, 'linear', 'backwards');
    } else if (current) {
      const now = slotOf(current, stack);
      if (from.current) {
        const rise = from.next ? centre(from.next) - centre(from.current) : from.current.lineHeight;
        move(host, 'none', `translateY(${-rise}px)`, 'forwards');
        fadeOut(host, 0, LEAVE_BY);
      }
      const ghostText = kind === 'conveyor' && ghostEl && from.next ? textRect(ghostEl) : null;
      const currentText = textRect(current);
      if (ghostEl && ghostText?.width && currentText.width) {
        // Lay each copy's text over the other's. The styles differ in weight
        // and tracking as well as size, and a line too long for its box
        // starts at its edge whatever the alignment.
        const grow = toward(ghostEl, ghostText, currentText);
        move(ghostEl, 'none', grow.transform, 'forwards', '0 0');
        if (isLeftAligned(ghostEl)) {
          // Narrow the ghost as it grows, so its edge fade stays at the
          // stack's edge instead of running past it.
          const width = ghostEl.offsetWidth;
          run(ghostEl, [{ width: `${width}px` }, { width: `${(width - grow.x) / grow.k}px` }], MOVE_MS, REEL, 'forwards');
        }
        fadeOut(ghostEl, SWAP_FROM, SWAP_TO);
        move(current, toward(current, currentText, ghostText).transform, 'none', 'backwards', '0 0');
        fadeIn(current, SWAP_FROM, SWAP_TO);
      } else {
        move(current, 'translateY(0.5em)', 'none', 'backwards');
        fadeIn(current, 0, LEAVE_BY);
      }
      if (nextEl && nextEl.offsetHeight > 0) {
        move(nextEl, `translateY(${centre(slotOf(nextEl, stack)) - centre(now)}px)`, 'none', 'backwards');
        fadeIn(nextEl, SWAP_FROM, 0.8);
      }
    }

    Promise.all(animations.map((animation) => animation.finished))
      .then(() => setState((cur) => (cur.seq === seq ? { ...cur, outgoing: null, ghost: null } : cur)))
      .catch(() => undefined);
    return () => animations.forEach(releaseAnimation);
    // Runs once per handoff; the elements are read when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.seq]);

  // After the handoff above has read them: record where the lines sit now.
  useLayoutEffect(() => {
    const stack = stackRef.current;
    if (!stack) return;
    const current = stack.querySelector<HTMLElement>(selectors.current);
    const next = stack.querySelector<HTMLElement>(selectors.next);
    slotsRef.current = {
      current: current ? slotOf(current, stack) : null,
      next: next && next.offsetHeight > 0 ? slotOf(next, stack) : null,
    };
  });

  return {
    seq: state.seq,
    outgoing: state.outgoing ? { ...state.outgoing, ref: outgoingRef } : null,
    ghost: state.ghost === null ? null : { text: state.ghost, ref: ghostRef },
  };
}
