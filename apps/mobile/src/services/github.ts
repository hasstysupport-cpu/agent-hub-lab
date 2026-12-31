/**
 * GitHub REST API client for Agent Hub.
 * Typed models, pagination via Link headers, timeouts, rate-limit awareness and
 * explicit error mapping. The PAT comes from SecureStore and is never logged.
 *
 * Docs: https://docs.github.com/en/rest
 */

import { AGENT_HUB_CODEX_WORKFLOW_YAML } from '../workflow/agent-hub-codex.workflow';

const API = 'https://api.github.com';
const TIMEOUT_MS = 15000;

export interface GithubUser {
  login: string;
  id: number;
  name: string | null;
  avatar_url: string;
  html_url: string;
}

export interface Repo {
  id: number;
  full_name: string;
  name: string;
  owner: { login: string; avatar_url: string };
  private: boolean;
  visibility: 'public' | 'private' | 'internal';
  default_branch: string;
  language: string | null;
  description: string | null;
  updated_at: string;
  pushed_at: string;
  html_url: string;
  permissions?: { admin: boolean; push: boolean; pull: boolean };
}

export interface Branch {
  name: string;
  commit: { sha: string };
  protected: boolean;
}

export interface Workflow {
  id: number;
  name: string;
  path: string;
  state: 'active' | 'disabled_manually' | 'disabled_inactivity';
}

export interface WorkflowRun {
  id: number;
  name: string;
  status: 'queued' | 'in_progress' | 'completed' | 'waiting';
  conclusion: string | null;
  event: string;
  head_branch: string;
  created_at: string;
  updated_at: string;
  run_number: number;
  html_url: string;
  workflow_id: number;
}

export interface JobStep {
  name: string;
  status: 'queued' | 'in_progress' | 'completed';
  conclusion: string | null;
  number: number;
}

export interface Job {
  id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  run_id: number;
  steps: JobStep[];
}

export class GithubError extends Error {
  constructor(
    public code:
      | 'invalid_token'
      | 'expired_token'
      | 'insufficient_permissions'
      | 'rate_limited'
      | 'not_found'
      | 'network'
      | 'server'
      | 'unknown',
    message: string,
    public status = 0,
  ) {
    super(message);
  }
}

function mapStatus(status: number, body: string): GithubError {
  if (status === 401) return new GithubError('invalid_token', 'The token is invalid or revoked.', status);
  if (status === 403) {
    if (/rate limit/i.test(body)) return new GithubError('rate_limited', 'GitHub rate limit reached. Try again soon.', status);
    return new GithubError('insufficient_permissions', 'The token lacks a permission this action needs.', status);
  }
  if (status === 404) return new GithubError('not_found', 'Not found (check the repository and your token access).', status);
  if (status >= 500) return new GithubError('server', 'GitHub server error. Retry shortly.', status);
  return new GithubError('unknown', `Unexpected response (${status}).`, status);
}

async function request<T>(
  token: string,
  path: string,
  init: RequestInit = {},
  api = API,
): Promise<{ data: T; link?: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(api + path, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github+json',
        'User-Agent': 'agent-hub-mobile',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(init.headers as Record<string, string> | undefined),
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      const body = await res.text();
      throw mapStatus(res.status, body);
    }
    const link = res.headers.get('link') || undefined;
    if (res.status === 204 || res.headers.get('content-length') === '0') {
      return { data: undefined as unknown as T, link, status: res.status };
    }
    const data = (await res.json()) as T;
    return { data, link, status: res.status };
  } catch (e) {
    if (e instanceof GithubError) throw e;
    if (e instanceof Error && e.name === 'AbortError') {
      throw new GithubError('network', 'Network timeout — check your connection.');
    }
    throw new GithubError('network', 'Network error — check your connection.');
  } finally {
    clearTimeout(timer);
  }
}

function parseNextPage(link?: string): number | null {
  if (!link) return null;
  const m = /<[^?]*\?page=(\d+)[^>]*>;\s*rel="next"/.exec(link);
  return m ? Number(m[1]) : null;
}

