import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { lyricProximityClass, renderLyricContent, splitLyricText } from '../../../desktop-tauri/src/surfaces/lyric-words.tsx';
import { MarqueeArt, MarqueeBackground, MarqueeBars, MarqueeProgressRing } from '../../../desktop-tauri/src/surfaces/marquee.tsx';
import { MusicNoteIcon } from '../../../desktop-tauri/src/surfaces/music-note-icon.tsx';
import { KARAOKE_LINES, MARQUEE_LINES, useLineHandoff, type LineHandoffSelectors } from '../../../desktop-tauri/src/surfaces/use-line-handoff.ts';
import {
  TrackActionsIcon, WindowAmbient, WindowPlaceholder, WindowPlayer, WindowProgress, WindowSourceBadge, WindowTrackInfo, WindowTransport,
} from '../../../desktop-tauri/src/surfaces/window.tsx';
import { PlayerIcon, type PlayerName } from '../components/PlayerIcons.tsx';
import { lineAt, type Song, type SongLine } from './song.ts';
import type { SongPosition } from './useSongClock.ts';

// Lyra's surfaces as the desktop app draws them at its default settings. The
// markup and styles are the app's own (apps/desktop-tauri/src/surfaces); this
// file gives them the demo song, the site's CSS artwork and the demo's clock,
// which drives their motion through CSS animations (styles.css).
// Visual unless given controls: then the window's lines and buttons work.

export interface IgnoredMedia {
  title: string;
  where: string;
}

// The line's words, each filling in over its own time. `offset` is how far
// into the line the song already is.
function sungWords(line: SongLine, offset: number) {
  const last = line.words.length - 1;
  const marks = line.words.map((word, index) => ({ text: index < last ? word.text + ' ' : word.text, start_ms: Math.round(word.start * 1000) }));
  return renderLyricContent(marks, null, line.text, index => {
    const word = line.words[index];
    return word ? { animationDelay: `${(word.start - line.time - offset).toFixed(3)}s`, animationDuration: `${word.duration.toFixed(3)}s` } : {};
  });
}

// A CSS animation that runs the length of the song. Read once per mount (the
// caller keys it per loop), so the animation starts from the song position.
function useSongRun(song: Song, songTime: number): CSSProperties {
  const [delay] = useState(() => -songTime);
  return { animationDelay: `${delay}s`, animationDuration: `${song.duration}s` };
}

const clockFormat = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// Mounted again at each line, where the song position is exact, and counts on from there.
function SongTime({ songTime, playing }: { songTime: number; playing: boolean }) {
  const [seconds, setSeconds] = useState(Math.max(0, songTime));
  useEffect(() => {
    if (!playing) return undefined;
    let last = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      setSeconds(current => current + (now - last) / 1000);
      last = now;
    }, 250);
    return () => window.clearInterval(timer);
  }, [playing]);
  return <>{clockFormat(seconds)}</>;
}

function SongProgress({ song, songTime, time }: { song: Song; songTime: number; time: ReactNode }) {
  const run = useSongRun(song, songTime);
  return <WindowProgress positionLabel={time} durationLabel={clockFormat(song.duration)} progress={0} state="is-readonly"
    fillStyle={run} trackProps={{ 'aria-hidden': true }} />;
}

function DemoArtwork({ song, className }: { song: Song; className: string }) {
  return <span className={'demo-art ' + className} data-art={song.art} />;
}

// The app's reel: the lines move so the active one sits at the pane's centre.
// Long lines wrap, so the line is measured rather than assumed a fixed height.
function useReel(index: number, songId: string, shown: boolean) {
  const paneRef = useRef<HTMLElement>(null);
  const reelRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const reel = reelRef.current;
    if (!pane || !reel) return undefined;
    const update = () => {
      const active = reel.children[index];
      if (active instanceof HTMLElement) setShift(pane.clientHeight / 2 - reel.offsetTop - active.offsetTop - active.offsetHeight / 2);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(reel);
    return () => observer.disconnect();
  }, [index, songId, shown]);
  return [paneRef, reelRef, shift] as const;
}

