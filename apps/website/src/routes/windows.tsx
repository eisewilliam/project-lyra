import { createFileRoute } from '@tanstack/react-router';
import { platformHead } from '../pages.ts';
import { PlatformPage } from '../platform/PlatformPage.tsx';

export const Route = createFileRoute('/windows')({
  head: () => platformHead('windows'),
  component: () => <PlatformPage platform="windows" />,
});
