import { useEffect, useRef, useState } from 'react';
import { lineAt, lineIndexAt, type Song } from './song.ts';
import type { SongPosition } from './useSongClock.ts';

export interface Transport {
  position: SongPosition;
  playing: boolean;
  ended: boolean;
  now: () => number;
  // Plays from `time` after `delay` seconds, the time its sound takes to arrive.
  play: (time: number, delay?: number) => void;
  pause: () => void;
}

interface Clock {
  base: number;
  startedAt: number;
  playing: boolean;
  run: number;
}

const elapsed = ({ base, startedAt, playing }: Clock) => (playing ? base + (performance.now() - startedAt) / 1000 : base);

// `time` places the CSS animations; `lineTime` picks the line, so a run that
// waits for its sound still shows the line it starts on. `loop` carries the
// run number: every start remounts the animated parts from its own position.
function positionAt(song: Song, time: number, lineTime: number, run: number): SongPosition {
  const index = lineIndexAt(song, Math.min(lineTime, song.duration - 0.001));
  return { song: song.id, index, loop: run, lineOffset: time - lineAt(song, index).time, songTime: time };
}

// A song clock for the playable demo: it plays the song once, from any point.
// It rests at `start` until first played.
export function useTransport(song: Song, start = 0): Transport {
  const clockRef = useRef<Clock>({ base: start, startedAt: 0, playing: false, run: 0 });
  const timerRef = useRef(0);
  const [state, setState] = useState(() => ({ playing: false, ended: false, position: positionAt(song, start, start, 0) }));

  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  // Re-renders only when the line changes; words and progress animate in CSS.
  const follow = () => {
    const clock = clockRef.current;
    const time = elapsed(clock);
    if (time >= song.duration) {
      clockRef.current = { ...clock, base: song.duration, playing: false };
      setState({ playing: false, ended: true, position: positionAt(song, song.duration, song.duration, clock.run) });
      return;
    }
    const lineTime = Math.max(time, clock.base);
    const index = lineIndexAt(song, lineTime);
    setState(current => (current.position.index === index && current.position.loop === clock.run
      ? current : { ...current, position: positionAt(song, time, lineTime, clock.run) }));
    const end = Math.min(lineAt(song, index).end, song.duration);
    timerRef.current = window.setTimeout(follow, Math.max(16, (end - time) * 1000 + 4));
  };

  return {
    ...state,
    now: () => elapsed(clockRef.current),
    play(time, delay = 0) {
      window.clearTimeout(timerRef.current);
      const run = clockRef.current.run + 1;
      clockRef.current = { base: time, startedAt: performance.now() + delay * 1000, playing: true, run };
      setState({ playing: true, ended: false, position: positionAt(song, time - delay, time, run) });
      follow();
    },
    pause() {
      window.clearTimeout(timerRef.current);
      const clock = clockRef.current;
      clockRef.current = { ...clock, base: Math.max(clock.base, elapsed(clock)), playing: false };
      setState(current => (current.playing ? { ...current, playing: false } : current));
    },
  };
}
