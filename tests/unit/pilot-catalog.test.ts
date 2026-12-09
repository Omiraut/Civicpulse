import { describe, expect, it } from 'vitest';
import exercise from '../../pilot/catalog.json';
import proposal from '../../pilot/proposal.example.json';
import { intake } from '../../src/lib/contracts';
import { areaBounds, parsePilot, reviewGaps } from '../../src/lib/pilot-catalog';
import { decideRoute } from '../../src/lib/routing';

describe('exercise and proposed pilot catalogs', () => {
  it('checks the structure of a proposal and reports unverified responsibilities', () => {
    const draft = parsePilot(proposal);
    expect(draft.mode).toBe('proposed');
    expect(reviewGaps(draft)).toContain('Rule municipality-ward/lights needs a responsibility reference.');
  });

  it('rejects duplicate area and category assignments, out-of-area desks and restricted workflows', () => {
    const [rule] = exercise.rules;
    expect(() => parsePilot({ ...exercise, rules: [rule, rule] })).toThrow('Only one desk');
    expect(() => parsePilot({ ...exercise, rules: [{ ...rule, desk: 'devgaon' }] })).toThrow('belonging');
    expect(() => parsePilot({ ...exercise, rules: [{ ...rule, category: 'police' }] })).toThrow('official referral');
  });

  it('validates rings and calculates map bounds for multi-part areas', () => {
    const points = [[1, 1], [3, 1], [3, 3], [1, 1]];
    const catalog = parsePilot({ ...exercise, areas: exercise.areas.map((area, index) => index === 0
      ? { ...area, boundary: { type: 'MultiPolygon', coordinates: [[points], [[[5, 5], [6, 5], [6, 6], [5, 5]]]] } }
      : area) });
    expect(areaBounds(catalog.areas[0].boundary)).toEqual([1, 1, 6, 6]);
    expect(() => parsePilot({ ...exercise, areas: [{ ...exercise.areas[0],
      boundary: { type: 'Polygon', coordinates: [[[1, 1], [2, 1], [2, 2], [1, 2]]] } },
    ...exercise.areas.slice(1)] })).toThrow('Polygon rings must close');
  });

  it('uses configured decisions and review desk without changing the routing engine', () => {
    const report = intake.parse({ description: 'The road has a pothole by the school.', area: 'city' });
    const before = parsePilot(exercise);
    const configured = parsePilot({ ...exercise, version: 'exercise-next', reviewDesk: 'triage',
      desks: exercise.desks.map((desk) => desk.id === 'district' ? { ...desk, id: 'triage' } : desk),
      rules: [...exercise.rules, { area: 'city', category: 'roads', desk: 'municipal' }] });
    expect(decideRoute(report, [], before)).toMatchObject({ kind: 'review', desk: 'district' });
    expect(decideRoute(report, [], configured)).toMatchObject({ kind: 'assigned', desk: 'municipal', version: 'exercise-next' });
    expect(decideRoute({ ...report, area: 'devgaon' }, [], configured)).toMatchObject({ kind: 'review', desk: 'triage' });
  });
});
