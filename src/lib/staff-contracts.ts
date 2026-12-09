import { z } from 'zod';

export const emailSchema = z.email().trim().toLowerCase().max(254);
export const passwordSchema = z.string().min(12).max(128);
export const credentials = z.object({ email: emailSchema, password: z.string().min(1).max(128) });
export const inviteInput = z.object({
  name: z.string().trim().min(2).max(100),
  email: emailSchema,
  role: z.enum(['admin', 'officer']),
  desk: z.string().max(24).optional(),
  duty: z.enum(['primary', 'backup']).default('primary'),
});
export const acceptInput = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/), password: passwordSchema });
export type Staff = { id: string; name: string; email: string; role: 'admin' | 'officer'; desk: string | null; duty: 'primary' | 'backup' };
export type StaffListItem = Staff & { active: boolean; enrolled: boolean };

export const targetInput = z.object({
  desk: z.string().max(24), category: z.string().max(24),
  acknowledgmentHours: z.number().int().min(1).max(720),
  resolutionHours: z.number().int().min(1).max(2160),
}).refine((target) => target.resolutionHours >= target.acknowledgmentHours, 'Resolution must be due after acknowledgment.');
export type Target = z.infer<typeof targetInput>;
