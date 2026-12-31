import type { SessionRecord } from './session-store';
import { normalizeSessionDisplayName } from './session-display-name';
import { isDispatchState, verifiedStoredRunId } from './launch-session-core';
import { isMobileAgentId } from '../catalog/mobile-launch';

/** Never serialize unknown fields, prompt text or a provider/WebView URL.
 * Session and provider credentials are intentionally not part of this shape. */
export function sessionRecordMetadata(record: SessionRecord): SessionRecord {
  const runId=verifiedStoredRunId(record);
  const displayName=normalizeSessionDisplayName(record.displayName);
  return {
    sid: record.sid,
    repo: record.repo,
    ref: record.ref,
    ...(displayName ? { displayName } : {}),
    ...(isMobileAgentId(record.agentId) ? { agentId: record.agentId } : {}),
    createdAt: record.createdAt,
    endedAt: record.endedAt,
    phase: record.phase,
    ...(runId ? {runId,runIdSource:'gateway' as const} : {}),
    ...(isDispatchState(record.dispatchState) ? {dispatchState:record.dispatchState} : {}),
    displayMode: record.displayMode,
  };
}