// ---------- public API ----------

export async function getUser(token: string): Promise<GithubUser> {
  const { data } = await request<GithubUser>(token, '/user');
  return data;
}

export interface RepoPage {
  items: Repo[];
  nextPage: number | null;
}

export async function listRepos(
  token: string,
  { page = 1, query = '' }: { page?: number; query?: string } = {},
): Promise<RepoPage> {
  const { data, link } = await request<Repo[]>(token, `/user/repos?per_page=30&page=${page}&sort=updated&affiliation=owner,collaborator,organization_member`);
  const items = query
    ? data.filter((r) => r.full_name.toLowerCase().includes(query.toLowerCase()))
    : data;
  return { items, nextPage: parseNextPage(link) };
}

export async function getRepo(token: string, repo: string): Promise<Repo> {
  const { data } = await request<Repo>(token, `/repos/${repo}`);
  return data;
}

export async function listBranches(
  token: string,
  repo: string,
  { page = 1 }: { page?: number } = {},
): Promise<{ items: Branch[]; nextPage: number | null }> {
  const { data, link } = await request<Branch[]>(token, `/repos/${repo}/branches?per_page=30&page=${page}`);
  return { items: data, nextPage: parseNextPage(link) };
}

export async function listWorkflows(token: string, repo: string): Promise<Workflow[]> {
  const { data } = await request<{ workflows: Workflow[] }>(token, `/repos/${repo}/actions/workflows?per_page=50`);
  return data.workflows || [];
}

export async function listRuns(
  token: string,
  repo: string,
  { workflowId, perPage = 10 }: { workflowId?: number; perPage?: number } = {},
): Promise<WorkflowRun[]> {
  const base = workflowId
    ? `/repos/${repo}/actions/workflows/${workflowId}/runs`
    : `/repos/${repo}/actions/runs`;
  const { data } = await request<{ workflow_runs: WorkflowRun[] }>(token, `${base}?per_page=${perPage}`);
  return data.workflow_runs || [];
}

export async function getRun(token: string, repo: string, runId: number): Promise<WorkflowRun> {
  const { data } = await request<WorkflowRun>(token, `/repos/${repo}/actions/runs/${runId}`);
  return data;
}

export async function listJobsForRun(token: string, repo: string, runId: number): Promise<Job[]> {
  const { data } = await request<{ jobs: Job[] }>(token, `/repos/${repo}/actions/runs/${runId}/jobs`);
  return data.jobs || [];
}

export interface DispatchInputs {
  session_id: string;
  gateway_url: string;
  mode?: 'codex' | 'bash' | 'claude' | 'gemini' | 'copilot' | 'opencode' | 'pi' | 'cline' | 'kilo' | 'qwen' | 'crush' | 'amp' | 'cursor' | 'goose' | 'junie';
  enable_experimental?: boolean;
  web_ui?: 'none' | 'opencode';
  cols?: number;
  rows?: number;
}

export async function dispatchWorkflow(
  token: string,
  repo: string,
  workflowFile: string,
  ref: string,
  inputs: DispatchInputs,
): Promise<void> {
  const mode = inputs.mode ?? 'codex';
  if (!['codex', 'bash', 'claude', 'gemini', 'copilot', 'opencode', 'pi', 'cline', 'kilo', 'qwen', 'crush', 'amp', 'cursor', 'goose', 'junie'].includes(mode)) {
    throw new Error('Unknown Agent Hub mode.');
  }
  const experimental = mode !== 'codex' && mode !== 'bash';
  if (experimental && inputs.enable_experimental !== true) {
    throw new Error('Experimental agent launch requires explicit opt-in.');
  }
  if (inputs.web_ui !== undefined && !['none', 'opencode'].includes(inputs.web_ui)) {
    throw new Error('Unknown web UI mode.');
  }
  const allowedInputs: Record<string, string | boolean> = {
    session_id: inputs.session_id,
    gateway_url: inputs.gateway_url,
    mode,
  };
  if (experimental) allowedInputs.enable_experimental = true;
  if (inputs.cols !== undefined) allowedInputs.cols = String(inputs.cols);
  if (inputs.rows !== undefined) allowedInputs.rows = String(inputs.rows);
  if (inputs.web_ui !== undefined) allowedInputs.web_ui = inputs.web_ui;
  await request<unknown>(token, `/repos/${repo}/actions/workflows/${workflowFile}/dispatches`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ref, inputs: allowedInputs }),
  });
}

