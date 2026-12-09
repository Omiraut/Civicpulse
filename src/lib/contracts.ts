import { z } from 'zod';
import { categories, departments } from './directory';

export const statuses = ['review', 'submitted', 'acknowledged', 'in_progress', 'needs_info', 'resolved', 'confirmed', 'reopened', 'referred', 'duplicate'] as const;
export type Status = (typeof statuses)[number];

const image = z.string().max(1_400_000).regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/);
export const intake = z.object({
  description: z.string().trim().min(15, 'Describe the issue in at least 15 characters.').max(2000),
  category: z.enum(categories.map((item) => item.id)).optional(),
  department: z.enum(departments.map((item) => item.id)).optional(),
  area: z.string().regex(/^[a-z0-9][a-z0-9-]{0,23}$/).optional(),
  location: z.string().trim().max(160).optional(),
  coordinates: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }).optional(),
  image: image.optional(),
  notifications: z.boolean().default(false),
  notificationToken: z.string().max(512).optional(),
}).strict();
export type Intake = z.infer<typeof intake>;

export type Route = {
  kind: 'assigned' | 'review' | 'referral';
  category: string;
  area: string | null;
  desk: string | null;
  reason: string;
  version: string;
  officialUrl?: string;
};

export const tracking = z.object({
  id: z.string().trim().toUpperCase().regex(/^CP-[A-Z0-9]{4,16}$/, 'Enter a Civic Pulse ID such as CP-1042.'),
  code: z.string().trim().min(6).max(64),
});
const update = z.object({
  version: z.number().int().positive(),
  note: z.string().trim().max(1000).optional(),
});
export const citizenUpdate = tracking.merge(update).extend({
  action: z.enum(['confirm', 'reopen', 'provide_info', 'record_reference']),
});
export const officerUpdate = update.extend({
  action: z.enum(['acknowledge', 'start', 'request_info', 'resolve', 'transfer', 'link_duplicate']),
  target: z.string().trim().max(24).optional(),
  authorityReceipt: z.string().trim().min(1).max(120).optional(),
  proofReference: z.string().trim().max(120).optional(),
  proofImage: image.optional(),
});
export type OfficerUpdate = z.infer<typeof officerUpdate>;
export type CitizenUpdate = z.infer<typeof citizenUpdate>;

export type CaseEvent = {
  status: Status;
  at: string;
  note: string;
  proofReference?: string;
  proofImage?: string;
};
export type CaseView = {
  id: string;
  version: number;
  status: Status;
  description: string;
  category: string;
  area: string | null;
  desk: string | null;
  route: Route;
  location: string | null;
  image?: string | null;
  reportedAt: string;
  officialReference: string | null;
  authorityReceipt?: string | null;
  deadlines?: { acknowledgment: string | null; resolution: string | null; acknowledged: boolean };
  duplicateOf: string | null;
  events: CaseEvent[];
};

export const filters = z.object({
  area: z.string().regex(/^[a-z0-9][a-z0-9-]{0,23}$/).optional(),
  category: z.enum(categories.filter(({ id }) => id !== 'police').map((item) => item.id)).optional(),
  days: z.enum(['7', '30', '90']).default('30'),
});

export type Count = number | null;
export type Summary = {
  updatedAt: string | null;
  reports: Count;
  incidents: Count;
  inProgress: Count;
  resolved: Count;
  statuses: { label: string; count: Count }[];
  categories: { id: string; label: string; count: number; color: string }[];
  trend: { date: string; reported: Count; resolved: Count }[];
  medianAcknowledgmentHours: Count;
  medianResolutionHours: Count;
  acknowledgmentCount: Count;
  resolutionCount: Count;
};
