import { StaffAccess } from '@/components/staff-access';
import { pageStaff } from '@/lib/staff-page';

export const metadata = { title: 'Staff access' };
export default async function StaffPage() { return <StaffAccess staff={await pageStaff()} />; }
