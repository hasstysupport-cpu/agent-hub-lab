/**
 * Workspace bootstrap (section 12, acceptance test §16.2).
 *
 * One flow: build the workspace tree from the registry, validate it, compare it
 * with what the repository already holds, and commit only what differs, in a
 * single commit. Re-running on an up-to-date repository makes no commit at all.
 *
 * Safety properties this is built around:
 *  - validation runs before any write, so a tree that would commit a credential
 *    or a dishonest status never reaches GitHub
 *  - the commit is built on the branch head with `base_tree`, so a file the user
 *    added is untouched and nothing is ever deleted
 *  - the ref update is not forced: if the branch moved under us, it fails loudly
 *    instead of discarding a commit
 */
import {
  createCommit,
  createTree,
  getBranchHead,
  readFileAtRef,
  updateBranchRef,
  type BranchHead,
} from './github';
import { buildWorkspaceTree, diffTree, validateWorkspace, type WorkspaceFile } from '../../../../packages/workspace/src/index';
import { knownIds, workspaceInput } from '../../../../packages/workspace/src/from-registry';

export type BootstrapStep =
  | 'generating'
  | 'validating'
  | 'reading_repository'
  | 'committing'
  | 'unchanged';

export interface BootstrapOptions {
  token: string;
  /** owner/name of the workspace repository. */
  repoFullName: string;
  branch?: string;
  projectId: string;
  projectName: string;
  /** Agent ids to enable. Defaults to every agent in the registry. */
  agents?: string[];
  environmentId?: string;
  commitMessage?: string;
  onStep?: (step: BootstrapStep) => void;
}

export interface BootstrapResult {
  created: string[];
  updated: string[];
  unchanged: string[];
  /** Null when the repository already matched the generated tree. */
  commitSha: string | null;
  warnings: { path: string; message: string }[];
}

/** Read the current content of every generated path, in parallel, bounded. */
async function readExisting(
  token: string,
  repoFullName: string,
  ref: string,
  paths: string[],
): Promise<Record<string, string>> {
  const existing: Record<string, string> = {};
  const batch = 6;
  for (let i = 0; i < paths.length; i += batch) {
    const slice = paths.slice(i, i + batch);
    const results = await Promise.all(
      slice.map(async (path) => ({ path, content: await readFileAtRef(token, repoFullName, path, ref) })),
    );
    for (const result of results) {
      if (result.content !== null) existing[result.path] = result.content;
    }
  }
  return existing;
}

/**
 * Create or update the workspace repository contents.
 *
 * Throws a validation error (with every finding) before touching GitHub if the
 * generated tree is not safe to commit.
 */
export async function bootstrapWorkspace(opts: BootstrapOptions): Promise<BootstrapResult> {
  const branch = opts.branch || 'main';

  opts.onStep?.('generating');
  const tree = buildWorkspaceTree(
    workspaceInput({
      id: opts.projectId,
      name: opts.projectName,
      repoFullName: opts.repoFullName,
      defaultBranch: branch,
      agents: opts.agents,
      environmentId: opts.environmentId,
    }),
  );

  opts.onStep?.('validating');
  const validation = validateWorkspace(tree, knownIds());
  if (!validation.ok) {
    const detail = validation.errors.map((e) => `${e.path}: ${e.message}`).join('; ');
    throw new Error(`workspace validation failed: ${detail}`);
  }

  opts.onStep?.('reading_repository');
  const head: BranchHead = await getBranchHead(opts.token, opts.repoFullName, branch);
  const existing = await readExisting(
    opts.token,
    opts.repoFullName,
    branch,
    tree.files.map((file) => file.path),
  );

  const diff = diffTree(tree, existing);
  const toWrite: WorkspaceFile[] = [...diff.create, ...diff.update];

  if (toWrite.length === 0) {
    opts.onStep?.('unchanged');
    return { created: [], updated: [], unchanged: diff.unchanged, commitSha: null, warnings: validation.warnings };
  }

  opts.onStep?.('committing');
  const treeSha = await createTree(opts.token, opts.repoFullName, { baseTree: head.treeSha, files: toWrite });
  const commitSha = await createCommit(opts.token, opts.repoFullName, {
    message:
      opts.commitMessage ??
      `Agent Hub: workspace configuration (${diff.create.length} added, ${diff.update.length} updated)`,
    treeSha,
    parentSha: head.commitSha,
  });
  await updateBranchRef(opts.token, opts.repoFullName, branch, commitSha);

  return {
    created: diff.create.map((f) => f.path),
    updated: diff.update.map((f) => f.path),
    unchanged: diff.unchanged,
    commitSha,
    warnings: validation.warnings,
  };
}
