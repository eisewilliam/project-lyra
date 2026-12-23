import { useCallback, useRef, useState } from 'react';
import { usePlaybackSnapshot } from '@/hooks/use-playback-snapshot';
import {
  BLEND_MS,
  WORD_SEEK_TOLERANCE_MS,
  interpolatePosition,
  wordsKey,
  type PositionBaseline,
} from '@/utils/playback-sync';
import type { LyricWord, RenderSnapshot } from '@/types/tauri-contracts';
import { refreshLyrics } from '@/utils/tauri-commands';
import type { LyricsStatus } from '@/utils/lyrics-state';

const noop = (...args: unknown[]) => { if (args) return; };

export function useKaraokePlayback({
  ensureWindowReady,
}: {
  ensureWindowReady: () => Promise<void>;
}) {
  const [activeLine, setActiveLine] = useState<string | null>(null);
  const [vocalCue, setVocalCue] = useState<RenderSnapshot['vocal_cue']>(null);
  const [nextLine, setNextLine] = useState<string | null>(null);
  const [activeLineProgress, setActiveLineProgress] = useState(0);
  const [trackTitle, setTrackTitle] = useState('');
  const [trackArtist, setTrackArtist] = useState('');
  const [hasTrack, setHasTrack] = useState(false);
  const [hasVisibleLyrics, setHasVisibleLyrics] = useState(false);
  const [hasActiveLyric, setHasActiveLyric] = useState(false);
  const [lyricsStatus, setLyricsStatus] = useState<LyricsStatus>('Loading');
  const [snapshotReady, setSnapshotReady] = useState(false);
  const [activeLineWords, setActiveLineWords] = useState<LyricWord[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);

  const refreshedUriRef = useRef('');
  const lastUriRef = useRef('');
  const activeWordsKeyRef = useRef('');
  const baselineRef = useRef<PositionBaseline>({ ms: 0, at: 0, targetMs: 0, targetAt: 0, blendDur: 1 });
  const wordRefs = useRef<(HTMLSpanElement | null)[]>([]);

  const applyPlaybackSnapshot = useCallback((snap: RenderSnapshot) => {
    const track = snap.playback.track;
    const uri = track?.uri ?? '';
    const uriChanged = uri !== lastUriRef.current;
    const activeIdx = snap.visible_lines.findIndex((line) => line.is_active);
    const hasActiveLine = activeIdx !== -1;

    if (uriChanged) {
      lastUriRef.current = uri;
      setActiveLine(null);
      setNextLine(null);
      setActiveLineProgress(0);
      activeWordsKeyRef.current = '';
      setActiveLineWords([]);
      wordRefs.current = [];
    }

    setSnapshotReady(true);
    setVocalCue((current) => current?.seconds === snap.vocal_cue?.seconds
      && current?.next_line === snap.vocal_cue?.next_line ? current : snap.vocal_cue ?? null);
    setHasTrack(Boolean(track));
    setHasVisibleLyrics(hasActiveLine);
    setHasActiveLyric(hasActiveLine);
    setLyricsStatus(snap.lyrics_status);
    setTrackTitle(track?.title ?? '');
    setTrackArtist(track?.artist ?? '');
    const playingNow = snap.playback.state === 'Playing';
    setIsPlaying(playingNow);
    const nextWords = snap.active_line_words ?? [];
    const nextWordsKey = wordsKey(nextWords);
    const wordsChanged = nextWordsKey !== activeWordsKeyRef.current;
    if (wordsChanged) {
      activeWordsKeyRef.current = nextWordsKey;
      setActiveLineWords(nextWords);
    }

    const newPos = snap.playback.position_ms ?? 0;
    const now = performance.now();
    const ageMs = playingNow
      ? Math.max(0, Math.min(2000, Date.now() - snap.playback.observed_at_ms))
      : 0;
    const correctedPos = newPos + ageMs;
    const currentInterp = interpolatePosition(baselineRef.current, now, playingNow);
    const drift = correctedPos - currentInterp;

    const nextLineProgress = Math.max(0, Math.min(1, snap.line_progress ?? 0));
    // Word-timed lines glide from baselineRef on rAF; only push line_progress
    // to React state for line-only lyrics, line changes, pauses, or seek/drift
    // corrections so steady snapshots do not re-render Karaoke 4x/sec.
    if (uriChanged || wordsChanged || nextWords.length === 0 || !playingNow || Math.abs(drift) > WORD_SEEK_TOLERANCE_MS) {
      setActiveLineProgress(nextLineProgress);
    }

    if (!playingNow || Math.abs(drift) > 1000) {
      baselineRef.current = { ms: correctedPos, at: now, targetMs: correctedPos, targetAt: now, blendDur: 1 };
    } else {
      baselineRef.current = { ms: currentInterp, at: now, targetMs: correctedPos, targetAt: now, blendDur: BLEND_MS };
    }

    if (uri && snap.lyrics_status === 'Loading') {
      if (refreshedUriRef.current !== uri) {
        refreshedUriRef.current = uri;
        refreshLyrics().catch(noop);
      }
    } else {
      // A settled status re-arms the request, so a track played again (core
      // forgets its earlier failure) is looked up instead of left loading.
      refreshedUriRef.current = '';
    }

    if (hasActiveLine) {
      const currentLine = snap.visible_lines[activeIdx];
      const nextLineContent = snap.visible_lines[activeIdx + 1];
      if (!currentLine) return;
      setActiveLine(currentLine.text);
      setNextLine(nextLineContent ? nextLineContent.text : null);
    } else {
      setActiveLine(null);
      setNextLine(null);
    }
  }, []);

  usePlaybackSnapshot({
    ensureWindowReady,
    onSnapshot: applyPlaybackSnapshot,
  });

  return {
    activeLine,
    vocalCue,
    nextLine,
    activeLineProgress,
    trackTitle,
    trackArtist,
    hasTrack,
    hasVisibleLyrics,
    hasActiveLyric,
    lyricsStatus,
    snapshotReady,
    activeLineWords,
    isPlaying,
    baselineRef,
    wordRefs,
  };
}
