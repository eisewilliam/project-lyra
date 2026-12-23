import { Star } from '@phosphor-icons/react';

// Rounded down, so 89,400 reads 89k+ and never claims more than there are.
function formatStars(stars: number) {
  if (stars < 1000) return String(stars);
  const step = stars < 10_000 ? 100 : 1000;
  return `${(Math.floor(stars / step) * step) / 1000}k+`;
}

export const StarIcon = () => <Star className="star-icon" weight="fill" aria-hidden="true" />;

// The number's slot keeps its place while the count loads, so nothing jumps.
function StarNumber({ stars }: { stars: number | undefined }) {
  return <span className={'star-number' + (stars === undefined ? '' : ' is-loaded')}>{stars !== undefined && formatStars(stars)}</span>;
}

// The count beside "Star on GitHub" in a button, after a divider.
export function StarCount({ stars }: { stars: number | null | undefined }) {
  if (stars === null) return null;
  return <span className="star-count">
    <StarIcon /><StarNumber stars={stars} />{stars !== undefined && <span className="visually-hidden"> stars</span>}
  </span>;
}
