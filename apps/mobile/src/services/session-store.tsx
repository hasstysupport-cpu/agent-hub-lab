/**
 * Session store — the app's source of truth for remote sessions.
 * Records persist (expo-file-system JSON) so Sessions/History show real data
 * across app restarts. Gateway credentials stay in SecureStore; the record
 * here holds only non-secret metadata.
 */
import React, { createContext, useContext, useEffect, useState } from 'react';
import { File, Paths } from 'expo-file-system';
import { v4 as uuid } from './uuid';
import type { MobileAgentId } from '../catalog/mobile-launch';
import type { DisplayMode } from './display-modes';
import { sessionRecordMetadata } from './session-record-metadata';

export interface SessionRecord {
  sid: string;
  repo: string;
  ref: string;
  /** Selected native CLI mode; older records predate agent selection. */
  agentId?: MobileAgentId;
  createdAt: number;
  endedAt?: number;
  phase: 'pending' | 'runner_connected' | 'authenticating' | 'active' | 'closed' | 'expired';
  runId?: number;
  /** Ephemeral only: task text may contain sensitive material. */
  initialTask?: string;
  /** The view the user chose for this session; the database row carries the same value. */
  displayMode?: DisplayMode;
  /** An agent's own web UI, when a runner publishes one. Ephemeral only. */
  webUiUrl?: string;
}

interface SessionStoreValue {
  sessions: SessionRecord[];
  upsertSession(record: SessionRecord): Promise<void>;
  getSession(sid: string): SessionRecord | undefined;
  updateSession(sid: string, patch: Partial<SessionRecord>): Promise<void>;
}

const SessionStoreContext = createContext<SessionStoreValue>({
  sessions: [],
  upsertSession: async () => {},
  getSession: () => undefined,
  updateSession: async () => {},
});

const FILE = new File(Paths.document, 'agent-hub-sessions.json');

async function readAll(): Promise<SessionRecord[]> {
  try {
    if (!FILE.exists) return [];
    const raw = await FILE.text();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    // Older versions wrote initialTask into plain JSON. Scrub it during read;
    // old tasks should never be re-injected after a restart.
    const sessions = (parsed as SessionRecord[]).filter(row => !!row && typeof row === 'object').map(sessionRecordMetadata);
    // Rewrite old/plain records with the explicit metadata-only projection.
    if (JSON.stringify(sessions) !== JSON.stringify(parsed)) await writeAll(sessions);
    return sessions;
  } catch {
    return [];
  }
}

async function writeAll(sessions: SessionRecord[]): Promise<void> {
  try {
    FILE.write(JSON.stringify(sessions.map(sessionRecordMetadata)));
  } catch {
    /* persistence best-effort */
  }
}

export function SessionStoreProvider({ children }: { children: React.ReactNode }) {
  const [sessions, setSessions] = useState<SessionRecord[]>([]);

  useEffect(() => {
    readAll().then(setSessions);
  }, []);

  const upsertSession = async (record: SessionRecord) => {
    setSessions((prev) => {
      const next = [record, ...prev.filter((s) => s.sid !== record.sid)].slice(0, 50);
      writeAll(next);
      return next;
    });
  };

  const updateSession = async (sid: string, patch: Partial<SessionRecord>) => {
    setSessions((prev) => {
      const next = prev.map((s) => (s.sid === sid ? { ...s, ...patch } : s));
      writeAll(next);
      return next;
    });
  };

  const getSession = (sid: string) => sessions.find((s) => s.sid === sid);

  return (
    <SessionStoreContext.Provider
      value={{ sessions, upsertSession, getSession, updateSession }}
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
