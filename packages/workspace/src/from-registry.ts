/**
 * Adapter: agent registry -> workspace inputs.
 *
 * The registry is the single source of truth for what an agent is and how ready
 * it honestly is. This maps it into the shapes the workspace generator needs, so
 * the app, the preview script and the tests all read the same data the same way.
 * A status that the registry says is `experimental` can never become `available`
 * on its way into a workspace.
 */
import { AGENTS, AGENT_IDS, OS_IDS, RUNNER_PROFILES } from '../../agent-registry/src/index';
import type { WorkspaceAgent, WorkspaceEnvironment, WorkspaceInput, WorkspaceProject } from './build';

export type OverallStatus = 'available' | 'experimental' | 'coming_soon';

/**
 * One honest status for the whole agent.
 *
 * `available` only if some OS is proven, `experimental` if any OS is at least
 * documented, `coming_soon` when nothing is installable yet.
 */
export function overallStatus(agent: (typeof AGENTS)[keyof typeof AGENTS]): OverallStatus {
  const statuses = Object.values(agent.osSupport).map((support) => support.status);
  if (statuses.includes('available')) return 'available';
  if (statuses.includes('experimental')) return 'experimental';
  return 'coming_soon';
}

export function workspaceAgents(): WorkspaceAgent[] {
  return AGENT_IDS.map((id) => {
    const agent = AGENTS[id];
    return {
      id: agent.id,
      name: agent.name,
      vendor: agent.vendor,
      binary: agent.binary,
      description: agent.description,
      status: overallStatus(agent),
      osSupport: agent.osSupport,
      install: agent.install,
      launch: agent.launch,
      auth: agent.auth,
      displayModes: agent.displayModes,
      defaultDisplayMode: agent.defaultDisplayMode,
      limitations: agent.limitations,
    } as WorkspaceAgent;
  });
}

export function workspaceEnvironments(): WorkspaceEnvironment[] {
  return OS_IDS.map((os) => {
    const profile = RUNNER_PROFILES[os];
    return {
      id: `${os}-runner`,
      name: profile.displayName,
      family: os,
      runnerLabel: profile.label,
      architecture: profile.architecture,
      shell: profile.shell,
      costClass: profile.costClass,
      supportsPty: profile.supportsPTY,
      supportsGui: profile.supportsGUI,
      notes: profile.notes,
    };
  });
}

/** Everything the generator needs, from the registry plus one project. */
export function workspaceInput(project: WorkspaceProject): WorkspaceInput {
  return { project, agents: workspaceAgents(), environments: workspaceEnvironments() };
}

/** Ids the validator accepts, straight from the registry. */
export function knownIds(): { knownAgentIds: string[]; knownEnvironmentIds: string[] } {
  return {
    knownAgentIds: [...AGENT_IDS],
    knownEnvironmentIds: OS_IDS.map((os) => `${os}-runner`),
  };
}
