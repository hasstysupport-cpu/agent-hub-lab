/**
 * Provision a repository for an Agent Hub session.
 *
 * A launch needs one thing a plain new repository does not have: the Agent Hub
 * Codex workflow file in .github/workflows/. Creating the repository and seeding
 * that file is a single flow, so a first session never dead-ends on the
 * "workflow not installed" path.
 */
import {
  AGENT_HUB_WORKFLOW_FILE,
  AGENT_HUB_WORKFLOW_PATH,
  createRepo,
  installAgentHubWorkflow,
  listWorkflows,
  type Repo,
} from './github';

export type ProvisionStep = 'creating_repo' | 'installing_workflow' | 'verifying_workflow';

export interface ProvisionOptions {
  name: string;
  isPrivate: boolean;
  description?: string;
  onStep?: (step: ProvisionStep) => void;
}

export interface ProvisionResult {
  repo: Repo;
  workflowPath: string;
  /** False when GitHub has not registered the workflow yet; the commit still landed. */
  workflowVerified: boolean;
}

const VERIFY_ATTEMPTS = 3;
const VERIFY_DELAY_MS = 1200;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Create the repository, commit the Agent Hub workflow into it, then confirm
 * GitHub has registered the workflow so a dispatch will not 404.
 */
export async function provisionRepo(token: string, opts: ProvisionOptions): Promise<ProvisionResult> {
  const name = opts.name.trim();

  opts.onStep?.('creating_repo');
  const repo = await createRepo(token, {
    name,
    isPrivate: opts.isPrivate,
    description: opts.description,
    autoInit: true,
  });
  const branch = repo.default_branch || 'main';

  opts.onStep?.('installing_workflow');
  await installAgentHubWorkflow(token, repo.full_name, branch);

  opts.onStep?.('verifying_workflow');
  let workflowVerified = false;
  for (let attempt = 0; attempt < VERIFY_ATTEMPTS && !workflowVerified; attempt += 1) {
    if (attempt > 0) await sleep(VERIFY_DELAY_MS);
    try {
      const workflows = await listWorkflows(token, repo.full_name);
      workflowVerified = workflows.some((w) => w.path.endsWith(AGENT_HUB_WORKFLOW_FILE));
    } catch {
      workflowVerified = false;
    }
  }

  return { repo, workflowPath: AGENT_HUB_WORKFLOW_PATH, workflowVerified };
}
