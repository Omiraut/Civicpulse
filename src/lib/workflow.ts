import { reviewDesk } from './directory';
import type { CitizenUpdate, OfficerUpdate, Status } from './contracts';

export class AppError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const officerTransitions: Partial<Record<Status, Partial<Record<OfficerUpdate['action'], Status>>>> = {
  submitted: { acknowledge: 'acknowledged', transfer: 'submitted', link_duplicate: 'duplicate' },
  acknowledged: { start: 'in_progress', request_info: 'needs_info', transfer: 'submitted', link_duplicate: 'duplicate' },
  review: { transfer: 'submitted', request_info: 'needs_info', link_duplicate: 'duplicate' },
  in_progress: { request_info: 'needs_info', resolve: 'resolved', transfer: 'submitted', link_duplicate: 'duplicate' },
  needs_info: { transfer: 'submitted' },
  reopened: { start: 'in_progress', transfer: 'submitted' },
};
const citizenTransitions: Partial<Record<Status, Partial<Record<CitizenUpdate['action'], Status>>>> = {
  resolved: { confirm: 'confirmed', reopen: 'reopened' },
  needs_info: { provide_info: 'review' },
  referred: { record_reference: 'referred' },
};

export function officerActions(status: Status) {
  return Object.keys(officerTransitions[status] ?? {}) as OfficerUpdate['action'][];
}

export function citizenActions(status: Status) {
  return Object.keys(citizenTransitions[status] ?? {}) as CitizenUpdate['action'][];
}

export function officerTransition(status: Status, action: OfficerUpdate['action'], target?: string, review = reviewDesk) {
  const next = officerTransitions[status]?.[action];
  if (!next) throw new AppError(409, 'This action is unavailable for the current case status.');
  return action === 'transfer' && target === review ? 'review' : next;
}

export function citizenTransition(status: Status, action: CitizenUpdate['action'], desk: string | null, review = reviewDesk) {
  const next = citizenTransitions[status]?.[action];
  if (!next) throw new AppError(409, 'This action is unavailable for the current case status.');
  return action === 'provide_info' && desk !== review ? 'in_progress' : next;
}
