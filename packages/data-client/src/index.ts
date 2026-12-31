/**
 * Agent Hub data client (section 11.1, steps 8 and 9).
 *
 * The app talks to PostgREST with exactly two credentials:
 *   - `apikey`: the project's publishable key, which is public
 *   - `Authorization: Bearer <Agent Hub JWT>`, short-lived, from the identity bridge
 *
 * It cannot be constructed with a secret key. A secret key bypasses RLS, so the
 * moment it reached the app every ownership rule would be decoration. The
 * constructor refuses it, and the tests prove the refusal.
 *
 * Table names come from a fixed allowlist, so a caller cannot smuggle anything
 * else into the URL path.
 */

/** Tables the app may touch, matching the migrations. */
export const TABLES = [
  'app_users',
  'workspaces',
  'workspace_members',
  'projects',
  'agents',
  'environments',
  'agent_installations',
  'agent_configs',
  'sessions',
  'session_events',
  'session_checkpoints',
  'global_memories',
  'project_memories',
  'agent_memories',
  'conversation_summaries',
  'knowledge_items',
  'artifacts',
  'skills',
  'agent_skills',
  'tools',
  'agent_tools',
  'mcp_servers',
  'agent_mcp_servers',
] as const;

export type Table = (typeof TABLES)[number];

export type Filter = Record<string, string | number | boolean | null>;

export type DataErrorCode =
  | 'not_configured'
  | 'unauthorized'
  | 'forbidden'
  | 'not_found'
  | 'conflict'
  | 'rate_limited'
  | 'server'
  | 'network'
  | 'bad_request'
  | 'unknown';

export class DataError extends Error {
  constructor(
    public code: DataErrorCode,
    message: string,
    public status = 0,
  ) {
    super(message);
    this.name = 'DataError';
  }
}

export interface DataClientOptions {
  /** https://<ref>.supabase.co */
  url: string;
  /** sb_publishable_... — public by design. */
  publishableKey: string;
  /** Returns the current Agent Hub JWT, or null when the user is signed out. */
  getAccessToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
}

export interface SelectOptions {
  columns?: string;
  filters?: Filter;
  order?: string;
  ascending?: boolean;
  limit?: number;
  offset?: number;
}

function assertPublishableKey(key: string): void {
  if (!key) throw new DataError('not_configured', 'the publishable key is missing');
  if (/^sb_secret_/.test(key)) {
    throw new DataError('not_configured', 'a secret key must never be used in the app');
  }
  if (/^eyJ/.test(key)) {
    // Legacy keys are JWTs. The publishable key is not, so a JWT here is either
    // the old anon key or the service_role key, and we cannot tell them apart
    // without decoding in a runtime that may not have atob. Refuse both.
    throw new DataError('not_configured', 'use the publishable key; legacy JWT keys are not accepted in the app');
  }
}

function assertTable(table: string): asserts table is Table {
  if (!(TABLES as readonly string[]).includes(table)) {
    throw new DataError('bad_request', `unknown table: ${table}`);
  }
}

function buildQuery(options: SelectOptions): string {
  const params = new URLSearchParams();
  params.set('select', options.columns || '*');
  for (const [key, value] of Object.entries(options.filters || {})) {
    if (value === null) params.append(key, 'is.null');
    else if (typeof value === 'string' && value.startsWith('eq.')) params.append(key, value);
    else params.append(key, `eq.${String(value)}`);
  }
  if (options.order) {
    params.set('order', `${options.order}.${options.ascending === false ? 'desc' : 'asc'}`);
  }
  if (typeof options.limit === 'number') params.set('limit', String(options.limit));
  if (typeof options.offset === 'number') params.set('offset', String(options.offset));
  return params.toString();
}

function mapStatus(status: number, body: string): DataError {
  if (status === 401) return new DataError('unauthorized', 'the identity token is missing or expired', status);
  if (status === 403) return new DataError('forbidden', 'this row is not yours, or the policy denied it', status);
  if (status === 404) return new DataError('not_found', 'not found', status);
  if (status === 409) return new DataError('conflict', 'the row already exists', status);
  if (status === 429) return new DataError('rate_limited', 'too many requests, slow down', status);
  if (status >= 500) return new DataError('server', 'the database returned an error', status);
  if (status >= 400) return new DataError('bad_request', body.slice(0, 200) || 'the request was rejected', status);
  return new DataError('unknown', `unexpected status ${status}`, status);
}

export class AgentHubDataClient {
  private readonly base: string;
  private readonly key: string;
  private readonly getAccessToken: () => Promise<string | null>;
  private readonly doFetch: typeof fetch;

  constructor(options: DataClientOptions) {
    if (!options.url) throw new DataError('not_configured', 'the project URL is missing');
    assertPublishableKey(options.publishableKey);
    this.base = options.url.replace(/\/$/, '');
    this.key = options.publishableKey;
    this.getAccessToken = options.getAccessToken;
    this.doFetch = options.fetchImpl ?? fetch;
  }

  private async headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
    const token = await this.getAccessToken();
    if (!token) throw new DataError('unauthorized', 'no identity token: sign in first');
    return {
      apikey: this.key,
      authorization: `Bearer ${token}`,
      accept: 'application/json',
      ...extra,
    };
  }

  private async send<T>(path: string, init: RequestInit): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await this.doFetch(`${this.base}/rest/v1/${path}`, { ...init, signal: controller.signal });
      if (!res.ok) throw mapStatus(res.status, await res.text());
      if (res.status === 204) return undefined as unknown as T;
      const text = await res.text();
      return (text ? JSON.parse(text) : undefined) as T;
    } catch (e) {
      if (e instanceof DataError) throw e;
      if (e instanceof Error && e.name === 'AbortError') {
        throw new DataError('network', 'the database did not answer in time');
      }
      throw new DataError('network', 'network error talking to the database');
    } finally {
      clearTimeout(timer);
    }
  }

  async select<T = Record<string, unknown>>(table: string, options: SelectOptions = {}): Promise<T[]> {
    assertTable(table);
    const headers = await this.headers();
    const rows = await this.send<T[]>(`${table}?${buildQuery(options)}`, { method: 'GET', headers });
    return Array.isArray(rows) ? rows : [];
  }

  async insert<T = Record<string, unknown>>(table: string, rows: Record<string, unknown> | Record<string, unknown>[]): Promise<T[]> {
    assertTable(table);
    const headers = await this.headers({
      'content-type': 'application/json',
      prefer: 'return=representation',
    });
    const payload = Array.isArray(rows) ? rows : [rows];
    return this.send<T[]>(table, { method: 'POST', headers, body: JSON.stringify(payload) });
  }

  async update<T = Record<string, unknown>>(
    table: string,
    patch: Record<string, unknown>,
    filters: Filter,
  ): Promise<T[]> {
    assertTable(table);
    if (Object.keys(filters).length === 0) {
      // A PATCH with no filter would hit every row the policy allows. Refuse it.
      throw new DataError('bad_request', 'an update needs a filter');
    }
    const headers = await this.headers({
      'content-type': 'application/json',
      prefer: 'return=representation',
    });
    return this.send<T[]>(`${table}?${buildQuery({ filters })}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify(patch),
    });
  }

  async remove(table: string, filters: Filter): Promise<void> {
    assertTable(table);
    if (Object.keys(filters).length === 0) {
      throw new DataError('bad_request', 'a delete needs a filter');
    }
    const headers = await this.headers({ prefer: 'return=minimal' });
    await this.send<void>(`${table}?${buildQuery({ filters })}`, { method: 'DELETE', headers });
  }
}
