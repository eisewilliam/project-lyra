export interface ContourColors { low: string; mid: string; high: string; peak: string }

const RINGS = 13;
const POINTS = 48;

const hexToRgb = (hex: string) => [1, 3, 5].map(start => parseInt(hex.slice(start, start + 2), 16));

function mix(a: string, b: string, amount: number) {
  const from = hexToRgb(a);
  const to = hexToRgb(b);
  return '#' + from.map((x, i) => Math.round(x + (to[i]! - x) * amount).toString(16).padStart(2, '0')).join('');
}

const round = (value: number) => Math.round(value * 100) / 100;

// One contour: a closed curve around the rise, smoothed through its points.
// The rings share one shape and shrink towards a summit up and to the left,
// so they nest like the lines of a hill on a map and never cross.
function ring(level: number) {
  const radius = 74 - level * 5.2;
  const cx = 76 - level * 0.85;
  const cy = 66 - level * 0.55;
  const points = Array.from({ length: POINTS }, (_, index) => {
    const t = (index / POINTS) * Math.PI * 2;
    const wobble = 1 + 0.1 * Math.sin(2 * t + 0.6 + level * 0.06) + 0.055 * Math.sin(3 * t + 2.1 - level * 0.05) + 0.025 * Math.sin(5 * t + 4);
    return [cx + Math.cos(t) * radius * wobble, cy + Math.sin(t) * radius * wobble] as const;
  });
  const at = (index: number) => points[(index + POINTS) % POINTS]!;
  let d = `M${round(at(0)[0])} ${round(at(0)[1])}`;
  for (let index = 0; index < POINTS; index++) {
    const [p0, p1, p2, p3] = [at(index - 1), at(index), at(index + 1), at(index + 2)];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += `C${round(c1[0]!)} ${round(c1[1]!)} ${round(c2[0]!)} ${round(c2[1]!)} ${round(p2[0])} ${round(p2[1])}`;
  }
  return d + 'Z';
}

const rings = Array.from({ length: RINGS }, (_, level) => ring(level));

// Each ring takes its colour from its height, low to peak.
function ringColor({ low, mid, high, peak }: ContourColors, level: number) {
  const height = level / (RINGS - 1);
  if (height < 0.45) return mix(low, mid, height / 0.45);
  if (height < 0.8) return mix(mid, high, (height - 0.45) / 0.35);
  return mix(high, peak, (height - 0.8) / 0.2);
}

// Topographic contour lines, thin like the staff. In view they draw in from
// the summit outwards; still for visitors who prefer reduced motion. Decorative.
export function Contours({ colors, className = '' }: { colors: ContourColors; className?: string }) {
  return <svg className={'contours ' + className} viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
    {rings.map((d, level) => <path key={level} d={d} pathLength={1} stroke={ringColor(colors, level)}
      style={{ '--ring': RINGS - 1 - level, opacity: 0.5 + 0.5 * (level / (RINGS - 1)) }} />)}
  </svg>;
}
