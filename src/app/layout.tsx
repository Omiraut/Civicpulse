import type { Metadata } from 'next';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import './globals.css';
import { Shell } from '@/components/shell';

export const metadata: Metadata = {
  title: { default: 'Civic Pulse | Public Dashboard', template: '%s | Civic Pulse' },
  description: 'Report local civic issues, track action, and see how complaints are being resolved.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body><Shell>{children}</Shell></body></html>;
}
