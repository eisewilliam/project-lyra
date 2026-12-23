import { WindowTransport } from '@/surfaces/window';
import type { PlaybackCaps } from '@/types/tauri-contracts';
import { playbackPlayPause } from '@/utils/tauri-commands';
import type { SkipDirection } from '../hooks/use-track-skip';
import { noop } from '../utils';

export function TransportControls({
  caps,
  isPlaying,
  togglePlaying,
  onSkip,
}: Readonly<{
  /** Buttons for controls the player does not support are disabled. */
  caps: PlaybackCaps;
  isPlaying: boolean;
  togglePlaying: () => void;
  onSkip: (direction: SkipDirection) => void;
}>) {
  return (
    <WindowTransport
      playing={isPlaying}
      canPrevious={caps.previous}
      canToggle={caps.play_pause}
      canNext={caps.next}
      onPrevious={() => onSkip(-1)}
      onToggle={() => {
        togglePlaying();
        playbackPlayPause().catch(noop);
      }}
      onNext={() => onSkip(1)}
    />
  );
}
