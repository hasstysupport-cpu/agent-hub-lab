/**
 * Secure token storage — Expo SecureStore only. The GitHub PAT never touches
 * AsyncStorage or plain files. The gateway session credential (short-lived
 * JWT) is stored the same way, scoped per session id.
 */
import * as SecureStore from 'expo-secure-store';

const KEY_PAT = 'agenthub.github.pat';
const KEY_USER = 'agenthub.github.user';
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

export async function savePat(token: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_PAT, token);
}

export async function getPat(): Promise<string | null> {
  return readItem(KEY_PAT);
}

export async function hasToken(): Promise<boolean> {
  return (await getPat()) !== null;
}

export async function clearPat(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY_PAT);
  await SecureStore.deleteItemAsync(KEY_USER);
  await SecureStore.deleteItemAsync(KEY_IDENTITY);
  await SecureStore.deleteItemAsync(KEY_IDENTITY_STATE);
}

export interface StoredIdentity {
  token: string;
  /** Epoch milliseconds. */
  expiresAt: number;
  /** The token's subject: the id every owned row hangs off. */
  userId: string;
}

export async function saveIdentity(token: string, expiresAt: number, userId: string): Promise<void> {
  await SecureStore.setItemAsync(KEY_IDENTITY, JSON.stringify({ token, expiresAt, userId }));
}

export async function getIdentity(): Promise<StoredIdentity | null> {
  const raw = await readItem(KEY_IDENTITY);
  if (!raw) return null;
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

export async function saveIdentityState(state: IdentityState): Promise<void> {
  await SecureStore.setItemAsync(KEY_IDENTITY_STATE, JSON.stringify(state));
}

export async function getIdentityState(): Promise<IdentityState | null> {
  const raw = await readItem(KEY_IDENTITY_STATE);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as IdentityState;
  } catch {
    return null;
  }
}

export async function saveUser(user: StoredUser): Promise<void> {
  await SecureStore.setItemAsync(KEY_USER, JSON.stringify(user));
}

export async function getUser(): Promise<StoredUser | null> {
  const raw = await readItem(KEY_USER);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as StoredUser;
  } catch {
    return null;
  }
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

export async function saveSessionCredential(sid: string, token: string): Promise<void> {
  await SecureStore.setItemAsync(`agenthub.session.${sid}`, token);
}

export async function getSessionCredential(sid: string): Promise<string | null> {
  return readItem(`agenthub.session.${sid}`);
}

export async function deleteSessionCredential(sid: string): Promise<void> {
  await SecureStore.deleteItemAsync(`agenthub.session.${sid}`);
}
