import { AuthorityDesk } from '@/components/authority-desk';
import { pageStaff } from '@/lib/staff-page';

export const metadata = { title: 'Authority desk' };
export default async function AuthorityPage() {
  return <AuthorityDesk staff={await pageStaff()} demoEnabled={process.env.CIVIC_DISABLE_DEMO_DESKS!=='true'} />;
}
