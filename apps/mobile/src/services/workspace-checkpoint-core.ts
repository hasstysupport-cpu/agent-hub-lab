/**
 * Private session checkpoint model. The only persisted inputs are identifiers,
 * verified GitHub branch/commit metadata, and an explicitly reviewed note.
 * This module has no terminal, provider, GitHub write or token-storage API.
 */
export interface WorkspaceIdentity {
  sessionId: string;
  repo: string;
  ref: string;
}
export interface WorkspaceCheckpoint {
  version: 1;
  ownerId: number;
  sessionId: string;
  repo: string;
  /** The ref the current runner started from, not a mutable default. */
  originalRef: string;
  /** The branch verified via GitHub and used for the next dispatch. */
  ref: string;
  commitSha: string;
  kind: 'verified-existing-ref' | 'approved-push';
  note: string;
  savedAt: number;
}
export interface PrivateCheckpointPorts {
  /** Comes from the currently authenticated GitHub account. */
  owner(): Promise<number | null>;
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
  /** Read-only, account-scoped GitHub API. Never pushes or creates anything. */
  head(repo: string, ref: string): Promise<string>;
  now(): number;
}
export type ApprovedPushResult = {
  ok: boolean;
  branch?: string;
  commit_sha?: string;
};

const SHA = /^[0-9a-f]{40}$/i;
const SID = /^[a-f0-9-]{16,64}$/i;
const REPO = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/[A-Za-z0-9._-]{1,100}$/;
export const MAX_CHECKPOINT_NOTE_BYTES = 1200;

function bytes(s: string): number {
  // Avoid relying on a particular React Native TextEncoder polyfill.
  let n = 0;
  for (const c of s) {
    const p = c.codePointAt(0)!;
    n += p <= 0x7f ? 1 : p <= 0x7ff ? 2 : p <= 0xffff ? 3 : 4;
  }
  return n;
}

export function isValidBranch(ref: string): boolean {
  return typeof ref === 'string' && ref.length > 0 && ref.length <= 200 &&
    ref !== '@' && !ref.startsWith('-') && !ref.startsWith('/') &&
    !ref.endsWith('/') && !ref.endsWith('.') && !ref.includes('..') &&
    !ref.includes('@{') && !/[\x00-\x20\x7f~^:?*\[\\]/.test(ref) &&
    ref.split('/').every(part => !!part && !part.startsWith('.') && !part.endsWith('.lock'));
}
export function validateIdentity(record: WorkspaceIdentity): WorkspaceIdentity {
  if (!record || !SID.test(record.sessionId) || !REPO.test(record.repo) ||
      ['.', '..'].includes(record.repo.split('/')[1]) || !isValidBranch(record.ref)) {
    throw new Error('Invalid workspace, branch or session identifier.');
  }
  return { sessionId: record.sessionId, repo: record.repo, ref: record.ref };
}
function validateSha(sha: string): string {
  if (typeof sha !== 'string' || !SHA.test(sha)) throw new Error('Unverified Git commit.');
  return sha.toLowerCase();
}
function ownerKey(owner: number, sid: string): string {
  if (!Number.isSafeInteger(owner) || owner <= 0 || !SID.test(sid)) {
    throw new Error('Sign in to the correct GitHub account first.');
  }
  return `agenthub.checkpoint.${owner}.${sid}`;
}
export function dedicatedSessionBranch(sid: string): string {
  if (!SID.test(sid)) throw new Error('Invalid session identifier.');
  return `agent-hub/session-${sid.slice(0, 8)}`;
}

/** Conservative rejective checks, not a promise to detect every secret. A note
 * is user-authored/reviewed, never a converted terminal transcript or model output. */
export function reviewedNote(value: string): string {
  if (typeof value !== 'string') throw new Error('Enter a reviewed text note.');
  const note = value.replace(/\r\n?/g, '\n').trim();
  if (bytes(note) > MAX_CHECKPOINT_NOTE_BYTES) throw new Error('Checkpoint note is too long.');
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(note) ||
      /(?:-----BEGIN [A-Z ]*PRIVATE KEY-----|\bgh[pousr]_[A-Za-z0-9_]{8,}|\bgithub_pat_[A-Za-z0-9_]{8,}|\bsk-[A-Za-z0-9_-]{8,}|\bAKIA[A-Z0-9]{16}\b|\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|\b(?:authorization|api[_ -]?key|password|secret|access[_ -]?token|token)\s*[:=]\s*\S+)/i.test(note)) {
    throw new Error('Remove secrets, access codes and terminal output from the note.');
  }
  return note;
}
function sameWorkspace(c: WorkspaceCheckpoint, r: WorkspaceIdentity, owner: number): boolean {
  return c.ownerId === owner && c.sessionId === r.sessionId &&
    c.repo.toLowerCase() === r.repo.toLowerCase() && c.originalRef === r.ref &&
    (c.ref === r.ref || c.ref === dedicatedSessionBranch(r.sessionId));
}
function decodeCheckpoint(raw: string | null): WorkspaceCheckpoint | null {
  if (!raw) return null;
  try {
    const c = JSON.parse(raw) as WorkspaceCheckpoint;
    if (c.version !== 1 || !Number.isSafeInteger(c.ownerId) || c.ownerId <= 0 ||
      !Number.isFinite(c.savedAt) || !isValidBranch(c.ref) ||
      !['verified-existing-ref', 'approved-push'].includes(c.kind)) return null;
    validateIdentity({ sessionId: c.sessionId, repo: c.repo, ref: c.originalRef });
    return {
      version: 1, ownerId: c.ownerId, sessionId: c.sessionId, repo: c.repo,
      originalRef: c.originalRef, ref: c.ref, commitSha: validateSha(c.commitSha),
      kind: c.kind, note: reviewedNote(c.note), savedAt: c.savedAt,
    };
  } catch { return null; }
}

