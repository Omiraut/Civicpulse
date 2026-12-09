import { categories } from './directory';
import type { Count, Status, Summary } from './contracts';

export type DailyFact = {
  date: string;
  area: string | null;
  category: string;
  kind: 'reported' | 'incident' | 'resolved';
  status?: Status;
  count: number;
  acknowledgmentHours?: number[];
  resolutionHours?: number[];
};

const dayMs = 86_400_000;
const minimum = 3;
const hideSmall = (count: number): Count => count > 0 && count < minimum ? null : count;
const day = (time: number) => new Date(time).toISOString().slice(0, 10);
const count = (facts: DailyFact[]) => facts.reduce((sum, fact) => sum + fact.count, 0);
const active: Status[] = ['acknowledged', 'in_progress', 'needs_info', 'reopened'];
const resolved: Status[] = ['resolved', 'confirmed'];

function median(values: number[]) {
  if (values.length < minimum) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const half = Math.floor(sorted.length / 2);
  return Math.round(sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2);
}

export function summarize(facts: DailyFact[], updatedAt: string | null, options: { days: string; area?: string; category?: string }): Summary {
  const today = Date.parse(day(updatedAt ? Date.parse(updatedAt) : Date.now()));
  const days = Number(options.days);
  const start = today - (days - 1) * dayMs;
  const reportable = facts.filter((fact) => fact.category !== 'police' && (!options.area || options.area === fact.area)
    && (!options.category || options.category === fact.category) && fact.date >= day(start) && fact.date <= day(today));
  const unique = reportable.filter((fact) => fact.kind === 'incident');
  const reports = reportable.filter((fact) => fact.kind === 'reported');
  const total = count(unique);
  const visible = total >= minimum;
  const countStatus = (group: Status[]) => count(unique.filter((fact) => fact.status && group.includes(fact.status)));
  const progress = countStatus(active);
  const closed = countStatus(resolved);
  const step = days === 7 ? 1 : days === 30 ? 5 : 15;
  const acknowledgmentHours = unique.flatMap((fact) => fact.acknowledgmentHours ?? []);
  const resolutionHours = unique.flatMap((fact) => fact.resolutionHours ?? []);
  return {
    updatedAt,
    reports: total === 0 && count(reports) === 0 ? 0 : visible ? hideSmall(count(reports)) : null,
    incidents: hideSmall(total),
    inProgress: visible ? hideSmall(progress) : total === 0 ? 0 : null,
    resolved: visible ? hideSmall(closed) : total === 0 ? 0 : null,
    statuses: [
      { label: 'Awaiting review or acknowledgment', count: countStatus(['review', 'submitted']) },
      { label: 'In progress', count: progress },
      { label: 'Resolved by authority', count: countStatus(['resolved']) },
      { label: 'Confirmed by citizen', count: countStatus(['confirmed']) },
      { label: 'Official referral', count: countStatus(['referred']) },
    ].map((item) => ({ ...item, count: visible ? hideSmall(item.count) : total === 0 ? 0 : null })),
    categories: visible ? categories.flatMap((category) => {
      const value = count(unique.filter((fact) => fact.category === category.id));
      return value >= minimum ? [{ id: category.id, label: category.label, color: category.color, count: value }] : [];
    }).sort((a, b) => b.count - a.count) : [],
    trend: Array.from({ length: Math.ceil(days / step) }, (_, index) => {
      const from = day(start + index * step * dayMs);
      const to = day(start + (index + 1) * step * dayMs);
      const bucket = reportable.filter((fact) => fact.date >= from && fact.date < to);
      return { date: from, reported: visible ? hideSmall(count(bucket.filter((fact) => fact.kind === 'reported'))) : total === 0 ? 0 : null,
        resolved: visible ? hideSmall(count(bucket.filter((fact) => fact.kind === 'resolved'))) : total === 0 ? 0 : null };
    }),
    medianAcknowledgmentHours: visible ? median(acknowledgmentHours) : null,
    medianResolutionHours: visible ? median(resolutionHours) : null,
    acknowledgmentCount: visible ? hideSmall(acknowledgmentHours.length) : null,
    resolutionCount: visible ? hideSmall(resolutionHours.length) : null,
  };
}
