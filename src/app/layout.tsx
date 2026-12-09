import type { Metadata } from 'next';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import './globals.css';
import { PilotProvider } from '@/components/pilot-context';
import { publicDirectory } from '@/lib/directory';
import { getActivePilot } from '@/lib/pilot-store';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Civic Pulse | Public Dashboard', template: '%s | Civic Pulse' },
  description: 'Report local civic issues, track action, and see how complaints are being resolved.',
};

export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><PilotProvider value={publicDirectory(await getActivePilot())}><Shell>{children}</Shell></PilotProvider></body></html>;
}
