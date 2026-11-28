import { useRef, useState, type ReactNode } from 'react';
import { GlidingLine, type GlideClock } from '@/components/gliding-line';
import { VocalCountdown } from '@/components/vocal-countdown';
import {
  resolveLyricsSurfaceState,
  type LyricsPlaceholderState,
} from '@/utils/lyrics-state';
import type { LyricWord, VocalCue } from '@/types/tauri-contracts';
import {
  shouldShowTrackIntro,
  getActiveContentKey,
  getCurrentLineFallback,
  getNextLineText,
  renderLyricContent,
} from '@/utils/lyric-renderer';
import { KaraokePlaceholder } from './components/placeholder';
import { usePageVisible } from '@/utils/use-page-visible';
import { useSurfaceAutoHide } from '@/hooks/use-surface-auto-hide';
import { useWordColouring } from '@/hooks/use-word-colouring';
import { useLineHandoff, type LineHandoffSelectors } from '@/hooks/use-line-handoff';
import { makeWindowReady } from '@/utils/playback-sync';
import { useKaraokePlayback } from './hooks/use-playback';
import { useKaraokeLayout } from './hooks/use-layout';
import './karaoke.css';

const SURFACE_LABEL = 'karaoke';
const ensureKaraokeWindowReady = makeWindowReady(SURFACE_LABEL);
/** A line's words over the clear copy of its text that casts its shadow. */
function withShade(text: string, words: ReactNode): ReactNode {
  return (
    <>
      <span className="karaoke-shade" aria-hidden="true">{text}</span>
      {words}
    </>
  );
}

const HANDOFF_SELECTORS: LineHandoffSelectors = {
  current: ':scope > .karaoke-current-stage > .karaoke-current',
  next: ':scope > .karaoke-next:not(.lyric-handoff-ghost)',
};

function renderKaraokeContent({
  karaokeState,
  vocalCue,
  showTrackIntro,
  activeContentKey,
  activeLineWords,
  activeLineProgress,
  glideClock,
  lineContent,
  handoff,
  lines,
  nextLine,
  trackTitle,
  trackArtist,
}: Readonly<{
  karaokeState: LyricsPlaceholderState;
  vocalCue: VocalCue | null;
  showTrackIntro: boolean;
  activeContentKey: string;
  activeLineWords: LyricWord[];
  activeLineProgress: number;
  glideClock: GlideClock;
  lineContent: ReactNode;
  handoff: ReturnType<typeof useLineHandoff>;
  lines: number;
  nextLine: string | null;
  trackTitle: string;
  trackArtist: string;
}>): ReactNode {
  if (vocalCue) {
    return (
      <>
        <div className="karaoke-current is-vocal-cue"><VocalCountdown seconds={vocalCue.seconds} /></div>
        {lines >= 2 && vocalCue.next_line && (
          <div className="karaoke-next" key={vocalCue.next_line}>{vocalCue.next_line}</div>
        )}
      </>
    );
  }

  if (karaokeState === 'ready') {
    return (
      <>
        <div className="karaoke-current-stage">
          {handoff.outgoing && (
            <div ref={handoff.outgoing.ref} className="lyric-handoff-outgoing" aria-hidden="true">
              <GlidingLine
                key={`out-${handoff.seq}`}
                className="karaoke-current"
                contentClassName="karaoke-lyric-content"
                contentKey={`out-${handoff.seq}`}
                syncProgress={1}
              >
                {withShade(handoff.outgoing.text, handoff.outgoing.text)}
              </GlidingLine>
            </div>
          )}
          <GlidingLine
            key={activeContentKey}
            className={`karaoke-current has-handoff ${activeLineWords.length > 0 ? 'has-word-sync' : ''}`}
            contentClassName="karaoke-lyric-content"
            contentKey={activeContentKey}
            syncProgress={activeLineProgress}
            clock={glideClock}
          >
            {lineContent}
          </GlidingLine>
        </div>
        {handoff.ghost && (
          <div ref={handoff.ghost.ref} className="karaoke-next lyric-handoff-ghost" aria-hidden="true">
            {handoff.ghost.text}
          </div>
        )}
        {lines >= 2 && nextLine !== null && (
          <div className="karaoke-next has-handoff" key={nextLine || 'none'}>
            {getNextLineText(nextLine)}
          </div>
        )}
      </>
    );
  }

  if (showTrackIntro) {
    return (
      <>
        <div className="karaoke-current is-track-intro">{trackTitle}</div>
        {lines >= 2 && trackArtist ? <div className="karaoke-next is-track-intro">{trackArtist}</div> : null}
      </>
    );
  }

  return <KaraokePlaceholder state={karaokeState} lines={lines} />;
}

export default function Karaoke() {
  const [surfaceVisible, setSurfaceVisible] = useState(false);
  const [hideWhenPaused, setHideWhenPaused] = useState(false);
  const [hideWhenIdle, setHideWhenIdle] = useState(false);

  const desiredVisibleRef = useRef(true);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const autoHiddenRef = useRef(false);
  const pageVisible = usePageVisible();

  const lines = useKaraokeLayout({
    ensureWindowReady: ensureKaraokeWindowReady,
    desiredVisibleRef,
    autoHiddenRef,
    setSurfaceVisible,
    setHideWhenPaused,
    setHideWhenIdle,
  });

  const {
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
  } = useKaraokePlayback({ ensureWindowReady: ensureKaraokeWindowReady });

  useSurfaceAutoHide({
    snapshotReady,
    hideWhenPaused,
    hideWhenIdle,
    isPlaying,
    hasTrack,
    desiredVisibleRef,
    autoHiddenRef,
    setSurfaceVisible,
  });

  useWordColouring({
    words: activeLineWords,
    wordRefs,
    baselineRef,
    isPlaying,
    pageVisible,
    surfaceVisible,
  });

  const karaokeState = resolveLyricsSurfaceState({
    booted: snapshotReady,
    hasTrack,
    lyricsStatus,
    hasContent: hasVisibleLyrics || vocalCue !== null,
  });

  const showTrackIntro = shouldShowTrackIntro({
    snapshotReady,
    hasTrack,
    hasActiveLyric,
    trackTitle,
    lyricsStatus,
  });

  const activeContentKey = getActiveContentKey(activeLineWords, activeLine);
  const currentLineFallback = getCurrentLineFallback(activeLine, nextLine);
  const handoff = useLineHandoff({
    stackRef: rootRef,
    selectors: HANDOFF_SELECTORS,
    key: activeContentKey,
    text: vocalCue ? '' : currentLineFallback,
    next: vocalCue ? vocalCue.next_line : getNextLineText(nextLine),
    preroll: false,
    nextVisible: lines >= 2,
    live: karaokeState === 'ready' && pageVisible && surfaceVisible,
  });

  const lineText = activeLineWords.length > 0 ? activeLineWords.map((word) => word.text).join('') : currentLineFallback;
  const lineContent = withShade(lineText, renderLyricContent(activeLineWords, wordRefs, currentLineFallback));
  const panelContent = renderKaraokeContent({
    karaokeState,
    vocalCue,
    showTrackIntro,
    activeContentKey,
    activeLineWords,
    activeLineProgress,
    glideClock: {
      words: activeLineWords,
      baselineRef,
      isPlaying,
      running: pageVisible && surfaceVisible,
    },
    lineContent,
    handoff,
    lines,
    nextLine,
    trackTitle,
    trackArtist,
  });

  return (
    <div ref={rootRef} className={`karaoke-root ${karaokeState !== 'ready' && !showTrackIntro ? 'is-placeholder' : ''}`}>
      {panelContent}
    </div>
  );
}
