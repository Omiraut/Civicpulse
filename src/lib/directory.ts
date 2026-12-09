import exercise from '../../pilot/catalog.json';
import { parsePilot, areaBounds, type PilotCatalog } from './pilot-catalog';
import { categories, departments } from './taxonomy';

export { categories, departments } from './taxonomy';

export const pilot = parsePilot(exercise);
if (pilot.mode !== 'exercise') throw new Error('Only an exercise catalog can run in the demo application.');

export const { district, reviewDesk } = pilot;
export const sampleTracking = pilot.id === 'suryanagar-exercise' && pilot.version === 'demo-2026-02'
  ? { id: 'CP-1042', code: 'DEMO42' }
  : null;
export function publicDirectory(catalog: PilotCatalog) {
  const { district, reviewDesk } = catalog;
  const desks = catalog.desks.map(({ id, label, area }) => ({ id, label, area }));
  const areas = catalog.areas.map(({ id, label, mapLabel, kind, boundary }) => (
    { id, label, mapLabel, kind, boundary, bounds: areaBounds(boundary) }
  ));
  return { district, reviewDesk, areas, categories, departments, desks,
    pilot: { id: catalog.id, version: catalog.version, mode: catalog.mode } };
}
export const directory = publicDirectory(pilot);
export const { areas, desks } = directory;

export const statusLabels = {
  review: 'Awaiting review',
  submitted: 'Awaiting acknowledgment',
  acknowledged: 'Acknowledged',
  in_progress: 'In progress',
  needs_info: 'Information requested',
  resolved: 'Resolved by authority',
  confirmed: 'Confirmed by citizen',
  reopened: 'Reopened',
  referred: 'Official referral',
  duplicate: 'Linked to existing incident',
} as const;
