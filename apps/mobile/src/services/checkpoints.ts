/** Legacy cloud session row integration.
 * Existing RLS session rows remain useful for history/status. Raw terminal
 * checkpoint writes and resumes are disabled; reviewed context is handled
 * by workspace-checkpoint in device-private storage.
 */
import { data } from './data';
import { getIdentity } from './secure-store';
export { summarizeTail } from './checkpoint-summary';

export type CheckpointKind = 'git' | 'files' | 'summary' | 'agent-native';

export interface Checkpoint {
  id: string;
  session_id: string;
  kind: CheckpointKind;
  branch: string | null;
  commit_sha: string | null;
  summary: string | null;
  created_at: string;
}

/**
 * Creates the database row for a gateway session if it is missing.
 * 'already' is the normal answer on a resumed or re-opened session.
 */
export async function ensureSessionRow(
  sid: string,
  opts: { branch?: string; agentId?: string; environmentId?: string } = {},
): Promise<'created' | 'already' | 'unavailable'> {
  const identity = await getIdentity();
  if (!identity) return 'unavailable';
  try {
    await data.insert('sessions', {
      id: sid,
      user_id: identity.userId,
      agent_id: opts.agentId ?? 'codex',
      // 'linux-runner' is the seeded id of the GitHub-hosted Ubuntu runner, which
      // is what every dispatch targets today. Found the hard way: 'ubuntu-runner'
      // is not an id in that table, and the insert fails on the foreign key.
      environment_id: opts.environmentId ?? 'linux-runner',
      branch: opts.branch ?? 'main',
      status: 'running',
      gateway_session_id: sid,
    });
    return 'created';
  } catch (e) {
    const code = (e as { code?: string })?.code;
    if (code === 'conflict') return 'already';
    if (code === 'unauthorized' || code === 'forbidden') return 'unavailable';
    throw e;
  }
}

/**
 * Legacy callers pass terminal tails from session close/error. Never persist
 * those, even into RLS tables: they can contain login codes, secrets or raw
 * agent instructions. Use workspaceCheckpoints.saveReviewedNote instead.
 * Existing UI callers stay compatible and return a truthful false.
 */
export async function saveCheckpoint(_input: {
  sessionId: string; kind: CheckpointKind; branch?: string; commitSha?: string; summary?: string;
}): Promise<boolean> {
  return false;
}

export async function latestCheckpoint(sessionId: string): Promise<Checkpoint | null> {
  const rows = await data.select<Checkpoint>('session_checkpoints', {
    columns: 'id,session_id,kind,branch,commit_sha,summary,created_at',
    filters: { session_id: sessionId },
    order: 'created_at',
    ascending: false,
    limit: 1,
  });
  return rows[0] ?? null;
}

/**
 * What a resumed session should start with. Null means there is nothing to resume
 * from, and the caller must say that rather than opening an empty session and
 * calling it a continuation.
 */
export async function resumeContext(_sessionId: string): Promise<{ summary: string; branch: string | null } | null> {
  // Historical rows may be terminal-tail captures. Do not restore them into
  // a new agent prompt; the reviewed device-private checkpoint flow replaces this.
  return null;
}
