import type { CSSProperties, ReactNode, RefObject } from 'react';

export interface LyricWordMark {
  text: string;
  start_ms: number;
}

/** A line without word timings, cut after each space so it can wrap. */
export function splitLyricText(text: string): LyricWordMark[] {
  const tokens: LyricWordMark[] = [];
  let token = '';

  for (const char of text) {
    token += char;
    if (/\s/.test(char)) {
      tokens.push({ text: token, start_ms: 0 });
      token = '';
    }
  }

  if (token) {
    tokens.push({ text: token, start_ms: 0 });
  }

  return tokens;
}

/** Where a line sits relative to the active one, as the reel's class for it. */
export function lyricProximityClass(index: number, activeLine: number | null) {
  if (activeLine === null) return 'is-future-2';
  if (index === activeLine) return 'is-active';
  if (index === activeLine - 1) return 'is-passed-1';
  if (index < activeLine) return 'is-passed-2';
  if (index === activeLine + 1) return 'is-future-1';
  return 'is-future-2';
}

/**
 * A line's words as `.lyric-word` spans, or `fallback` when the line has no
 * word timings. The word wipe is driven by whoever renders the line: through
 * `wordRefs` (the app animates each span) or `wordStyle` (a page sets each
 * span's animation in CSS).
 */
export function renderLyricContent(
  words: ReadonlyArray<LyricWordMark>,
  wordRefs: RefObject<(HTMLSpanElement | null)[]> | null,
  fallback: string,
  wordStyle?: (index: number) => CSSProperties,
): ReactNode {
  if (words.length === 0) return fallback;
  return words.map((w, i) => (
    <span
      key={`${i}-${w.start_ms}-${w.text}`}
      ref={(el) => {
        if (wordRefs?.current) {
          wordRefs.current[i] = el;
        }
      }}
      className="lyric-word upcoming"
      style={wordStyle?.(i)}
    >
      {w.text}
    </span>
  ));
}
