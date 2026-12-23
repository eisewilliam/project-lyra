import { useEffect, useState } from 'react';

let request: Promise<number | null> | undefined;

// One request per visit, to the site's own Worker, which caches GitHub's count.
function fetchStars() {
  request ??= fetch('/api/github-stars')
    .then(response => (response.ok ? response.json() as Promise<{ stars?: unknown }> : null))
    .then(body => (typeof body?.stars === 'number' && Number.isInteger(body.stars) && body.stars > 0 ? body.stars : null))
    .catch(() => null);
  return request;
}

// Undefined while loading, null when there is no count to show.
export function useGitHubStars() {
  const [stars, setStars] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    void fetchStars().then(count => { if (live) setStars(count); });
    return () => { live = false; };
  }, []);
  return stars;
}
