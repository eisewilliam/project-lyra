import { createFileRoute } from '@tanstack/react-router';
import { platformHead } from '../pages.ts';
import { PlatformPage } from '../platform/PlatformPage.tsx';

export const Route = createFileRoute('/macos')({
  head: () => platformHead('macos'),
  component: () => <PlatformPage platform="macos" />,
});
