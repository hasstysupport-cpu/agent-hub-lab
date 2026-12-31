/**
 * Secure token storage — Expo SecureStore only. The GitHub PAT never touches
 * AsyncStorage or plain files. The gateway session credential (short-lived
 * JWT) is stored the same way, scoped per session id.
 */
import * as SecureStore from 'expo-secure-store';

const KEY_PAT = 'agenthub.github.pat';
const KEY_USER = 'agenthub.github.user';
const KEY_ACCOUNT = 'agenthub.github.verified-account';
const KEY_IDENTITY = 'agenthub.identity';
const KEY_IDENTITY_STATE = 'agenthub.identity.state';
const KEY_GATEWAY = 'agenthub.gateway.url';
const KEY_LANG = 'agenthub.language';

export interface StoredUser {
  login: string;
  id: number;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

/**
 * Reads must never strand a screen. If the platform keychain is unavailable or
 * errors (a locked device, a web build with no SecureStore), treat it as "no
 * stored value" so every caller falls through to its signed-out state instead of
 * waiting on a promise that will never settle.
 */
async function readItem(key: string): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export interface AccountScope {
  id: number;
  login: string;
  epoch: number;
}
type AccountListener = (scope: AccountScope | null) => void;
let account: AccountScope | null | undefined;
let epoch = 0;
let hydration: Promise<AccountScope | null> | undefined;
let mutations: Promise<void> = Promise.resolve();
const listeners = new Set<AccountListener>();

function validUser(user: StoredUser | null): user is StoredUser {
  return !!user && Number.isSafeInteger(user.id) && user.id > 0 && /^[a-zA-Z0-9-]{1,100}$/.test(user.login);
}
function parseUser(raw: string | null): StoredUser | null {
  try { const user = raw ? JSON.parse(raw) as StoredUser : null; return validUser(user) ? user : null; }
  catch { return null; }
}
function publish(scope: AccountScope | null) {
  account = scope;
  for (const listener of listeners) { try { listener(scope); } catch { /* subscriber */ } }
}
export function subscribeAccountScope(listener: AccountListener): () => void {
  listeners.add(listener);
  if (account !== undefined) listener(account);
  return () => { listeners.delete(listener); };
}
export function isAccountCurrent(scope: AccountScope): boolean {
  return account?.id === scope.id && account.epoch === scope.epoch;
}
export function getAccountScope(): Promise<AccountScope | null> {
  if (account !== undefined) return Promise.resolve(account);
  if (!hydration) {
    const started = epoch;
    hydration = (async () => {
      const [pat, raw, marker] = await Promise.all([SecureStore.getItemAsync(KEY_PAT), SecureStore.getItemAsync(KEY_USER), SecureStore.getItemAsync(KEY_ACCOUNT)]).catch(() => [null, null, 'locked']);
      const user = parseUser(raw);
      // Older installations stored only this pair. Legacy sessions are still
      // quarantined until GitHub + gateway independently verify each token.
      if (started !== epoch) return account ?? null;
      const valid = !!pat && !!user && (marker === null || marker === String(user.id));
      publish(valid && user ? { id: user.id, login: user.login, epoch: started } : null);
      return account ?? null;
    })();
  }
  return hydration;
}
function mutate(work: (started: number) => Promise<void>): Promise<void> {
  const started = ++epoch;
  publish(null); // synchronous privacy lock, before the first keychain await
  const result = mutations.then(() => work(started));
  mutations = result.catch(() => {});
  return result;
}
/** Only called with the profile returned by GitHub's authenticated /user API. */
export function saveVerifiedAccount(token: string, user: StoredUser): Promise<void> {
  if (!token || !validUser(user)) return Promise.reject(new Error('Invalid account.'));
  return mutate(async started => {
    // Commit marker is written last: an interrupted switch stays locked.
    await SecureStore.setItemAsync(KEY_ACCOUNT, 'locked');
    await SecureStore.deleteItemAsync(KEY_IDENTITY);
    await SecureStore.deleteItemAsync(KEY_IDENTITY_STATE);
    await SecureStore.setItemAsync(KEY_PAT, token);
    await SecureStore.setItemAsync(KEY_USER, JSON.stringify(user));
    await SecureStore.setItemAsync(KEY_ACCOUNT, String(user.id));
    if (started === epoch) publish({ id: user.id, login: user.login, epoch: started });
  });
}
export async function getPat(): Promise<string | null> {
  const scope = await getAccountScope();
  if (!scope) return null;
  const value = await readItem(KEY_PAT);
  return isAccountCurrent(scope) ? value : null;
}
export async function hasToken(): Promise<boolean> {
  return (await getPat()) !== null;
}
export function clearPat(): Promise<void> {
  return mutate(async () => {
    await SecureStore.setItemAsync(KEY_ACCOUNT, 'locked');
    await SecureStore.deleteItemAsync(KEY_PAT);
    await SecureStore.deleteItemAsync(KEY_USER);
    await SecureStore.deleteItemAsync(KEY_IDENTITY);
    await SecureStore.deleteItemAsync(KEY_IDENTITY_STATE);
    // Preserve the account-scoped session credentials and files. Signing out
    // locks them locally; it does not terminate or delete remote work.
  });
}

export interface StoredIdentity {
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** The token's subject: the id every owned row hangs off. */
  userId: string;
}

export async function saveIdentity(token: string, expiresAt: number, userId: string, scope: AccountScope): Promise<void> {
  if (!isAccountCurrent(scope)) return;
  await SecureStore.setItemAsync(`${KEY_IDENTITY}.${scope.id}`, JSON.stringify({ token, expiresAt, userId }));
}

export async function getIdentity(): Promise<StoredIdentity | null> {
  const scope = await getAccountScope();
  if (!scope) return null;
  const raw = await readItem(`${KEY_IDENTITY}.${scope.id}`);
  if (!raw || !isAccountCurrent(scope)) return null;
  try {
    const parsed = JSON.parse(raw) as StoredIdentity;
    return parsed.token && parsed.userId ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * The last identity attempt, so a screen can say what is actually true instead of
 * showing a green badge it did not earn.
 */
export interface IdentityState {
  ok: boolean;
  detail: string;
  at: number;
}

export async function saveIdentityState(state: IdentityState, scope: AccountScope): Promise<void> {
  if (!isAccountCurrent(scope)) return;
  await SecureStore.setItemAsync(`${KEY_IDENTITY_STATE}.${scope.id}`, JSON.stringify(state));
}

export async function getIdentityState(): Promise<IdentityState | null> {
  const scope = await getAccountScope();
  if (!scope) return null;
  const raw = await readItem(`${KEY_IDENTITY_STATE}.${scope.id}`);
  if (!raw || !isAccountCurrent(scope)) return null;
  try {
    return JSON.parse(raw) as IdentityState;
  } catch {
    return null;
  }
}

export async function getUser(): Promise<StoredUser | null> {
  const scope = await getAccountScope();
  if (!scope) return null;
  const user = parseUser(await readItem(KEY_USER));
  return isAccountCurrent(scope) && user?.id === scope.id ? user : null;
}

const DEFAULT_GATEWAY = 'https://agent-hub-gateway.agent-hub-dev.workers.dev';

export async function getGatewayUrl(): Promise<string> {
  const stored = await readItem(KEY_GATEWAY);
  return stored || DEFAULT_GATEWAY;
}

export async function setGatewayUrl(url: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_GATEWAY, url.replace(/\/+$/, ''));
}

export async function getLanguage(): Promise<'en' | 'ar'> {
  const v = await readItem(KEY_LANG);
  return v === 'ar' ? 'ar' : 'en';
}

export async function setLanguage(lang: 'en' | 'ar'): Promise<void> {
  await SecureStore.setItemAsync(KEY_LANG, lang);
}

const validSid = (sid: string) => /^[a-f0-9]{16,64}$/.test(sid);
function sessionKey(scope: AccountScope, sid: string): string {
  if (!validSid(sid)) throw new Error('Invalid session identifier.');
  return `agenthub.session.v2.${scope.id}.${sid}`;
}
export async function saveSessionCredential(sid: string, token: string, scope: AccountScope): Promise<void> {
  if (!isAccountCurrent(scope)) throw new Error('Account changed. Sign in again.');
  await SecureStore.setItemAsync(sessionKey(scope, sid), token);
  if (!isAccountCurrent(scope)) throw new Error('Account changed. Sign in again.');
}
export async function getSessionCredential(sid: string): Promise<string | null> {
  const scope = await getAccountScope();
  if (!scope || !validSid(sid)) return null;
  const value = await readItem(sessionKey(scope, sid));
  return isAccountCurrent(scope) ? value : null;
}
export async function deleteSessionCredential(sid: string): Promise<void> {
  const scope = await getAccountScope();
  if (!scope || !isAccountCurrent(scope)) throw new Error('No account connected.');
  await SecureStore.deleteItemAsync(sessionKey(scope, sid));
}
/** Legacy credentials are quarantined. Only the migration verifier may read
 * them; normal connection/preview/status paths never fall back to these keys. */
export async function readLegacySessionCredentialForMigration(sid: string, scope: AccountScope): Promise<string | null> {
  if (!validSid(sid) || !isAccountCurrent(scope)) return null;
  const value = await readItem(`agenthub.session.${sid}`);
  return isAccountCurrent(scope) ? value : null;
}
export const LEGACY_DEFAULT_GATEWAY = DEFAULT_GATEWAY;

/** Claim supports idempotent upgrade without re-importing deleted local history.
 * The original record/credential remain untouched for ambiguous cases. */
export async function legacySessionClaim(sid: string): Promise<string | null> {
  if (!validSid(sid)) return 'locked';
  try { return await SecureStore.getItemAsync(`agenthub.session.migrated.${sid}`); }
  catch { return 'locked'; }
}
export async function markLegacySessionMigrated(sid: string, scope: AccountScope): Promise<void> {
  if (!validSid(sid) || !isAccountCurrent(scope)) return;
  await SecureStore.setItemAsync(`agenthub.session.migrated.${sid}`, String(scope.id));
}