/** The workflow filename Agent Hub installs/uses in target repositories. */
export const AGENT_HUB_WORKFLOW_FILE = 'agent-hub-codex.yml';

/** Where that workflow lives inside a repository. */
export const AGENT_HUB_WORKFLOW_PATH = `.github/workflows/${AGENT_HUB_WORKFLOW_FILE}`;

/** GitHub repository names: letters, digits, dot, dash, underscore. */
export function isValidRepoName(name: string): boolean {
  if (name === '.' || name === '..') return false;
  return /^[A-Za-z0-9._-]{1,100}$/.test(name);
}

/**
 * UTF-8 to base64. The GitHub contents API wants base64 and React Native has no
 * Buffer, so encode here rather than depending on a runtime global.
 */
function toBase64Utf8(input: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < input.length; i += 1) {
    let code = input.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < input.length) {
      const next = input.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000;
        i += 1;
      }
    }
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : undefined;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : undefined;
    out += alphabet[b0 >> 2];
    out += alphabet[((b0 & 0x03) << 4) | ((b1 ?? 0) >> 4)];
    out += b1 === undefined ? '=' : alphabet[((b1 & 0x0f) << 2) | ((b2 ?? 0) >> 6)];
    out += b2 === undefined ? '=' : alphabet[b2 & 0x3f];
  }
  return out;
}

/** base64 to UTF-8. The inverse of the encoder above, for reading files back. */
function fromBase64Utf8(input: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = input.replace(/[^A-Za-z0-9+/]/g, '');
  const bytes: number[] = [];
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = alphabet.indexOf(clean[i]);
    const c1 = alphabet.indexOf(clean[i + 1] ?? 'A');
    const c2 = alphabet.indexOf(clean[i + 2] ?? 'A');
    const c3 = alphabet.indexOf(clean[i + 3] ?? 'A');
    bytes.push((c0 << 2) | (c1 >> 4));
    if (clean[i + 2] !== undefined) bytes.push(((c1 & 0x0f) << 4) | (c2 >> 2));
    if (clean[i + 3] !== undefined) bytes.push(((c2 & 0x03) << 6) | c3);
  }
  let out = '';
  for (let i = 0; i < bytes.length; ) {
    const b0 = bytes[i];
    if (b0 < 0x80) { out += String.fromCharCode(b0); i += 1; continue; }
    if (b0 >= 0xc0 && b0 < 0xe0) {
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (bytes[i + 1] & 0x3f)); i += 2; continue;
    }
    if (b0 >= 0xe0 && b0 < 0xf0) {
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((bytes[i + 1] & 0x3f) << 6) | (bytes[i + 2] & 0x3f));
      i += 3; continue;
    }
    const cp = ((b0 & 0x07) << 18) | ((bytes[i + 1] & 0x3f) << 12) | ((bytes[i + 2] & 0x3f) << 6) | (bytes[i + 3] & 0x3f);
    out += String.fromCodePoint(cp);
    i += 4;
  }
  return out;
}

/** Create a repository owned by the authenticated user. */
export async function createRepo(
  token: string,
  {
    name,
    isPrivate,
    description,
    autoInit = true,
  }: { name: string; isPrivate: boolean; description?: string; autoInit?: boolean },
): Promise<Repo> {
  const { data } = await request<Repo>(token, '/user/repos', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name,
      private: isPrivate,
      description: description || undefined,
      auto_init: autoInit,
    }),
  });
  return data;
}

