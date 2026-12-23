import type { CSSProperties, ReactNode, Ref, RefObject } from 'react';

const BAR_KEYS = ['bar-left-outer', 'bar-left-inner', 'bar-right-inner', 'bar-right-outer'] as const;
const RING_CIRCLE_PATH = 'M23 1 A22 22 0 1 1 23 45 A22 22 0 1 1 23 1';
const RING_SQUARE_PATH = 'M23 1 H31 A14 14 0 0 1 45 15 V31 A14 14 0 0 1 31 45 H15 A14 14 0 0 1 1 31 V15 A14 14 0 0 1 15 1 Z';

/** The blurred artwork wash behind the Marquee; `children` is the artwork. */
export function MarqueeBackground({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <div className="marquee-background">
      {children}
      <div className="marquee-bg-dimmer"></div>
    </div>
  );
}

/** The cover tile; `children` is the artwork. */
export function MarqueeArt({
  circle,
  spinning,
  paused,
  children,
}: Readonly<{ circle: boolean; spinning: boolean; paused: boolean; children: ReactNode }>) {
  return (
    <div className={`panel-art ${circle ? 'is-circle' : ''} ${spinning ? 'is-spinning' : ''} ${paused ? 'is-paused' : ''}`}>
      {children}
    </div>
  );
}

/**
 * Song progress drawn around the cover. The fill's `stroke-dashoffset` runs
 * from 100 (none) to 0 (all), moved through `fillRef` or `fillStyle`.
 */
export function MarqueeProgressRing({
  circle,
  fillRef,
  fillStyle,
}: Readonly<{ circle: boolean; fillRef?: Ref<SVGPathElement>; fillStyle?: CSSProperties }>) {
  const path = circle ? RING_CIRCLE_PATH : RING_SQUARE_PATH;
  return (
    <svg className="progress-ring-svg" viewBox="0 0 46 46">
      <path className="progress-ring-bg" d={path} />
      <path ref={fillRef} className="progress-ring-fill" d={path} pathLength={100} style={fillStyle} />
    </svg>
  );
}

/**
 * The four meter bars. They rest at the style sheet's level until the
 * renderer moves each bar's transform, corner radius and opacity, through
 * `barRefs` or CSS.
 */
export function MarqueeBars({
  active,
  barRefs,
}: Readonly<{
  active: boolean;
  barRefs?: RefObject<(HTMLSpanElement | null)[]>;
}>) {
  return (
    <div className={`audio-bars ${active ? 'is-playing' : 'is-paused'}`} aria-hidden="true">
      {BAR_KEYS.map((key, i) => (
        <span
          key={key}
          ref={(el) => {
            if (barRefs?.current) barRefs.current[i] = el;
          }}
          className="bar"
        />
      ))}
    </div>
  );
}
