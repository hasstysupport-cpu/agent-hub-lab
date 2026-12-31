import type { SessionRecord } from './session-store';
import { isMobileAgentId } from '../catalog/mobile-launch';

/** Never serialize unknown fields, prompt text or a provider/WebView URL.
 * Session and provider credentials are intentionally not part of this shape. */
export function sessionRecordMetadata(record: SessionRecord): SessionRecord {
  return {
    sid: record.sid,
    repo: record.repo,
    ref: record.ref,
    ...(isMobileAgentId(record.agentId) ? { agentId: record.agentId } : {}),
    createdAt: record.createdAt,
    endedAt: record.endedAt,
    phase: record.phase,
    runId: record.runId,
    displayMode: record.displayMode,
  };
}
