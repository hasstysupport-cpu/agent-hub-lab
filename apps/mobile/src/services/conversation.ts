/**
 * Session events as a readable timeline (display mode B).
 *
 * What this is not: ACP or app-server messages. The runner streams the agent's
 * PTY, so the app records the structured events it actually sees - session start,
 * agent start, sign-in, git operations, close - and this module turns those rows
 * into the lines the conversation screen shows.
 *
 * Payloads are summarised, never dumped. Only scalar values survive, and keys
 * that look like credentials are dropped even though the writer is not supposed
 * to store them: the reader is the last place that can keep a token off screen.
 */
import type { TranslationKey } from '../i18n/en';

export interface RawSessionEvent {
  id: number | string;
  event_type: string;
  payload: unknown;
  created_at: string;
}

export type EventKind = 'session' | 'agent' | 'auth' | 'git' | 'error' | 'other';

export interface ConversationItem {
  key: string;
  kind: EventKind;
  labelKey: TranslationKey;
  /** The raw event type, shown for events this build does not know. */
  rawType: string;
  detail: string;
  at: string;
}

const KNOWN: Record<string, { labelKey: TranslationKey; kind: EventKind }> = {
  session_started: { labelKey: 'event_session_started', kind: 'session' },
  agent_started: { labelKey: 'event_agent_started', kind: 'agent' },
  agent_exited: { labelKey: 'event_agent_exited', kind: 'agent' },
  auth_completed: { labelKey: 'event_auth_completed', kind: 'auth' },
  auth_failed: { labelKey: 'event_auth_failed', kind: 'auth' },
  git_status: { labelKey: 'event_git_status', kind: 'git' },
  git_push_result: { labelKey: 'event_git_push_result', kind: 'git' },
  session_closed: { labelKey: 'event_session_closed', kind: 'session' },
  session_error: { labelKey: 'event_session_error', kind: 'error' },
  checkpoint_saved: { labelKey: 'event_checkpoint_saved', kind: 'session' },
};

const SECRET_KEY = /token|secret|password|passwd|credential|authorization|cookie|api[-_]?key|code/i;
const MAX_VALUE = 80;

function isScalar(value: unknown): value is string | number | boolean {
  return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
}

/**
 * A short, safe summary of a payload: at most `maxFields` scalar fields, in the
 * payload's own order, credential-shaped keys dropped, long values cut.
 */
export function summarizePayload(payload: unknown, maxFields = 3): string {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return '';
  const parts: string[] = [];
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    if (parts.length >= maxFields) break;
    if (SECRET_KEY.test(key)) continue;
    if (!isScalar(value)) continue;
    let text = String(value);
    if (text.length > MAX_VALUE) text = `${text.slice(0, MAX_VALUE)}…`;
    parts.push(`${key}=${text}`);
  }
  return parts.join(' · ');
}

/** Oldest first, whatever order the rows arrive in. */
export function toConversation(events: RawSessionEvent[]): ConversationItem[] {
  const rows = [...events].sort((a, b) => {
    const ta = Date.parse(a.created_at);
    const tb = Date.parse(b.created_at);
    if (Number.isNaN(ta) || Number.isNaN(tb)) return 0;
    return ta - tb;
  });
  return rows.map((row) => {
    const known = KNOWN[row.event_type];
    return {
      key: String(row.id),
      kind: known?.kind ?? 'other',
      labelKey: known?.labelKey ?? 'event_other',
      rawType: row.event_type,
      detail: summarizePayload(row.payload),
      at: row.created_at,
    };
  });
}