/** Create or update a single file through the contents API. */
export async function putFile(
  token: string,
  repo: string,
  path: string,
  content: string,
  { message, branch, sha }: { message: string; branch: string; sha?: string },
): Promise<void> {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  await request<unknown>(token, `/repos/${repo}/contents/${encodedPath}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, content: toBase64Utf8(content), branch, ...(sha ? { sha } : {}) }),
  });
}

/** Commit the bundled Agent Hub Codex workflow into a repository. */
export async function installAgentHubWorkflow(
  token: string,
  repo: string,
  branch: string,
  yaml: string = AGENT_HUB_CODEX_WORKFLOW_YAML,
): Promise<void> {
  await putFile(token, repo, AGENT_HUB_WORKFLOW_PATH, yaml, {
    message: 'Agent Hub: install the Codex session workflow',
    branch,
  });
}

/**
 * Read-only workflow preflight on the selected branch. A 404 is considered
 * missing only after the exact branch can be read, rather than treating
 * permission failures as permission to write.
 */
export type AgentHubWorkflowState =
  | { status: 'missing'; sha: null }
  | { status: 'current' | 'update'; sha: string };

export async function inspectAgentHubWorkflow(
  token: string,
  repo: string,
  branch: string,
  yaml: string = AGENT_HUB_CODEX_WORKFLOW_YAML,
): Promise<AgentHubWorkflowState> {
  const path = AGENT_HUB_WORKFLOW_PATH.split('/').map(encodeURIComponent).join('/');
  let data: { type: string; sha: string; content: string; encoding: string };
  try {
    data = (await request<typeof data>(token, `/repos/${repo}/contents/${path}?ref=${encodeURIComponent(branch)}`)).data;
  } catch (error) {
    if (!(error instanceof GithubError) || error.code !== 'not_found') throw error;
    await getBranchHead(token, repo, branch);
    return { status: 'missing', sha: null };
  }
  if (data.type !== 'file' || !data.sha || data.encoding !== 'base64' || typeof data.content !== 'string') {
    throw new Error('The Agent Hub workflow is not a readable file. Review it in GitHub before continuing.');
  }
  const content = fromBase64Utf8(data.content);
  return { status: content === yaml ? 'current' : 'update', sha: data.sha };
}

/** Apply only the file and revision the user explicitly reviewed. */
export async function applyReviewedAgentHubWorkflow(
  token: string,
  repo: string,
  branch: string,
  reviewed: AgentHubWorkflowState,
  yaml: string = AGENT_HUB_CODEX_WORKFLOW_YAML,
): Promise<AgentHubWorkflowState> {
  const latest = await inspectAgentHubWorkflow(token, repo, branch, yaml);
  if (latest.status === 'current') return latest;
  if (latest.status !== reviewed.status || latest.sha !== reviewed.sha) {
    throw new Error('The workflow changed after review. Check it again before replacing it.');
  }
  await putFile(token, repo, AGENT_HUB_WORKFLOW_PATH, yaml, {
    message: latest.status === 'missing' ? 'Agent Hub: install session workflow' : 'Agent Hub: upgrade session workflow',
    branch,
    ...(latest.sha ? { sha: latest.sha } : {}),
  });
  const verified = await inspectAgentHubWorkflow(token, repo, branch, yaml);
  if (verified.status !== 'current') throw new Error('The updated workflow could not be verified.');
  return verified;
}

export function errorMessage(e: unknown): string {
  if (e instanceof GithubError) return e.message;
  if (e instanceof Error) return e.message;
  return String(e);
}

// ---------- git data API (workspace bootstrap) ----------

export interface BranchHead {
  commitSha: string;
  treeSha: string;
}

/** Current head commit and tree of a branch. */
export async function getBranchHead(token: string, repo: string, branch: string): Promise<BranchHead> {
  const ref = await request<{ object: { sha: string } }>(token, `/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const commit = await request<{ sha: string; tree: { sha: string } }>(
    token,
    `/repos/${repo}/git/commits/${ref.data.object.sha}`,
  );
  return { commitSha: commit.data.sha, treeSha: commit.data.tree.sha };
}

/** File content at a ref, or null when the file does not exist. */
export async function readFileAtRef(
  token: string,
  repo: string,
  path: string,
  ref: string,
): Promise<string | null> {
  const encodedPath = path.split('/').map(encodeURIComponent).join('/');
  try {
    const { data } = await request<{ content: string; encoding: string }>(
      token,
      `/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`,
    );
    if (data.encoding === 'base64') return fromBase64Utf8(data.content);
    return data.content;
  } catch (e) {
    if (e instanceof GithubError && e.code === 'not_found') return null;
    throw e;
  }
}

/** Create a tree on top of an existing one. Nothing is deleted by this call. */
export async function createTree(
  token: string,
  repo: string,
  {
    baseTree,
    files,
  }: { baseTree: string; files: { path: string; content: string }[] },
): Promise<string> {
  const { data } = await request<{ sha: string }>(token, `/repos/${repo}/git/trees`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      base_tree: baseTree,
      tree: files.map((file) => ({
        path: file.path,
        mode: '100644',
        type: 'blob',
        content: file.content,
      })),
    }),
  });
  return data.sha;
}

