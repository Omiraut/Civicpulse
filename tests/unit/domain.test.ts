import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { intake } from '../../src/lib/contracts';
import { decideRoute, suggestCategory } from '../../src/lib/routing';
import { summarize, type DailyFact } from '../../src/lib/reporting';
import { validateImage } from '../../src/lib/security';
import { citizenTransition, officerTransition } from '../../src/lib/workflow';

describe('routing', () => {
  it('suggests a category in English and Marathi', () => {
    expect(suggestCategory('There is garbage on the street')).toBe('waste');
    expect(suggestCategory('रस्त्यावर कचरा जमा झाला आहे')).toBe('waste');
    expect(suggestCategory('Both garbage and a broken street light')).toBe('other');
  });

  it('assigns basic civic complaints to the office responsible for the area', () => {
    const values = intake.parse({ description: 'Garbage is piling up near the bus stop', area: 'devgaon' });
    expect(decideRoute(values, [])).toMatchObject({ category: 'waste', kind: 'assigned', desk: 'devgaon' });
  });

  it('sends conflicting pins and uncertain asset ownership to review', () => {
    const values = intake.parse({
      description: 'There is a pothole near the junction', category: 'roads',
      area: 'city', coordinates: { lat: 18.47, lng: 73.81 },
    });
    expect(decideRoute(values, ['devgaon'])).toMatchObject({ kind: 'review', desk: 'district' });
    expect(decideRoute({ ...values, coordinates: undefined }, [])).toMatchObject({ kind: 'review' });
  });

  it('uses official referrals for criminal reports without requiring a station boundary', () => {
    expect(decideRoute(intake.parse({
      description: 'I need to report a stolen vehicle', category: 'police',
    }), [])).toMatchObject({ kind: 'referral', desk: null, officialUrl: 'https://digitalpolice.gov.in/' });
  });
});

describe('case lifecycle and evidence', () => {
  it('enforces status transitions and reopens disputes', () => {
    expect(() => officerTransition('submitted', 'resolve')).toThrow();
    expect(officerTransition('submitted', 'acknowledge')).toBe('acknowledged');
    expect(officerTransition('in_progress', 'resolve')).toBe('resolved');
    expect(citizenTransition('resolved', 'reopen', 'municipal')).toBe('reopened');
    expect(citizenTransition('needs_info', 'provide_info', 'district')).toBe('review');
  });

  it('rejects a file disguised as an image', () => {
    expect(() => validateImage('data:image/png;base64,PGh0bWw+')).toThrow('valid JPEG, PNG, or WebP');
  });
});

describe('public reporting', () => {
  const day = '2026-12-03';
  const facts: DailyFact[] = [
    { date: day, area: 'city', category: 'waste', kind: 'reported', count: 7 },
    { date: day, area: 'city', category: 'waste', kind: 'incident', status: 'confirmed', count: 4,
      acknowledgmentHours: [1, 2, 3, 4], resolutionHours: [10, 20, 30, 40] },
    { date: day, area: 'city', category: 'waste', kind: 'incident', status: 'in_progress', count: 1 },
    { date: day, area: 'city', category: 'police', kind: 'incident', status: 'confirmed', count: 50 },
    { date: day, area: 'devgaon', category: 'lights', kind: 'incident', status: 'confirmed', count: 1 },
  ];

  it('counts reports separately from incidents and withholds categories below the threshold', () => {
    const result = summarize(facts, '2026-12-06T10:00:00Z', { days: '7', area: 'city' });
    expect(result).toMatchObject({ reports: 7, incidents: 5, resolved: 4, inProgress: null,
      medianAcknowledgmentHours: 3, medianResolutionHours: 25 });
    expect(result.categories.map(({ id }) => id)).toEqual(['waste']);
    expect(summarize(facts, '2026-12-06T10:00:00Z', { days: '7', area: 'devgaon' }).incidents).toBeNull();
  });

  it('defines the endpoints the client depends on', () => {
    const contract = parse(readFileSync('docs/openapi.yaml', 'utf8'));
    expect(Object.keys(contract.paths)).toContain('/officer/cases/{id}');
    expect(contract.paths['/cases'].post.responses['201']).toBeDefined();
    expect(contract.paths['/public/summary'].get.responses['200']).toBeDefined();
  });
});
