import { TrackForm } from '@/components/track-form';

export const metadata = { title: 'Track a case' };

export default async function TrackPage({ searchParams }: { searchParams: Promise<{ id?: string; lang?: string }> }) {
  const { id, lang } = await searchParams;
  return <TrackForm marathi={lang==='mr'} initialId={typeof id === 'string' ? id.slice(0, 24) : ''} />;
}
