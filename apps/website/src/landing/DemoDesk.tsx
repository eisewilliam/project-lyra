import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { motion, useMotionValue } from 'motion/react';
import { Pause, Play, SpeakerHigh, SpeakerSlash } from '@phosphor-icons/react';
import { Contours } from '../components/Contours.tsx';
import { usePrefersReducedMotion } from '../hydration.ts';
import { FloatingMarquee, KaraokeOverlay, LyraWindow, type WindowControls } from '../demo/surfaces.tsx';
import { createTunePlayer, type TunePlayer } from '../demo/tunePlayer.ts';
import { useTransport, type Transport } from '../demo/useTransport.ts';
import { lineAt, type Song } from '../demo/song.ts';
import type { SongPosition } from '../demo/useSongClock.ts';
import { surfaceIcons, type SurfaceId } from './surfaceIcons.ts';

// The window of the visitor's own work stays grey: only Lyra's surfaces carry the song's colour.
const workColors = { low: '#2b3234', mid: '#3a4346', high: '#525d60', peak: '#76858a' };
const surfaceSwitches: [id: SurfaceId, label: string][] = [['window', 'Window'], ['marquee', 'Marquee'], ['overlay', 'Karaoke']];

const ARROWS: Record<string, [x: number, y: number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const hiddenClass = (shown: boolean) => (shown ? '' : ' is-hidden');

function DraggableMarquee({ song, position, playing, screenRef, shown }: { song: Song; position: SongPosition; playing: boolean; screenRef: RefObject<HTMLDivElement | null>; shown: boolean }) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const ref = useRef<HTMLDivElement>(null);
  const nudge = (event: KeyboardEvent<HTMLDivElement>) => {
    const arrow = ARROWS[event.key];
    const screen = screenRef.current?.getBoundingClientRect();
    const box = ref.current?.getBoundingClientRect();
    if (!arrow || !screen || !box) return;
    event.preventDefault();
    const step = screen.width * (event.shiftKey ? 0.12 : 0.04);
    x.set(x.get() + clamp(arrow[0] * step, screen.left - box.left, screen.right - box.right));
    y.set(y.get() + clamp(arrow[1] * step, screen.top - box.top, screen.bottom - box.bottom));
  };
  return <motion.div ref={ref} className={'marquee-drag' + hiddenClass(shown)} style={{ x, y }} drag dragConstraints={screenRef}
    dragMomentum={false} dragElastic={0.05} tabIndex={0} role="group"
    aria-label="Marquee. Drag it, or use the arrow keys, to move it." onKeyDown={nudge}>
    <FloatingMarquee song={song} position={position} playing={playing} />
  </motion.div>;
}

const clockFormat = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

function Elapsed({ transport, duration }: { transport: Transport; duration: number }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!transport.playing) return undefined;
    const timer = window.setInterval(() => setTick(tick => tick + 1), 250);
    return () => window.clearInterval(timer);
  }, [transport.playing]);
  return <span className="demo-time">{clockFormat(Math.min(duration, Math.max(0, transport.now())))} / {clockFormat(duration)}</span>;
}

// At rest the demo sits partway through a line, so every surface shows words filling in.
function restTime(song: Song) {
  const line = lineAt(song, 2);
  return line.time + (line.end - line.time) * 0.45;
}

