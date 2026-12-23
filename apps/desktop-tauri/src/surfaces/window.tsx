import type { ComponentProps, CSSProperties, ReactNode, Ref } from 'react';
import { TransportGlyph } from './transport-glyph';

/** The blurred artwork wash behind the window; `children` is the artwork. */
export function WindowAmbient({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="ambient-bg" aria-hidden="true">
      {children}
      <div className="ambient-dimmer"></div>
    </div>
  );
}

/**
 * The player side of the window: the cover, then `children` (track, progress
 * and transport). `artwork` is the cover and its badge; `lead` goes first.
 */
export function WindowPlayer({
  ref,
  inert = false,
  paused,
  lead,
  artwork,
  children,
}: Readonly<{
  ref?: Ref<HTMLElement>;
  inert?: boolean;
  paused: boolean;
  lead?: ReactNode;
  artwork: ReactNode;
  children: ReactNode;
}>) {
  return (
    <section ref={ref} className="player-sidebar" inert={inert || undefined}>
      {lead}
      <div className="album-art-large">
        <div className={`album-art-frame ${paused ? 'is-paused' : ''}`}>{artwork}</div>
      </div>
      <div className="player-controls-bottom">{children}</div>
    </section>
  );
}

/** Mark on the cover naming where the track plays; a button when `onClick` is given. */
export function WindowSourceBadge({
  label,
  title,
  onClick,
  children,
}: Readonly<{
  label: string;
  title: string;
  onClick?: (() => void) | undefined;
  children: ReactNode;
}>) {
  if (!onClick) {
    return (
      <span className="source-badge" role="img" aria-label={label} title={title}>
        {children}
      </span>
    );
  }
  return (
    <button type="button" className="source-badge" aria-label={label} title={title} onClick={onClick}>
      {children}
    </button>
  );
}

/** Title and artist, or their skeleton while there is no track. */
export function WindowTrackInfo({
  track,
  loading = false,
  entering = null,
  actions,
}: Readonly<{
  track: Readonly<{ key: string; title: string | undefined; artist: string | undefined }> | null;
  loading?: boolean;
  /** Slide the new track's text in from this side. */
  entering?: 'next' | 'prev' | null;
  actions: ReactNode;
}>) {
  return (
    <div className={`track-info ${track ? '' : 'is-placeholder'} ${loading ? 'is-loading' : ''}`}>
      <div className="track-meta">
        {track ? (
          <div
            key={track.key}
            className={entering ? `track-meta-text is-entering is-${entering}` : 'track-meta-text'}
          >
            <h2 className="track-title" title={track.title}>{track.title}</h2>
            <p className="track-artist" title={track.artist}>{track.artist}</p>
          </div>
        ) : (
          <div className="track-meta-skeleton" aria-hidden="true">
            <span className="track-skeleton-line title" />
            <span className="track-skeleton-line artist" />
          </div>
        )}
      </div>
      <div className="track-actions">{actions}</div>
    </div>
  );
}

/** The "···" glyph of the track actions button. */
export function TrackActionsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="2" /><circle cx="19" cy="12" r="2" /><circle cx="5" cy="12" r="2" /></svg>
  );
}

/**
 * Elapsed time, the progress track and the total. The fill follows
 * `progress` unless `fillStyle` drives it another way.
 */
export function WindowProgress({
  positionLabel,
  durationLabel,
  progress,
  state = '',
  positionRef,
  trackRef,
  fillRef,
  thumbRef,
  fillKey,
  fillStyle,
  trackProps,
  children,
}: Readonly<{
  positionLabel: ReactNode;
  durationLabel: ReactNode;
  /** 0 to 1. */
  progress: number;
  state?: '' | 'is-placeholder' | 'is-indeterminate' | 'is-readonly';
  positionRef?: Ref<HTMLSpanElement>;
  trackRef?: Ref<HTMLDivElement>;
  fillRef?: Ref<HTMLDivElement>;
  thumbRef?: Ref<HTMLSpanElement>;
  fillKey?: string;
  fillStyle?: CSSProperties;
  trackProps?: ComponentProps<'div'>;
  children?: ReactNode;
}>) {
  return (
    <div className="progress-bar">
      <span className="time-label" ref={positionRef}>{positionLabel}</span>
      <div
        className={`progress-track ${state}`}
        ref={trackRef}
        {...trackProps}
      >
        <div
          key={fillKey}
          className="progress-fill"
          ref={fillRef}
          style={fillStyle ?? { transform: `scaleX(${progress})` }}
        ></div>
        <span className="progress-thumb" ref={thumbRef} style={{ left: `${progress * 100}%` }} aria-hidden="true" />
      </div>
      <span className="time-label">{durationLabel}</span>
      {children}
    </div>
  );
}

/** Previous, play/pause and next. */
export function WindowTransport({
  playing,
  canPrevious = true,
  canToggle = true,
  canNext = true,
  previousLabel = 'Previous',
  nextLabel = 'Next',
  onPrevious,
  onToggle,
  onNext,
}: Readonly<{
  playing: boolean;
  canPrevious?: boolean;
  canToggle?: boolean;
  canNext?: boolean;
  previousLabel?: string;
  nextLabel?: string;
  onPrevious?: (() => void) | undefined;
  onToggle?: (() => void) | undefined;
  onNext?: (() => void) | undefined;
}>) {
  return (
    <div className="transport-controls">
      <button className="btn-icon skip is-prev" aria-label={previousLabel} disabled={!canPrevious} onClick={onPrevious}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" /></svg>
      </button>
      <button
        className="btn-icon play-pause"
        aria-label={playing ? 'Pause' : 'Play'}
        data-playing={playing}
        disabled={!canToggle}
        onClick={onToggle}
      >
        <span className="transport-button-glyph">
          <TransportGlyph playing={playing} />
        </span>
      </button>
      <button className="btn-icon skip is-next" aria-label={nextLabel} disabled={!canNext} onClick={onNext}>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" /></svg>
      </button>
    </div>
  );
}

/**
 * What the lyric pane shows in place of lyrics: an orb with `icon`, then
 * `label` (dots while loading), then `children` (notes and actions).
 */
export function WindowPlaceholder({
  state,
  loading = false,
  label,
  icon,
  children,
}: Readonly<{
  state: string;
  loading?: boolean;
  label: string;
  icon: ReactNode;
  children?: ReactNode;
}>) {
  return (
    <div className={`lyrics-placeholder is-${state} ${loading ? 'is-loading' : ''}`}>
      <output className="lyrics-placeholder-card" aria-label={label}>
        <div className="lyrics-placeholder-orb" aria-hidden="true">
          <span className="lyrics-placeholder-ring" />
          <span className="lyrics-placeholder-core">{icon}</span>
        </div>

        {loading ? (
          <div className="lyrics-placeholder-dots" aria-hidden="true">
            <span className="lyrics-placeholder-dot" />
            <span className="lyrics-placeholder-dot" />
            <span className="lyrics-placeholder-dot" />
          </div>
        ) : (
          <p className="lyrics-placeholder-label">{label}</p>
        )}

        {children}
      </output>
    </div>
  );
}
