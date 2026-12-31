/**
 * Session store — the app's source of truth for remote sessions.
 * Records persist (expo-file-system JSON) so Sessions/History show real data
 * across app restarts. Gateway credentials stay in SecureStore; the record
 * here holds only non-secret metadata.
 */
import React, { createContext, useContext, useCallback, useEffect, useRef, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { v4 as uuid } from './uuid';
import type { MobileAgentId } from '../catalog/mobile-launch';
import type { DisplayMode } from './display-modes';
import type { DispatchState } from './launch-session-core';
import { normalizeSessionDisplayName } from './session-display-name';
import { sessionRecordMetadata } from './session-record-metadata';
import { isConfirmedEnded } from './session-lifecycle';
import { removeEndedCredential } from './session-manager';
import { type AccountScope, getAccountScope, isAccountCurrent, subscribeAccountScope, markLegacySessionMigrated } from './secure-store';
import { migrateVerifiedLegacySessions } from './session-legacy-migration';

export interface SessionRecord {
  sid: string;
  repo: string;
  ref: string;
  /** User-chosen local display label; never sent to remote dispatch. */
  displayName?: string;
  /** Selected native CLI mode; older records predate agent selection. */
  agentId?: MobileAgentId;
  createdAt: number;
  endedAt?: number;
  phase: 'pending' | 'runner_connected' | 'authenticating' | 'active' | 'closed' | 'expired';
  runId?: number;
  runIdSource?: 'gateway';
  dispatchState?: DispatchState;
  /** Ephemeral only: task text may contain sensitive material. */
  initialTask?: string;
  /** The view the user chose for this session; the database row carries the same value. */
  displayMode?: DisplayMode;
  /** An agent's own web UI, when a runner publishes one. Ephemeral only. */
  webUiUrl?: string;
}

interface SessionStoreValue {
  sessions: SessionRecord[];
  hydrated: boolean;
  deleteEndedSession(sid: string): Promise<void>;
  renameSession(sid:string,label:string):Promise<void>;
  upsertSession(record: SessionRecord): Promise<void>;
  persistLaunchRecord(record:SessionRecord):Promise<void>;
  getSession(sid: string): SessionRecord | undefined;
  updateSession(sid: string, patch: Partial<SessionRecord>): Promise<void>;
}

const SessionStoreContext = createContext<SessionStoreValue>({
  sessions: [],
  hydrated: false,
  deleteEndedSession: async () => { throw new Error('Session store unavailable.'); },
  renameSession: async () => { throw new Error('Session store unavailable.'); },
  upsertSession: async () => {},
  persistLaunchRecord:async()=>{throw new Error('Session store unavailable.');},
  getSession: () => undefined,
  updateSession: async () => {},
});

const LEGACY_FILE = new File(Paths.document, 'agent-hub-sessions.json');

async function readAll(FILE: File, scrub = true): Promise<SessionRecord[]> {
  try {
    if (!FILE.exists) return [];
    const raw = await FILE.text();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error('Invalid session history.');
    // Older versions wrote initialTask into plain JSON. Scrub it during read;
    // old tasks should never be re-injected after a restart.
    const sessions = (parsed as SessionRecord[]).filter(row => !!row && typeof row === 'object').map(sessionRecordMetadata);
    // Rewrite old/plain records with the explicit metadata-only projection.
    // No asynchronous rewrite on read: a sign-out can race hydration.
    // Every scoped write already uses this same metadata projection.
    return sessions;
  } catch (error) {
    if(scrub) throw error;
    return [];
  }
}

async function writeAll(FILE: File, sessions: SessionRecord[]): Promise<void> {
  try {
    FILE.write(JSON.stringify(sessions.map(sessionRecordMetadata)));
  } catch {
    /* persistence best-effort */
  }
}

export function SessionStoreProvider({ children }: { children: React.ReactNode }) {
  const [scope,setScope]=useState<AccountScope|null|undefined>(undefined);
  useEffect(()=>{
    const unsubscribe=subscribeAccountScope(setScope);
    void getAccountScope();
    return unsubscribe;
  },[]);
  if(!scope) return <SessionStoreContext.Provider key="locked" value={{sessions:[],hydrated:scope===null,upsertSession:async()=>{throw new Error('No account connected.');},persistLaunchRecord:async()=>{throw new Error('No account connected.');},updateSession:async()=>{},getSession:()=>undefined,deleteEndedSession:async()=>{throw new Error('No account connected.');},renameSession:async()=>{throw new Error('No account connected.');}}}>{children}</SessionStoreContext.Provider>;
  return <ScopedSessionStoreProvider key={scope.epoch} scope={scope}>{children}</ScopedSessionStoreProvider>;
}
function ScopedSessionStoreProvider({ scope, children }: { scope: AccountScope; children: React.ReactNode }) {
  const FILE = useRef(new File(Paths.document, `agent-hub-sessions-v2-${scope.id}.json`)).current;
  const [sessions, setSessions] = useState<SessionRecord[]>([]);
  const [hydrated,setHydrated] = useState(false);
  const current = useRef<SessionRecord[]>([]);
  const loaded = useRef<Promise<void> | null>(null);
  const loadFailure=useRef<unknown>(null);
  const deletions = useRef(new Set<string>());
  const hydrate = useCallback(() => {
    if (!loaded.current) loaded.current=(async()=>{
      const rows=await readAll(FILE);
      if(!isAccountCurrent(scope)) return;
      current.current=rows;setSessions(rows);setHydrated(true);
      // Load verified legacy records without exposing or modifying originals.
      void (async()=>{
      const legacy=await readAll(LEGACY_FILE,false);
      const migrated=await migrateVerifiedLegacySessions(scope,legacy,rows);
      if(!isAccountCurrent(scope)||!migrated.length) return;
      const next=[...current.current,...migrated.filter(row=>!current.current.some(r=>r.sid===row.sid))];
      try {
        FILE.write(JSON.stringify(next.map(sessionRecordMetadata)));
        current.current=next;setSessions(next);
        for(const row of migrated) await markLegacySessionMigrated(row.sid,scope);
      } catch { /* update retry: legacy remains quarantined */ }
      })();
    })().catch(error=>{loadFailure.current=error;if(isAccountCurrent(scope))setHydrated(true);});
    return loaded.current;
  }, [FILE,scope]);
  useEffect(() => { void hydrate(); }, [hydrate]);

  const publish = useCallback((next: SessionRecord[]) => {
    if(!isAccountCurrent(scope)) return;
    current.current=next; setSessions(next); void writeAll(FILE,next);
  }, [FILE,scope]);
  const upsertSession = useCallback(async (record: SessionRecord) => {
    await hydrate();
    if(!isAccountCurrent(scope)||loadFailure.current) return;
    if (deletions.current.has(record.sid)) return;
    const existing=current.current.find(s=>s.sid===record.sid);
    if (existing && isConfirmedEnded(existing) && !isConfirmedEnded(record)) return;
    // Never silently drop open records. The 50-entry cap applies only to ended history.
    const all=[record,...current.current.filter(s=>s.sid!==record.sid)];
    let ended=0;
    publish(all.filter(s=>!isConfirmedEnded(s)||++ended<=50));
  }, [hydrate,publish,scope]);

  const persistLaunchRecord=useCallback(async(record:SessionRecord)=>{
    await hydrate();
    if(!isAccountCurrent(scope))throw new Error('Account changed.');
    if(loadFailure.current)throw new Error('Session history cannot be safely read.');
    if(deletions.current.has(record.sid))throw new Error('Session no longer exists.');
    const existing=current.current.find(s=>s.sid===record.sid);
    if(existing&&(existing.repo!==record.repo||existing.ref!==record.ref||isConfirmedEnded(existing)))throw new Error('Session target changed.');
    const row=existing?{...existing,dispatchState:existing.dispatchState==='dispatched'&&existing.runIdSource==='gateway'?'dispatched':record.dispatchState}:record;
    const all=[row,...current.current.filter(s=>s.sid!==record.sid)];
    let ended=0;
    const next=all.filter(s=>!isConfirmedEnded(s)||++ended<=50);
    FILE.write(JSON.stringify(next.map(sessionRecordMetadata)));
    current.current=next;setSessions(next);
  },[hydrate,scope,FILE]);

  const updateSession = useCallback(async (sid: string, patch: Partial<SessionRecord>) => {
    await hydrate();
    if(!isAccountCurrent(scope)) return;
    if (deletions.current.has(sid)) return;
    publish(current.current.map(s => {
      if(s.sid!==sid) return s;
      if(isConfirmedEnded(s) && patch.phase && patch.phase!=='closed' && patch.phase!=='expired') {
        const {phase,endedAt,...rest}=patch; return {...s,...rest};
      }
      return {...s,...patch};
    }));
  }, [hydrate,publish,scope]);

  const deleteEndedSession = useCallback(async (sid: string) => {
    await hydrate();
    if(!isAccountCurrent(scope)||loadFailure.current) throw new Error('Account changed or history unavailable.');
    const record=current.current.find(s=>s.sid===sid);
    if(!record||!isConfirmedEnded(record)) throw new Error('Session end has not been confirmed.');
    if(deletions.current.has(sid)) return;
    deletions.current.add(sid);
    try {
      await removeEndedCredential(record);
      if(!isAccountCurrent(scope)) throw new Error('Account changed.');
      const next=current.current.filter(s=>s.sid!==sid);
      // Unlike background persistence, explicit removal must report write errors.
      FILE.write(JSON.stringify(next.map(sessionRecordMetadata)));
      current.current=next; setSessions(next);
    } catch(e) { deletions.current.delete(sid); throw e; }
  },[hydrate,scope,FILE]);
  const renameSession = useCallback(async (sid:string,label:string) => {
    const name=normalizeSessionDisplayName(label);
    if(name===null)throw new Error('Invalid session name.');
    await hydrate();
    if(!isAccountCurrent(scope)||loadFailure.current||deletions.current.has(sid)||!current.current.some(s=>s.sid===sid))throw new Error('Session unavailable.');
    const next=current.current.map(s=>s.sid===sid?{...s,displayName:name||undefined}:s);
    FILE.write(JSON.stringify(next.map(sessionRecordMetadata)));
    current.current=next;setSessions(next);
  },[hydrate,scope,FILE]);
  const getSession = (sid: string) => isAccountCurrent(scope)?sessions.find(s=>s.sid===sid):undefined;

  return (
    <SessionStoreContext.Provider
      value={{ sessions:isAccountCurrent(scope)?sessions:[], hydrated, upsertSession, persistLaunchRecord, getSession, updateSession, deleteEndedSession, renameSession }}
    >
      {children}
    </SessionStoreContext.Provider>
  );
}

export function useSessionStore(): SessionStoreValue {
  return useContext(SessionStoreContext);
}

/** Session ids are generated locally, then registered at the gateway. */
export function newSessionId(): string {
  return uuid().replace(/-/g, '');
}
