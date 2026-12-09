import { categories, pilot } from './directory';
import type { PilotCatalog } from './pilot-catalog';
import type { Intake, Route } from './contracts';

const referrals: Record<string, { officialUrl: string; reason: string }> = {
  police: { officialUrl: 'https://digitalpolice.gov.in/', reason: 'Use the official police citizen services directory or contact a police station. For immediate danger, call 112.' },
  traffic: { officialUrl: 'https://services.india.gov.in/', reason: 'For enforcement reports, find the applicable state traffic service in the official services directory. Traffic signal faults need local ownership review.' },
  revenue: { officialUrl: 'https://services.india.gov.in/', reason: 'Use the official services directory to find the state revenue or land-record service and the applicable filing instructions.' },
  government: { officialUrl: 'https://pgportal.gov.in/', reason: 'Check eligibility and file through CPGRAMS or the relevant official grievance portal.' },
};

export function suggestCategory(description: string) {
  const lower = description.toLowerCase();
  const matches = categories.filter((category) => category.keywords.some((word) =>
    /^[a-z]+$/.test(word) ? new RegExp(`\\b${word}\\b`).test(lower) : lower.includes(word)));
  return matches.length === 1 ? matches[0].id : 'other';
}

export function decideRoute(input: Intake, matches: readonly string[], catalog: PilotCatalog = pilot): Route {
  const category = input.category && input.category !== 'other' ? input.category : suggestCategory(input.description);
  const area = input.area ?? (matches.length === 1 ? matches[0] : null);
  const base = { category, area, version: catalog.version };
  const review = (reason: string): Route => ({ ...base, kind: 'review', desk: catalog.reviewDesk, reason });
  const referral = referrals[category];
  if (referral && !(category === 'traffic' && /signal|सिग्नल/i.test(input.description))) {
    return { ...base, ...referral, kind: 'referral', desk: null };
  }
  if (input.coordinates && (matches.length !== 1 || (input.area && matches[0] !== input.area))) {
    return review('The incident pin could not be matched to a single selected pilot area. The district desk will review the location.');
  }
  if (input.department && categories.find((item) => item.id === category)?.department !== input.department) {
    return review('The selected department and issue type need a jurisdiction check.');
  }
  const rule = catalog.rules.find((entry) => entry.area === area && entry.category === category);
  const desk = catalog.desks.find((item) => item.id === rule?.desk);
  if (!desk) return review('The review desk will check the issue type, location, or responsible asset owner.');
  return { ...base, kind: 'assigned', desk: desk.id, reason: `The incident location and service category match ${desk.label}.` };
}
