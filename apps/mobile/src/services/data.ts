/**
 * The app's only path to the database.
 *
 * Two credentials, and neither is a secret:
 *   - the project's publishable key, which is public by design
 *   - the identity token from the gateway, which expires in 15 minutes
 *
 * The data client refuses a secret key on construction, so a mistake here cannot
 * quietly turn every ownership rule into decoration.
 *
 * First login needs one row: every app table carries a foreign key to
 * public.app_users, and a valid token is not a row. The core migration's insert
 * policy lets a signed-in user create exactly their own row, with the github id
 * bound to the token claim, so provisioning is one insert and no new migration.
 */
import { AgentHubDataClient, DataError } from '../../../../packages/data-client/src/index';
import { exchangePatForIdentity, IdentityError, isFresh } from './identity';
import { getGatewayUrl, getIdentity, getPat, getUser, saveIdentity, getAccountScope, isAccountCurrent } from './secure-store';
import type { DisplayMode } from './display-modes';

export const SUPABASE_URL = 'https://bbufyzatmeuhjmkoqrmc.supabase.co';
/** Public identifier, not a credential: it grants nothing without an identity token. */
export const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_q9Ki9A0G0zLU-I2ooCu2QQ_qqks4PQL';

/**
 * A usable identity token, minted from the stored PAT when the cached one is
 * nearly expired. Null means the app has no identity right now, and callers show
 * that rather than pretending.
 */
export async function accessToken(fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const scope = await getAccountScope();
  if (!scope) return null;
  const cached = await getIdentity();
  if (cached && isAccountCurrent(scope) && isFresh(cached.expiresAt)) return cached.token;

  const pat = await getPat();
  if (!pat || !isAccountCurrent(scope)) return null;
  try {
    const fresh = await exchangePatForIdentity(pat, await getGatewayUrl(), fetchImpl);
    if (!isAccountCurrent(scope)) return null;
    await saveIdentity(fresh.access_token, fresh.expires_at, fresh.user_id, scope);
    return isAccountCurrent(scope) ? fresh.access_token : null;
  } catch {
    return null;
  }
}

export const data = new AgentHubDataClient({
  url: SUPABASE_URL,
  publishableKey: SUPABASE_PUBLISHABLE_KEY,
  getAccessToken: () => accessToken(),
});

export type ProvisionResult = 'created' | 'already' | 'unavailable';

/**
 * Creates the caller's app_users row if it is missing. 'already' is a normal
 * answer: the insert policy rejects a duplicate with 409, which means the row is
 * there and correct.
 */
export async function provisionAppUser(): Promise<ProvisionResult> {
  const identity = await getIdentity();
  const user = await getUser();
  if (!identity || !user) return 'unavailable';

  try {
    await data.insert('app_users', {
      id: identity.userId,
      github_id: user.id,
      github_login: user.login,
    });
    return 'created';
  } catch (e) {
    if (e instanceof DataError && e.code === 'conflict') return 'already';
    if (e instanceof DataError && (e.code === 'unauthorized' || e.code === 'forbidden')) {
      return 'unavailable';
    }
    throw e;
  }
}

export interface AgentRow {
  id: string;
  name: string;
  vendor: string;
}

/** The agent catalogue from the database, not a hard-coded list. */
export async function loadAgents(): Promise<AgentRow[]> {
  return data.select<AgentRow>('agents', { columns: 'id,name,vendor', order: 'name' });
}

export interface SessionRow {
  id: string;
  branch: string;
  status: string;
  agent_id: string;
  environment_id: string | null;
  created_at: string;
  ended_at: string | null;
  gateway_session_id: string | null;
  workflow_run_url: string | null;
  display_mode?: DisplayMode;
}

/** Session history from the database, newest first. */
export async function loadSessions(limit = 30): Promise<SessionRow[]> {
  return data.select<SessionRow>('sessions', {
    columns: 'id,branch,status,agent_id,environment_id,created_at,ended_at,gateway_session_id,workflow_run_url,display_mode',
    order: 'created_at',
    ascending: false,
    limit,
  });
}

/** Records what happened to a session row. Best effort: a missing row is not an error worth showing. */
export async function setSessionStatus(id: string, status: string): Promise<void> {
  try {
    await data.update('sessions', { status, ended_at: new Date().toISOString() }, { id });
  } catch {
    /* the row may not exist yet, or the device is offline */
  }
}

/**
 * Records the chosen display mode on the session row.
 *
 * 'missing' is a real answer, not a failure: a policy-scoped update that matches
 * no row comes back empty, which means this device has no row for the session
 * yet. The choice still lives in the local record, so the screen keeps working.
 */
export async function setDisplayMode(
  id: string,
  mode: DisplayMode,
): Promise<'recorded' | 'missing' | 'unavailable'> {
  try {
    const rows = await data.update('sessions', { display_mode: mode }, { id });
    return rows.length > 0 ? 'recorded' : 'missing';
  } catch (e) {
    if (e instanceof DataError && (e.code === 'unauthorized' || e.code === 'forbidden')) return 'unavailable';
    if (e instanceof DataError && e.code === 'not_found') return 'missing';
    throw e;
  }
}

export interface SessionEventRow {
  id: number;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: string;
}

/** A session's structured events, oldest first, for the conversation view (mode B). */
export async function loadSessionEvents(sessionId: string, limit = 200): Promise<SessionEventRow[]> {
  return data.select<SessionEventRow>('session_events', {
    columns: 'id,event_type,payload,created_at',
    filters: { session_id: sessionId },
    order: 'created_at',
    limit,
  });
}

/**
 * Records one structured event. Best effort by design: the terminal keeps working
 * whether or not this lands, and a session with no row yet is not worth an alert.
 */
export async function recordSessionEvent(
  sessionId: string,
  eventType: string,
  payload: Record<string, unknown> = {},
): Promise<void> {
  try {
    const identity = await getIdentity();
    if (!identity) return;
    await data.insert('session_events', {
      session_id: sessionId,
      user_id: identity.userId,
      event_type: eventType,
      payload,
    });
  } catch {
    /* offline, no row yet, or no identity: the stream itself is unaffected */
  }
}

export interface EnvironmentRow {
  id: string;
  name: string;
  family: string;
  runtime_type: string;
}

export async function loadEnvironments(): Promise<EnvironmentRow[]> {
  return data.select<EnvironmentRow>('environments', { columns: 'id,name,family,runtime_type', order: 'name' });
}

/** The five memory scopes the master prompt separates (§11.3). */
export const MEMORY_TABLES = [
  'global_memories',
  'project_memories',
  'agent_memories',
  'conversation_summaries',
  'knowledge_items',
] as const;

export interface MemoryScopeCount {
  table: (typeof MEMORY_TABLES)[number];
  count: number;
  /** True when the read stopped at the cap, so the number is a floor, not a total. */
  capped: boolean;
}

const COUNT_CAP = 200;

/**
 * Row counts per memory scope. No count endpoint is used, so a scope holding
 * more than the cap reports the cap and says so rather than inventing a total.
 */
export async function loadMemoryCounts(): Promise<MemoryScopeCount[]> {
  const out: MemoryScopeCount[] = [];
  for (const table of MEMORY_TABLES) {
    const rows = await data.select<{ id: string }>(table, { columns: 'id', limit: COUNT_CAP });
    out.push({ table, count: rows.length, capped: rows.length >= COUNT_CAP });
  }
  return out;
}

export { IdentityError };