export interface WindowControls {
  onSeek: (index: number) => void;
  onToggle: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

interface LyraWindowProps {
  song: Song;
  position: SongPosition;
  playing: boolean;
  source?: PlayerName | null;
  ignored?: IgnoredMedia | null;
  controls?: WindowControls | null;
  className?: string;
}

// The main window at its default size. `source` puts the player's mark on the
// artwork; with `ignored` the window shows how Lyra declines media that isn't music.
export function LyraWindow({ song, position, playing, source = null, ignored = null, controls = null, className = '' }: LyraWindowProps) {
  const { index, loop, lineOffset, songTime } = position;
  const [paneRef, reelRef, shift] = useReel(index, song.id, !ignored);
  const run = song.id + loop;
  const time = ignored ? '0:00' : <SongTime key={run + '-' + index} songTime={songTime} playing={playing} />;
  return <div className={'lyra-window surface surface-window ' + className}>
    <WindowAmbient>{!ignored && <DemoArtwork song={song} className="ambient-art" />}</WindowAmbient>
    <span className="window-dots" aria-hidden="true"><i /><i /><i /></span>
    <WindowPlayer inert={!controls} paused={!playing && !ignored} artwork={ignored
      ? <span className="album-cover placeholder" />
      : <>
        <DemoArtwork song={song} className="album-cover" />
        {source && <WindowSourceBadge label={source} title={source}><PlayerIcon player={source} /></WindowSourceBadge>}
      </>}>
      <WindowTrackInfo track={ignored ? null : { key: song.id, title: song.title, artist: song.artist }}
        actions={<span className="track-action-btn" aria-hidden="true"><TrackActionsIcon /></span>} />
      {ignored
        ? <WindowProgress positionLabel={time} durationLabel="0:00" progress={0} state="is-placeholder" trackProps={{ 'aria-hidden': true }} />
        : <SongProgress key={run} song={song} songTime={songTime} time={time} />}
      <WindowTransport playing={playing && !ignored} canPrevious={!ignored} canToggle={!ignored} canNext={!ignored}
        previousLabel="Previous line" nextLabel="Next line"
        onPrevious={controls?.onPrevious} onToggle={controls?.onToggle} onNext={controls?.onNext} />
    </WindowPlayer>
    <section className={'lyrics-pane' + (ignored ? ' is-placeholder' : '')} ref={paneRef} inert={!controls || undefined}>
      {ignored
        ? <WindowPlaceholder state="idle" label={`Not following “${ignored.title}”`} icon={<MusicNoteIcon className="lyrics-placeholder-icon" />}>
          <p className="lyrics-placeholder-note">{ignored.where} · Looks like a video, not music</p>
          <div className="lyrics-placeholder-actions"><button type="button" className="lyrics-placeholder-retry">Show lyrics anyway</button></div>
        </WindowPlaceholder>
        : <div className="lyrics-container" ref={reelRef} style={{ transform: `translateY(${shift}px)` }}>
          {song.lines.map((line, i) => <button key={i} type="button" className={'lyric-line ' + lyricProximityClass(i, index)}
            tabIndex={controls ? undefined : -1} onClick={controls ? () => controls.onSeek(i) : undefined}>
            {i === index
              ? <Fragment key={run}>{sungWords(line, lineOffset)}</Fragment>
              : renderLyricContent(splitLyricText(line.text), null, '')}
          </button>)}
        </div>}
    </section>
  </div>;
}

// The app's change from one line to the next: the next line rises into place
// as the old one leaves.
function useDemoHandoff(song: Song, { index, loop }: SongPosition, selectors: LineHandoffSelectors) {
  const stackRef = useRef<HTMLDivElement>(null);
  const line = lineAt(song, index);
  const next = lineAt(song, index + 1);
  const key = song.id + loop + '-' + index;
  const { seq, outgoing, ghost } = useLineHandoff({
    stackRef, selectors, key, text: line.text, next: next.text, preroll: false, live: true, nextVisible: true,
  });
  return {
    stackRef, line, next, key, seq,
    outgoingRef: outgoing?.ref, outgoingText: outgoing?.text, ghostRef: ghost?.ref, ghostText: ghost?.text,
  };
}

// Lines wider than the Marquee slide across while they are sung, like the
// app's gliding line. `slide` times it.
function GlidingLine({ className = '', slide, children }: { className?: string; slide: CSSProperties; children: ReactNode }) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [shift, setShift] = useState(0);
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return undefined;
    const update = () => setShift(Math.max(0, content.offsetWidth - viewport.clientWidth));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);
  return <div className={'panel-lyric-active ' + className} ref={viewportRef}>
    <div className={'panel-lyric-content' + (shift ? ' is-sliding' : '')} ref={contentRef}
      style={shift ? { ...slide, '--glide': `${-shift}px` } : undefined}>{children}</div>
  </div>;
}

