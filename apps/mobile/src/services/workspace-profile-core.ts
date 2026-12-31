/** Pure workspace setup policy; all network and storage effects are injected. */
export const DEFAULT_WORKSPACE_NAME = 'AgentLab';
export const DEFAULT_ENVIRONMENT = 'linux-runner';
export const ACTIVE_HOST = 'ubuntu-latest';
export const DEVELOPMENT_TARGETS = ['linux','android','ios','macos','windows','windows11','web','cross-platform'] as const;
export type DevelopmentTarget = typeof DEVELOPMENT_TARGETS[number];
export function validDevelopmentTarget(value:unknown): value is DevelopmentTarget {
  return (DEVELOPMENT_TARGETS as readonly unknown[]).includes(value);
}
export function targetBuildHost(target:DevelopmentTarget):string {
  return target==='ios'||target==='macos'?'macos-15':target==='windows'?'windows-2025':target==='windows11'?'windows-11-arm':'ubuntu-latest';
}
export const WORKSPACE_MARKER = '.agenthub/workspace.json';
export type WorkspaceStep = 'checking' | 'creating_repo' | 'seeding' | 'verifying' | 'ready';
export interface Account { id: number; login: string }
export interface WorkspaceRepo {
  id: number; name: string; full_name: string; owner: { login: string };
  private: boolean; default_branch: string;
}
export interface WorkspaceProfile {
  version: 1; accountId: number; repoId: number; repoFullName: string; name: string;
  branch: string; isPrivate: boolean; environmentId: 'linux-runner'; developmentTarget?: DevelopmentTarget; hostId?: typeof ACTIVE_HOST; status: 'preparing' | 'ready';
}
export interface ProfileStore {
  get(accountId: number): Promise<WorkspaceProfile | null>;
  save(profile: WorkspaceProfile): Promise<void>;
}
export interface WorkspaceApi {
  getAccount(token: string): Promise<Account>;
  findRepo(token: string, fullName: string): Promise<WorkspaceRepo | null>;
  createRepo(token: string, input: { name: string; isPrivate: boolean }): Promise<WorkspaceRepo>;
  readMarker(token: string, repo: WorkspaceRepo): Promise<string | null>;
  seed(token: string, repo: WorkspaceRepo, profile: WorkspaceProfile): Promise<void>;
  verify(token: string, repo: WorkspaceRepo, profile: WorkspaceProfile): Promise<boolean>;
}
export interface SetupInput {
  name: string; isPrivate: boolean; developmentTarget?: DevelopmentTarget; hostId?: string; publicConsent?: boolean; reuseExisting?: boolean;
  onStep?: (step: WorkspaceStep) => void;
}
export class WorkspaceSetupError extends Error {
  constructor(public code: 'invalid_name' | 'public_consent' | 'collision' | 'profile_conflict' | 'repo_changed' | 'unverified' | 'unsafe_existing' | 'invalid_target' | 'unsupported_host') {
    super(code);
  }
}
export function workspaceName(raw: string): string {
  const result = raw.trim() || DEFAULT_WORKSPACE_NAME;
  if (!/^[A-Za-z0-9._-]{1,100}$/.test(result) || result === '.' || result === '..') {
    throw new WorkspaceSetupError('invalid_name');
  }
  return result;
}
export function parseProfile(raw: string | null, accountId: number): WorkspaceProfile | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as WorkspaceProfile;
    if (p.version !== 1 || p.accountId !== accountId || !Number.isSafeInteger(p.repoId) || p.repoId < 1 ||
        !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(p.repoFullName) ||
        p.repoFullName.split('/')[1].toLowerCase() !== workspaceName(p.name).toLowerCase() ||
        typeof p.branch !== 'string' || !p.branch || typeof p.isPrivate !== 'boolean' ||
        p.environmentId !== DEFAULT_ENVIRONMENT || (p.developmentTarget!==undefined&&!validDevelopmentTarget(p.developmentTarget)) || ((p.developmentTarget===undefined)!==(p.hostId===undefined)) || (p.hostId!==undefined&&p.hostId!==ACTIVE_HOST) || !['preparing', 'ready'].includes(p.status)) return null;
    // Select only expected fields: a malformed record cannot retain credentials.
    return {version:1, accountId, repoId:p.repoId, repoFullName:p.repoFullName, name:p.name,
      branch:p.branch, isPrivate:p.isPrivate, environmentId:DEFAULT_ENVIRONMENT, ...(p.developmentTarget?{developmentTarget:p.developmentTarget}:{}), ...(p.hostId?{hostId:p.hostId}:{}), status:p.status};
  } catch { return null; }
}
function matchRepo(repo: WorkspaceRepo | null, account: Account, profile: WorkspaceProfile): repo is WorkspaceRepo {
  return !!repo && repo.id === profile.repoId &&
    repo.owner.login.toLowerCase() === account.login.toLowerCase() &&
    repo.full_name.toLowerCase() === profile.repoFullName.toLowerCase() &&
    repo.default_branch === profile.branch && repo.private === profile.isPrivate;
}
function profileFor(repo: WorkspaceRepo, account: Account, target?:DevelopmentTarget): WorkspaceProfile {
  return {version:1, accountId:account.id, repoId:repo.id, repoFullName:repo.full_name,
    name:repo.name, branch:repo.default_branch || 'main', isPrivate:repo.private,
    environmentId:DEFAULT_ENVIRONMENT, ...(target?{developmentTarget:target,hostId:ACTIVE_HOST}:{}), status:'preparing'};
}
export function markerFor(p: WorkspaceProfile): string {
  return JSON.stringify({schema:1, generator:'Agent Hub workspace', accountId:p.accountId,
    repoId:p.repoId, branch:p.branch, isPrivate:p.isPrivate, environmentId:p.environmentId,...(p.developmentTarget?{developmentTarget:p.developmentTarget,hostId:ACTIVE_HOST}:{})}, null, 2) + '\n';
}
export function markerMatches(content: string | null, p: WorkspaceProfile): boolean {
  if (!content) return false;
  try {
    const m = JSON.parse(content);
    return m.schema === 1 && m.generator === 'Agent Hub workspace' &&
      m.accountId === p.accountId && m.repoId === p.repoId && m.branch === p.branch &&
      m.isPrivate === p.isPrivate && m.environmentId === p.environmentId && m.developmentTarget === p.developmentTarget && m.hostId === p.hostId;
  } catch { return false; }
}
export class WorkspaceCoordinator {
  private inFlight = false;
  constructor(private readonly api: WorkspaceApi, private readonly store: ProfileStore) {}
  async saved(token: string): Promise<WorkspaceProfile | null> {
    const account = await this.api.getAccount(token);
    const p = await this.store.get(account.id);
    if (!p) return null;
    const repo = await this.api.findRepo(token, p.repoFullName);
    if (!matchRepo(repo, account, p)) throw new WorkspaceSetupError('repo_changed');
    if (p.status === 'ready' && !await this.api.verify(token, repo, p)) {
      return {...p, status:'preparing'};
    }
    return p;
  }
  async setup(token: string, input: SetupInput): Promise<WorkspaceProfile> {
    if (this.inFlight) throw new WorkspaceSetupError('profile_conflict');
    this.inFlight = true;
    try {
      const name = workspaceName(input.name);
      if (input.developmentTarget!==undefined&&!validDevelopmentTarget(input.developmentTarget)) throw new WorkspaceSetupError('invalid_target');
      if (input.hostId!==undefined&&input.hostId!==ACTIVE_HOST) throw new WorkspaceSetupError('unsupported_host');
      if (!input.isPrivate && input.publicConsent !== true) throw new WorkspaceSetupError('public_consent');
      input.onStep?.('checking');
      const account = await this.api.getAccount(token);
      let p = await this.store.get(account.id), repo:WorkspaceRepo;
      if (p) {
        if (p.name.toLowerCase() !== name.toLowerCase() || p.isPrivate !== input.isPrivate || (p.developmentTarget ?? 'linux') !== (input.developmentTarget ?? 'linux')) {
          throw new WorkspaceSetupError('profile_conflict');
        }
        const found = await this.api.findRepo(token, p.repoFullName);
        if (!matchRepo(found, account, p)) throw new WorkspaceSetupError('repo_changed');
        repo = found;
        if (p.status === 'ready' && await this.api.verify(token, repo, p)) {
          input.onStep?.('ready');
          return p;
        }
      } else {
        const existing = await this.api.findRepo(token, account.login + '/' + name);
        if (existing) {
          if (!input.reuseExisting) throw new WorkspaceSetupError('collision');
          p = profileFor(existing, account, input.developmentTarget);
          if (!matchRepo(existing, account, p) || existing.private !== input.isPrivate ||
              existing.name.toLowerCase() !== name.toLowerCase()) {
            throw new WorkspaceSetupError('unsafe_existing');
          }
          const marker = await this.api.readMarker(token, existing);
          if (!markerMatches(marker,p)) {
            const legacy = profileFor(existing,account);
            if ((input.developmentTarget??'linux')!=='linux'||!markerMatches(marker,legacy)) throw new WorkspaceSetupError('unsafe_existing');
            p=legacy;
          }
          // Explicit adoption never overwrites an existing repository or adds files.
          if (!await this.api.verify(token, existing, p)) throw new WorkspaceSetupError('unverified');
          const ready = {...p, status:'ready' as const};
          await this.store.save(ready);
          input.onStep?.('ready');
          return ready;
        }
        if (input.reuseExisting) throw new WorkspaceSetupError('unsafe_existing');
        input.onStep?.('creating_repo');
        repo = await this.api.createRepo(token, {name, isPrivate:input.isPrivate});
        p = profileFor(repo, account, input.developmentTarget);
        if (!matchRepo(repo, account, p) || repo.private !== input.isPrivate || repo.name.toLowerCase() !== name.toLowerCase()) {
          throw new WorkspaceSetupError('repo_changed');
        }
        // Save the exact returned repo id *before* installing anything. Retry uses
        // that id; a network timeout after creation is never silently adopted.
        await this.store.save(p);
      }
      input.onStep?.('seeding');
      const current = await this.api.findRepo(token, p.repoFullName);
      if (!matchRepo(current, account, p)) throw new WorkspaceSetupError('repo_changed');
      await this.api.seed(token, current, p);
      input.onStep?.('verifying');
      if (!await this.api.verify(token, current, p)) throw new WorkspaceSetupError('unverified');
      const ready = {...p, status:'ready' as const};
      await this.store.save(ready);
      input.onStep?.('ready');
      return ready;
    } finally { this.inFlight = false; }
  }
}
export type SeedFile = {path:string; content:string};
/** Existing paths are never clobbered. README is intentionally preserved. */
export function missingSeedFiles(desired: SeedFile[], existing: Record<string,string | null>): SeedFile[] {
  return desired.filter(file => {
    const old = existing[file.path];
    if (old === null || old === undefined) return true;
    if (old !== file.content) throw new WorkspaceSetupError('unsafe_existing');
    return false;
  });
}