/** Create a commit for a tree. */
export async function createCommit(
  token: string,
  repo: string,
  { message, treeSha, parentSha }: { message: string; treeSha: string; parentSha: string },
): Promise<string> {
  const { data } = await request<{ sha: string }>(token, `/repos/${repo}/git/commits`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message, tree: treeSha, parents: [parentSha] }),
  });
  return data.sha;
}

/** Move a branch to a new commit. Never forced: a moved branch is an error, not a lost commit. */
export async function updateBranchRef(
  token: string,
  repo: string,
  branch: string,
  commitSha: string,
): Promise<void> {
  await request<unknown>(token, `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sha: commitSha, force: false }),
  });
}

// ---------------------------------------------------------------- files & diffs

export interface ContentEntry {
  name: string;
  path: string;
  type: 'file' | 'dir';
  size: number;
  sha: string;
}

/** One directory listing at a ref. Empty path means the repository root. */
export async function listContents(
  token: string,
  repo: string,
  path = '',
  ref = 'main',
): Promise<ContentEntry[]> {
  const encodedPath = path.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const { data } = await request<
    { name: string; path: string; type: string; size: number; sha: string }[] | { name: string; path: string; type: string; size: number; sha: string }
  >(token, `/repos/${repo}/contents/${encodedPath}?ref=${encodeURIComponent(ref)}`);
  const list = Array.isArray(data) ? data : [data];
  return list
    .map((e) => ({
      name: e.name,
      path: e.path,
      type: e.type === 'dir' ? ('dir' as const) : ('file' as const),
      size: e.size ?? 0,
      sha: e.sha,
    }))
    // directories first, then files, each alphabetical
    .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
}

export interface DiffFile {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch: string;
}

export interface Comparison {
  base: string;
  head: string;
  aheadBy: number;
  files: DiffFile[];
}

/** base...head, the way a pull request compares. Patches are truncated by GitHub for very large files. */
export async function compareBranches(
  token: string,
  repo: string,
  base: string,
  head: string,
): Promise<Comparison> {
  const { data } = await request<{
    ahead_by: number;
    files?: { filename: string; status: string; additions: number; deletions: number; patch?: string }[];
  }>(token, `/repos/${repo}/compare/${encodeURIComponent(base)}...${encodeURIComponent(head)}`);
  return {
    base,
    head,
    aheadBy: data.ahead_by ?? 0,
    files: (data.files ?? []).map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions ?? 0,
      deletions: f.deletions ?? 0,
      patch: f.patch ?? '',
    })),
  };
}