/** All operations scoped to one authenticated account and exact session repo.
 * Failed or mismatched remote heads never become successful checkpoints. */
export class PrivateWorkspaceCheckpoints {
  constructor(private ports: PrivateCheckpointPorts) {}

  private async readFor(record: WorkspaceIdentity) {
    const r = validateIdentity(record);
    const owner = await this.ports.owner();
    if (owner === null) throw new Error('Sign in to GitHub first.');
    const key = ownerKey(owner, r.sessionId);
    const candidate = decodeCheckpoint(await this.ports.read(key));
    if (candidate && !sameWorkspace(candidate, r, owner)) {
      throw new Error('Checkpoint belongs to a different workspace or account.');
    }
    return { r, owner, key, candidate };
  }
  private async persist(c: WorkspaceCheckpoint, key: string) {
    // The app must not persist unknown properties (e.g. credentials on raw input).
    const clean = decodeCheckpoint(JSON.stringify(c));
    if (!clean) throw new Error('Invalid checkpoint.');
    // Fail closed on logout/account switch during asynchronous verification.
    if (await this.ports.owner() !== clean.ownerId) throw new Error('GitHub account changed.');
    const json = JSON.stringify(clean);
    if (bytes(json) > 2000) throw new Error('Checkpoint storage size exceeded.');
    await this.ports.write(key, json);
    return clean;
  }
  async latest(record: WorkspaceIdentity): Promise<WorkspaceCheckpoint | null> {
    return (await this.readFor(record)).candidate;
  }
  /** Called from an explicit Save reviewed note action, not terminal close.
   * Does not save dirty/uncommitted files. */
  async saveReviewedNote(record: WorkspaceIdentity, value: string): Promise<WorkspaceCheckpoint> {
    const note = reviewedNote(value);
    const { r, owner, key, candidate } = await this.readFor(record);
    const ref = candidate?.ref ?? r.ref;
    const sha = validateSha(await this.ports.head(r.repo, ref));
    if (candidate && candidate.commitSha !== sha) {
      throw new Error('This branch moved since the checkpoint. Reconcile its changes before resuming.');
    }
    return this.persist({
      version: 1, ownerId: owner, sessionId: r.sessionId, repo: r.repo, originalRef: r.ref,
      ref, commitSha: sha, kind: candidate?.kind ?? 'verified-existing-ref',
      note, savedAt: this.ports.now(),
    }, key);
  }
  /** Caller must have explicitly requested a push after reviewing its target.
   * The push acknowledgement alone is not proof: require SHA and verify it
   * independently with GitHub. No repo writes happen here. */
  async recordApprovedPush(record: WorkspaceIdentity, result: ApprovedPushResult): Promise<WorkspaceCheckpoint> {
    const { r, owner, key, candidate } = await this.readFor(record);
    const branch = dedicatedSessionBranch(r.sessionId);
    if (!result?.ok || result.branch !== branch) throw new Error('Wrong or unconfirmed checkpoint branch.');
    const expected = validateSha(result.commit_sha ?? '');
    const sha = validateSha(await this.ports.head(r.repo, branch));
    if (sha !== expected) throw new Error('GitHub did not confirm the pushed commit.');
    return this.persist({
      version: 1, ownerId: owner, sessionId: r.sessionId, repo: r.repo, originalRef: r.ref,
      ref: branch, commitSha: sha, kind: 'approved-push', note: candidate?.note ?? '',
      savedAt: this.ports.now(),
    }, key);
  }
  /** Fresh read-only confirmation before opening the next dispatch screen and
   * again at launch. Branch movement is a refusal, not a fallback to main. */
  async verifyResume(record: WorkspaceIdentity): Promise<WorkspaceCheckpoint | null> {
    const { r, owner, candidate } = await this.readFor(record);
    if (!candidate) return null;
    const sha = validateSha(await this.ports.head(r.repo, candidate.ref));
    if (sha !== candidate.commitSha) throw new Error('Saved branch HEAD changed. Review the branch before resuming.');
    if (await this.ports.owner() !== owner) throw new Error('GitHub account changed.');
    return candidate;
  }
}

export function buildReviewedResumePrompt(c: WorkspaceCheckpoint): string {
  const note = reviewedNote(c.note);
  const prefix = 'Continue work in this verified repository and branch. The runner is new: inspect the available Git files before making changes. Do not assume any prior in-memory process state survived.';
  return `${prefix}\nRepository: ${c.repo}\nBranch: ${c.ref}\nVerified commit: ${c.commitSha}${note ? `\nUser-reviewed context:\n${note}` : ''}`;
}