const SLID_TO_END: CSSProperties = { animationDuration: '1s', animationDelay: '-1s' };

function MarqueeCover({ song, songTime, playing }: { song: Song; songTime: number; playing: boolean }) {
  const run = useSongRun(song, songTime);
  return <div className="panel-art-container">
    <MarqueeArt circle={false} spinning={false} paused={!playing}><DemoArtwork song={song} className="panel-cover" /></MarqueeArt>
    <MarqueeProgressRing circle={false} fillStyle={run} />
  </div>;
}

// The Marquee at its default size, floating free: two lines, square artwork
// with the song's progress drawn round it, and the level meter.
export function FloatingMarquee({ song, position, playing }: { song: Song; position: SongPosition; playing: boolean }) {
  const { loop, lineOffset, songTime } = position;
  const { stackRef, line, next, key, seq, outgoingRef, outgoingText, ghostRef, ghostText } = useDemoHandoff(song, position, MARQUEE_LINES);
  return <div className="floating-panel locked floating surface surface-marquee">
    <MarqueeBackground><DemoArtwork song={song} className="marquee-bg-img" /></MarqueeBackground>
    <div className="panel-content">
      <MarqueeCover key={song.id + loop} song={song} songTime={songTime} playing={playing} />
      <div className="panel-lyrics-stack" ref={stackRef}>
        {outgoingText && <div ref={outgoingRef} className="lyric-handoff-outgoing" aria-hidden="true">
          <GlidingLine key={seq} slide={SLID_TO_END}>{outgoingText}</GlidingLine>
        </div>}
        {ghostText && <div ref={ghostRef} className="panel-lyric-next lyric-handoff-ghost" aria-hidden="true">{ghostText}</div>}
        <GlidingLine key={key} className="has-handoff"
          slide={{ animationDuration: `${(line.end - line.time) * 0.82}s`, animationDelay: `${-lineOffset}s` }}>
          {sungWords(line, lineOffset)}
        </GlidingLine>
        <div className="panel-lyric-next has-handoff" key={next.text}>{next.text}</div>
      </div>
      <div className="marquee-meter"><MarqueeBars active={playing} /></div>
    </div>
  </div>;
}

// A karaoke line's words over the clear copy of its text that casts its shadow.
function ShadedLine({ text, children }: { text: string; children: ReactNode }) {
  return <div className="karaoke-lyric-content">
    <span className="karaoke-shade" aria-hidden="true">{text}</span>
    {children}
  </div>;
}

// The karaoke overlay with no background, as it first appears.
export function KaraokeOverlay({ song, position, className = '' }: { song: Song; position: SongPosition; className?: string }) {
  const { stackRef, line, next, key, outgoingRef, outgoingText, ghostRef, ghostText } = useDemoHandoff(song, position, KARAOKE_LINES);
  return <div className={'karaoke-root surface surface-overlay ' + className} ref={stackRef}>
    <div className="karaoke-current-stage">
      {outgoingText && <div ref={outgoingRef} className="lyric-handoff-outgoing" aria-hidden="true">
        <div className="karaoke-current"><ShadedLine text={outgoingText}>{outgoingText}</ShadedLine></div>
      </div>}
      <div className="karaoke-current has-word-sync has-handoff" key={key}>
        <ShadedLine text={line.text}>{sungWords(line, position.lineOffset)}</ShadedLine>
      </div>
    </div>
    {ghostText && <div ref={ghostRef} className="karaoke-next lyric-handoff-ghost" aria-hidden="true">{ghostText}</div>}
    <div className="karaoke-next has-handoff" key={next.text}>{next.text}</div>
  </div>;
}
