/**
 * Identity bridge client.
 *
 * The app already holds the user's GitHub PAT and uses it directly for repository
 * work. The database needs something else: a short-lived token the gateway signs
 * with Ed25519, which Supabase accepts because it trusts the gateway's JWKS. That
 * token is what PostgREST reads, and its `sub` is the stable id every row hangs off.
 *
 * This file is deliberately free of imports and of storage so it can be tested
 * with a fake fetch in plain node. Storage lives in secure-store, wiring in data.ts.
 */

export type IdentityErrorCode = 'rejected' | 'not_deployed' | 'network' | 'bad_response';

export class IdentityError extends Error {
  constructor(
    public code: IdentityErrorCode,
    message: string,
    public status = 0,
  ) {
    super(message);
    this.name = 'IdentityError';
  }
}

export interface IdentityToken {
  access_token: string;
  /** Epoch milliseconds. The gateway returns a lifetime in seconds. */
  expires_at: number;
  user_id: string;
}

const TIMEOUT_MS = 15000;
/** Refresh this long before the token actually expires. */
export const REFRESH_SKEW_MS = 60_000;

export function isFresh(expiresAt: number, now: number = Date.now()): boolean {
  return Number.isFinite(expiresAt) && expiresAt - REFRESH_SKEW_MS > now;
}

/**
 * POST /auth/github — one PAT in, one short-lived identity token out.
 *
 * Status handling is explicit because each one means something different to the
 * user: 401 is their token, 404/503 is a gateway without the bridge deployed, and
 * everything else is the network.
 */
export async function exchangePatForIdentity(
  pat: string,
  gatewayUrl: string,
  fetchImpl: typeof fetch = fetch,
  now: number = Date.now(),
): Promise<IdentityToken> {
  const base = gatewayUrl.replace(/\/+$/, '');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetchImpl(`${base}/auth/github`, {
      method: 'POST',
      headers: { authorization: `Bearer ${pat}`, accept: 'application/json' },
      signal: controller.signal,
    });
  } catch (e) {
    if (e instanceof Error && e.name === 'AbortError') {
      throw new IdentityError('network', 'the gateway did not answer in time');
    }
    throw new IdentityError('network', 'network error talking to the gateway');
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401) {
    throw new IdentityError('rejected', 'GitHub rejected the token', 401);
  }
  if (res.status === 404 || res.status === 503) {
    throw new IdentityError('not_deployed', 'this gateway has no identity bridge yet', res.status);
  }
  if (!res.ok) {
    throw new IdentityError('bad_response', `the gateway answered ${res.status}`, res.status);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new IdentityError('bad_response', 'the gateway did not answer with JSON');
  }

  const token = (body as { access_token?: unknown })?.access_token;
  const lifetime = (body as { expires_in?: unknown })?.expires_in;
  const userId = (body as { user_id?: unknown })?.user_id;
  if (typeof token !== 'string' || !token.includes('.')) {
    throw new IdentityError('bad_response', 'the gateway returned no identity token');
  }
  if (typeof lifetime !== 'number' || lifetime <= 0) {
    throw new IdentityError('bad_response', 'the gateway returned no token lifetime');
  }
  if (typeof userId !== 'string' || userId.length < 8) {
    throw new IdentityError('bad_response', 'the gateway returned no subject id');
  }

  return { access_token: token, expires_at: now + lifetime * 1000, user_id: userId };
}
