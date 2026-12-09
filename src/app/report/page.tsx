import { ReportForm } from '@/components/report-form';
import { pageStaff } from '@/lib/staff-page';
import { enabledChannels } from '@/lib/notifications';

export const metadata = { title: 'Report an issue' };

export default async function ReportPage({ searchParams }: { searchParams: Promise<{ assisted?: string; lang?: string }> }) {
  const query=await searchParams;
  const staff=query.assisted==='1' ? await pageStaff() : null;
  return <ReportForm assisted={Boolean(staff)} marathi={query.lang==='mr'} channels={enabledChannels()} />;
}