// The lyrics play silently, on a loop, while the demo is on screen. Browsers
// allow sound only after a click, and it must not keep playing once the demo
// leaves the screen, even while a start is still waiting on the audio device.
export function DemoDesk({ song }: { song: Song }) {
  const stageRef = useRef<HTMLElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<TunePlayer | null>(null);
  const requestRef = useRef(0);
  const transport = useTransport(song, restTime(song));
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState<Record<SurfaceId, boolean>>({ window: true, marquee: true, overlay: true });
  const [sound, setSound] = useState(false);
  const [onScreen, setOnScreen] = useState(false);
  const [held, setHeld] = useState(false);
  const { position, playing, ended } = transport;

  const playFrom = (time: number, audible = sound) => {
    setHeld(false);
    const request = ++requestRef.current;
    if (!audible || !song.tune) {
      playerRef.current?.stop();
      transport.play(time);
      return;
    }
    playerRef.current ??= createTunePlayer(song.tune, false);
    void playerRef.current.start(time).then(delay => {
      if (request === requestRef.current) transport.play(time, delay);
    });
  };
  const pause = () => {
    requestRef.current++;
    playerRef.current?.stop();
    transport.pause();
  };
  const toggle = () => {
    if (!playing) return playFrom(ended ? 0 : transport.now());
    setHeld(true);
    pause();
  };
  const lineStart = (index: number) => song.lines[index]?.time ?? 0;
  const toggleSound = () => {
    setSound(!sound);
    if (!sound) return playFrom(ended ? 0 : lineStart(position.index), true);
    requestRef.current++;
    playerRef.current?.stop();
  };

  const pauseRef = useRef<() => void>(() => undefined);
  const resumeRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    pauseRef.current = pause;
    resumeRef.current = () => { if (!playing) playFrom(ended ? 0 : transport.now(), false); };
  });
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    let intersecting = false;
    const update = () => {
      const visible = intersecting && !document.hidden;
      setOnScreen(visible);
      if (!visible) pauseRef.current();
    };
    const observer = new IntersectionObserver(([entry]) => { intersecting = entry?.isIntersecting ?? false; update(); }, { threshold: 0.15 });
    observer.observe(stage);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
      playerRef.current?.close();
    };
  }, []);
  // Without sound the lyrics start by themselves and loop, unless the visitor paused them.
  useEffect(() => {
    if (onScreen && !reduced && !held && !sound) resumeRef.current();
  }, [onScreen, reduced, held, sound, ended]);

  const controls: WindowControls = {
    onSeek: index => playFrom(lineStart(index)),
    onToggle: toggle,
    // As in a player: back to the start of the line, or the line before if it just began.
    onPrevious: () => playFrom(lineStart(transport.now() - lineStart(position.index) > 1.5 ? position.index : Math.max(0, position.index - 1))),
    onNext: () => playFrom(lineStart(Math.min(song.lines.length - 1, position.index + 1))),
  };
  const visible = [shown.window && 'the Lyra window', shown.marquee && 'the Marquee', shown.overlay && 'the karaoke overlay'].filter(Boolean);
  const hint = [shown.window && 'Click a line to jump there.', shown.marquee && 'Drag the Marquee anywhere.'].filter(Boolean).join(' ');

  return <figure className={'scene demo-stage' + (playing ? ' is-playing' : '')} ref={stageRef}>
    <div className="scene-screen demo-screen" ref={screenRef} role="group"
      aria-label={`Demo desktop playing ${song.title}` + (visible.length ? ': ' + new Intl.ListFormat('en-GB').format(visible as string[]) : '')}>
      <div className="scene-content demo-desk">
        <span className="scene-wallpaper" />
        <span className="desk-app" aria-hidden="true">
          <span className="window-dots"><i /><i /><i /></span>
          <Contours colors={workColors} />
        </span>
        <LyraWindow song={song} position={position} playing={playing} controls={controls} className={hiddenClass(shown.window)} />
        <DraggableMarquee song={song} position={position} playing={playing} screenRef={screenRef} shown={shown.marquee} />
        <KaraokeOverlay song={song} position={position} className={'demo-overlay' + hiddenClass(shown.overlay)} />
      </div>
    </div>
    <div className="demo-bar">
      <button type="button" className="demo-transport" onClick={toggle} aria-label={playing ? 'Pause' : ended ? 'Play again' : 'Play'}>
        {playing ? <Pause weight="fill" aria-hidden="true" /> : <Play weight="fill" aria-hidden="true" />}
      </button>
      <span className="demo-track">
        <span className="demo-title">{song.title}</span>
        <span className="demo-meta"><span className="demo-artist">{song.artist} · </span><Elapsed transport={transport} duration={song.duration} /></span>
      </span>
      <div className="demo-shows" role="group" aria-label="Show">
        {surfaceSwitches.map(([id, label]) => {
          const SurfaceIcon = surfaceIcons[id];
          return <button key={id} type="button" className="demo-show" aria-pressed={shown[id]} onClick={() => setShown(current => ({ ...current, [id]: !current[id] }))}>
            <SurfaceIcon aria-hidden="true" />{label}
          </button>;
        })}
      </div>
      <button type="button" className="demo-play" onClick={toggleSound}>
        {sound ? <SpeakerSlash weight="fill" aria-hidden="true" /> : <SpeakerHigh weight="fill" aria-hidden="true" />}
        <span>{sound ? 'Turn sound off' : 'Play with sound'}</span>
      </button>
    </div>
    <figcaption className="demo-hint">{hint}</figcaption>
  </figure>;
}
