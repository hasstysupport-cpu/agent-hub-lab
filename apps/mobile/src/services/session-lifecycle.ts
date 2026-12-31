import type { SessionRecord } from './session-store';
import { isMobileAgentId, readSelectedAgent } from '../catalog/mobile-launch';

export type LiveState = 'checking' | 'online' | 'waiting' | 'offline' | 'unknown' | 'closed' | 'expired';
export function isConfirmedEnded(r: SessionRecord): boolean {
  return (r.phase === 'closed' || r.phase === 'expired') && typeof r.endedAt === 'number' && Number.isFinite(r.endedAt);
}
export function observedSessionState(raw: Record<string, unknown>): LiveState {
  if (raw.phase === 'closed' || raw.phase === 'expired') return raw.phase;
  if (raw.runner_attached === true) return 'online';
  if (raw.runner_attached === false) return raw.phase === 'pending' ? 'waiting' : 'offline';
  return raw.phase === 'pending' ? 'waiting' : 'unknown';
}
export function stateForRecord(r: SessionRecord, observation?: LiveState): LiveState {
  if (observation === 'closed' || observation === 'expired') return observation;
  if (isConfirmedEnded(r)) return r.phase as 'closed' | 'expired';
  return observation ?? 'checking';
}
export function confirmedEndPatch(state: LiveState, record: SessionRecord, now: number): Partial<SessionRecord> | null {
  return state === 'closed' || state === 'expired' ? { phase: state, endedAt: record.endedAt ?? now } : null;
}
export function sessionOpenRoute(record: SessionRecord, observation?: LiveState) {
  const state = stateForRecord(record, observation);
  if (state === 'closed' || state === 'expired') return null;
  return state === 'waiting' ? `/launch/${record.sid}` : record.displayMode === 'web' ? `/web-ui/${record.sid}` : `/terminal/${record.sid}`;
}
export function restartRoute(record: SessionRecord, verifiedCheckpoint?: { repo: string; ref: string }) {
  if (!isConfirmedEnded(record) || !record.repo.trim() || !record.ref.trim()) return null;
  const mode = readSelectedAgent(record.agentId);
  if (!mode || !isMobileAgentId(mode)) return null;
  return { pathname: '/task-config' as const, params: { repo:verifiedCheckpoint?.repo ?? record.repo, ref:verifiedCheckpoint?.ref ?? record.ref, agentId: mode, ...(verifiedCheckpoint ? {resumeSessionId:record.sid} : {}) } };
}
export function matchesSession(record: SessionRecord, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const haystack = [record.displayName ?? '', record.repo, record.ref, record.agentId ?? 'codex', record.sid].join(' ').toLowerCase();
  return words.every(word => haystack.includes(word));
}
