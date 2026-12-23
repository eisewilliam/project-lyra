import { AppWindow, MicrophoneStage, PictureInPicture, type Icon } from '@phosphor-icons/react';

export type SurfaceId = 'window' | 'marquee' | 'overlay';

// One mark per surface, shared by the demo's switches and the notes under it.
export const surfaceIcons: Record<SurfaceId, Icon> = { window: AppWindow, marquee: PictureInPicture, overlay: MicrophoneStage };
