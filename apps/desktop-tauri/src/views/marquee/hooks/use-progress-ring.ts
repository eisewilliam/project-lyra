import { useEffect } from 'react';
import { interpolatePosition, type PositionBaseline } from '@/utils/playback-sync';

export function useProgressRing({
  active,
  isPlaying,
  durationMs,
  trackKey,
  pageVisible,
  surfaceVisible,
  progressRingRef,
  baselineRef,
}: {
  active: boolean;
  isPlaying: boolean;
  durationMs: number;
  trackKey: string;
  pageVisible: boolean;
  surfaceVisible: boolean;
  /** SVG `<path className="progress-ring-fill">` (`pathLength={100}`). */
  progressRingRef: React.RefObject<SVGPathElement | null>;
  baselineRef: React.RefObject<PositionBaseline>;
}) {
  useEffect(() => {
    const ring = progressRingRef.current;
    if (!active || !ring || durationMs <= 0) return;

    // The ring is ~130 px long, so 0.1% steps stay sub-pixel. Stepping on a
    // timer sized to that resolution (100–250 ms) and writing stroke-dashoffset
    // directly on the path avoids both per-frame repaints and inherited custom
    // property invalidation across the panel subtree.
    let last = '';
    const write = () => {
      if (!baselineRef.current) return;
      const pos = interpolatePosition(baselineRef.current, performance.now(), isPlaying);
      const pct = Math.max(0, Math.min(1, pos / durationMs));
      const offset = (100 * (1 - pct)).toFixed(1);
      if (offset === last) return;
      last = offset;
      ring.style.strokeDashoffset = offset;
    };

    write();
    if (!isPlaying || !pageVisible || !surfaceVisible) return;

    const stepMs = Math.min(250, Math.max(100, durationMs / 1000));
    const timer = globalThis.setInterval(write, stepMs);
    return () => globalThis.clearInterval(timer);
  }, [active, isPlaying, durationMs, trackKey, pageVisible, surfaceVisible, progressRingRef, baselineRef]);
}
