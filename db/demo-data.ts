import { areas, desks, pilot, sampleTracking } from '../src/lib/directory';
import type { Route, Status } from '../src/lib/contracts';

const descriptions: Record<string, string> = {
  waste: 'Uncollected garbage is blocking part of the footpath near the community market.',
  roads: 'A pothole has opened near the bus stop and needs inspection.',
  lights: 'Two streetlights along the main lane have been out for several evenings.',
  drainage: 'The roadside drain is blocked and water is collecting near nearby homes.',
  traffic: 'The signal at the market junction is intermittently out of service.',
  revenue: 'I need help finding the official service for correcting a land record.',
  government: 'I need help identifying the official grievance channel for a public service.',
  other: 'A damaged public fixture near the community hall needs to be inspected.',
};
const cycle = ['waste', 'roads', 'waste', 'lights', 'drainage', 'roads', 'traffic', 'waste', 'drainage', 'other', 'lights', 'revenue', 'government'];

export function makeDemoData(now = new Date()) {
  if (!sampleTracking) return [];
  const { id: sampleId } = sampleTracking;
  const at = new Date(now);
  at.setUTCHours(0, 0, 0, 0);
  const hour = 3_600_000;
  return Array.from({ length: 230 }, (_, index) => {
    const id = index === 0 ? sampleId : `CP-${1100 + index}`;
    const category = index === 0 ? 'lights' : cycle[(index * 5 + Math.floor(index / 11)) % cycle.length];
    const area = areas[index === 0 || index % 9 < 5 ? 0 : index % 9 < 7 ? 1 : 2];
    const daysAgo = index === 0 ? 3 : Math.floor(index * 0.157);
    const createdAt = new Date(at.getTime() - daysAgo * 24 * hour - (index % 9) * hour);
    const referred = ['revenue', 'government'].includes(category);
    const review = !referred && (category === 'other' || index % 11 === 0 || category === 'traffic');
    const desk = referred ? null : review && index > 0 ? 'district' : desks.find((entry) => entry.area === area.id)!.id;
    const duplicate = index > 30 && index % 17 === 0;
    const status: Status = index === 0 ? 'in_progress' : referred ? 'referred' : duplicate ? 'duplicate' : review ? 'review'
      : ['confirmed', 'in_progress', 'resolved', 'submitted', 'confirmed', 'resolved', 'acknowledged', 'confirmed', 'in_progress', 'needs_info'][index % 10] as Status;
    const route: Route = {
      kind: referred ? 'referral' : status === 'review' || desk === 'district' ? 'review' : 'assigned',
      category, area: area.id, desk, version: pilot.version,
      reason: referred ? 'Use the listed official service to complete filing.' : desk === 'district'
        ? 'The district desk will verify who owns this issue.' : 'The incident location and service category match the local desk.',
      ...(referred ? { officialUrl: category === 'government' ? 'https://pgportal.gov.in/' : 'https://services.india.gov.in/' } : {}),
    };
    return { id, category, area: area.id, desk, status, route, createdAt,
      description: descriptions[category], location: index === 0 ? 'Ward 4, near the community library' : 'Near the local community market' };
  });
}

export function demoEvents(status: Status, createdAt: Date, now: Date) {
  let path: Status[] = ['submitted'];
  if (['review', 'referred', 'duplicate'].includes(status)) path = [status];
  if (['acknowledged', 'in_progress', 'needs_info', 'resolved', 'confirmed'].includes(status)) path.push('acknowledged');
  if (['in_progress', 'resolved', 'confirmed'].includes(status)) path.push('in_progress');
  if (['resolved', 'confirmed'].includes(status)) path.push('resolved');
  if (['confirmed', 'needs_info'].includes(status)) path.push(status);
  const stages = {
    submitted: 'Complaint recorded and queued for the local authority.',
    acknowledged: 'The assigned desk acknowledged receipt.',
    in_progress: 'The field team is inspecting the reported issue.',
    resolved: 'The assigned desk completed the work and recorded the action.',
    confirmed: 'The citizen confirmed the issue was resolved.',
    review: 'The district desk is checking jurisdiction.',
    referred: 'Official filing instructions were provided.',
    duplicate: 'The report was linked to the same incident.',
    needs_info: 'Please provide a nearby landmark.',
    reopened: 'The case was reopened following citizen feedback.',
  };
  return path.map((stage, index) => ({
    status: stage, note: stages[stage], at: new Date(Math.min(now.getTime(), createdAt.getTime() + index * 7 * 3_600_000)),
    proofReference: stage === 'resolved' ? 'DEMO-WORK-ORDER' : null,
  }));
}
