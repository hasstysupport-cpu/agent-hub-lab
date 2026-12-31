/** Upgrade quarantined v1 metadata only when both Github identity and signed
 * gateway status prove it belongs to the current login. Never infer ownership
 * from the repository name, and never send old bearer tokens to a custom URL. */
import type { SessionRecord } from './session-store';
import { getUser as verifyGithubUser } from './github';
import {
  type AccountScope, getPat, getGatewayUrl, isAccountCurrent, LEGACY_DEFAULT_GATEWAY,
  readLegacySessionCredentialForMigration, saveSessionCredential, legacySessionClaim,
} from './secure-store';

const BASE64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function legacyClaimsMatch(token: string, scope: AccountScope, sid: string, now=Date.now()): boolean {
  try {
    const parts = token.split('.');
    if (parts.length !== 3 || !/^[a-f0-9]{16,64}$/.test(sid)) return false;
    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    if (payload.length > 4096 || !/^[A-Za-z0-9+/]+$/.test(payload)) return false;
    let bin='', bits=0, acc=0;
    for (const char of payload) {
      acc=(acc<<6)|BASE64.indexOf(char); bits+=6;
      if(bits>=8){bits-=8;bin+=String.fromCharCode((acc>>bits)&255);}
    }
    const p=JSON.parse(bin);
    // This is NOT signature verification. The same bearer must separately
    // pass the gateway's authenticated GET status before any migration.
    return p.role==='client' && p.sid===sid && typeof p.sub==='string'
      && p.sub.toLowerCase()===scope.login.toLowerCase()
      && Number.isFinite(p.exp) && p.exp*1000>now;
  } catch { return false; }
}
export function legacyStatusMatches(status: Record<string,unknown>, scope: AccountScope, record: SessionRecord): boolean {
  return typeof status.repo==='string' && status.repo.toLowerCase()===record.repo.toLowerCase()
    && status.ref===record.ref
    && (status.owner===undefined || typeof status.owner==='string' && status.owner.toLowerCase()===scope.login.toLowerCase())
    && (!status.client_login || typeof status.client_login==='string' && status.client_login.toLowerCase()===scope.login.toLowerCase());
}
export async function migrateVerifiedLegacySessions(scope:AccountScope, old:SessionRecord[], existing:SessionRecord[]):Promise<SessionRecord[]>{
  if (!isAccountCurrent(scope) || !old.length) return [];
  try {
    const [pat,gateway]=await Promise.all([getPat(),getGatewayUrl()]);
    if (!pat || gateway!==LEGACY_DEFAULT_GATEWAY || !isAccountCurrent(scope)) return [];
    const user=await verifyGithubUser(pat);
    if (user.id!==scope.id || user.login.toLowerCase()!==scope.login.toLowerCase() || !isAccountCurrent(scope)) return [];
  } catch { return []; }
  const already=new Set(existing.map(row=>row.sid));
  // Old stores capped their list at 50. Bound the upgrade and concurrency.
  const candidates=old.filter(row=>!already.has(row.sid)).slice(0,50);
  const migrated:SessionRecord[]=[];
  async function one(record:SessionRecord){
    if (!isAccountCurrent(scope) || !record || typeof record.repo!=='string' || typeof record.ref!=='string') return;
    try {
      if (await legacySessionClaim(record.sid)!==null) return;
      const token=await readLegacySessionCredentialForMigration(record.sid,scope);
      if (!token || !legacyClaimsMatch(token,scope,record.sid) || !isAccountCurrent(scope)) return;
      const abort=new AbortController(); const timer=setTimeout(()=>abort.abort(),5000);
      let status:Record<string,unknown>;
      try {
        const response=await fetch(`${LEGACY_DEFAULT_GATEWAY}/api/sessions/${record.sid}`,{headers:{Authorization:`Bearer ${token}`},signal:abort.signal,redirect:'error'});
        if (!response.ok) return;
        status=await response.json() as Record<string,unknown>;
      } finally { clearTimeout(timer); }
      if (!legacyStatusMatches(status,scope,record) || !isAccountCurrent(scope)) return;
      await saveSessionCredential(record.sid,token,scope);
      if(isAccountCurrent(scope)) migrated.push(record);
    } catch { /* preserve unverifiable record, do not disclose credentials */ }
  }
  for(let i=0;i<candidates.length && isAccountCurrent(scope);i+=4){
    await Promise.all(candidates.slice(i,i+4).map(one));
  }
  return isAccountCurrent(scope)?migrated:[];
}
