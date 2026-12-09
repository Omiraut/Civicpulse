import { redirect } from 'next/navigation';
import { Administration } from '@/components/administration';
import { pageStaff } from '@/lib/staff-page';

export const metadata = { title: 'Pilot administration' };
export default async function AdminPage() {
  const staff = await pageStaff();
  if (staff?.role !== 'admin') redirect('/staff');
  return <Administration staff={staff} />;
}
