import { loadSummary } from '@/lib/snapshots';
import { hotspots } from '@/lib/insights';
import { filters } from '@/lib/contracts';
import { Dashboard } from '@/components/dashboard';

export const dynamic = 'force-dynamic';

export default async function Home({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams;
  const parsed = filters.safeParse({ area: query.area || undefined, category: query.category || undefined, days: query.days || undefined });
  const selected = parsed.success ? parsed.data : { days: '30' as const };
  const [data, groups] = await Promise.all([loadSummary(selected),hotspots()]);
  return <Dashboard initial={data} selected={selected} hotspots={groups} />;
}
