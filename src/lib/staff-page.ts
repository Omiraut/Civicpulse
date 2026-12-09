import { cookies } from 'next/headers';
import { readStaff, staffCookie } from './staff';

export async function pageStaff() {
  return readStaff((await cookies()).get(staffCookie)?.value);
}
