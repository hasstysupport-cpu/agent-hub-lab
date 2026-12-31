/**
 * Environment-first selection (master prompt §5.2).
 *
 * The order is fixed: the environment is chosen first, then the agent, then the
 * display mode. A combination that cannot work is not silently switched to one
 * that can; it is returned as unselectable with the reason a person can act on.
 *
 * Everything here is derived from the two catalogues, so a status that is not
 * earned cannot become a launchable option by passing through this module.
 */
import { AGENT_IDS } from './agents';
import { adapterFor, launchEligibility } from './adapters';
import type { AuthPlan, InstallPlan, ModeSupport } from './adapters';
import type { HealthCheck } from './library';
import { ENVIRONMENTS, environmentById } from './environments';
import type { EnvironmentRecord } from './environments';
import { AGENT_LIBRARY } from './library';
import type { AgentLifecycle, RuntimeRequirement } from './library';
import type { AgentId, DisplayMode, OsId } from './types';

export type SelectionStepId = 'environment' | 'agent' | 'mode' | 'install' | 'runtime' | 'auth' | 'health';

export interface SelectionStep {
  id: SelectionStepId;
  ok: boolean;
  /** What is true, in the words the screen shows. */
  detail: string;
}

export interface EnvironmentOption {
  id: string;
  name: string;
  distribution: string;
  status: EnvironmentRecord['status'];
  selectable: boolean;
  reason: string;
}

export interface AgentOption {
  agentId: AgentId;
  name: string;
  lifecycle: AgentLifecycle;
  selectable: boolean;
  reason: string;
}

export interface ModeOption {
  mode: DisplayMode;
  support: ModeSupport;
  selectable: boolean;
  reason: string;
}

export interface LaunchSelection {
  ok: boolean;
  /** Every step that was checked, including the ones that failed. */
  steps: SelectionStep[];
  environmentId: string | null;
  agentId: AgentId | null;
  mode: DisplayMode | null;
  os: OsId | null;
  command: string | null;
  args: string[];
  environmentVariables: Record<string, string>;
  install: InstallPlan | null;
  requirements: RuntimeRequirement[];
  auth: AuthPlan | null;
  healthChecks: HealthCheck[];
  /** The one line the screen leads with when nothing can start. */
  blockedReason: string | null;
}

/** The OS an environment runs, or null when it is not one an agent can target. */
export function osForEnvironment(environment: EnvironmentRecord): OsId | null {
  if (environment.family === 'linux') return 'linux';
  if (environment.family === 'windows') return 'windows';
  if (environment.family === 'macos') return 'macos';
  return null;
}

export function environmentOptions(): EnvironmentOption[] {
  return ENVIRONMENTS.map((environment) => {
    const os = osForEnvironment(environment);
    let selectable = true;
    let reason = 'Ready to dispatch.';
    if (environment.status === 'unavailable') {
      selectable = false;
      reason = environment.notes[0] ?? 'No verified provider exists for this environment.';
    } else if (environment.status === 'requires-self-hosted') {
      selectable = false;
      reason = environment.notes[0] ?? 'Only runs on infrastructure you supply, so the app cannot dispatch to it.';
    } else if (os === null) {
      selectable = false;
      reason = 'Not an operating system an agent in this catalogue can run on.';
    } else if (environment.status === 'experimental') {
      reason = 'Documented and dispatchable, but no Agent Hub session has run on this image yet.';
    }
    return { id: environment.id, name: environment.name, distribution: environment.distribution, status: environment.status, selectable, reason };
  });
}

export function agentOptions(environmentId: string | null): AgentOption[] {
  const environment = environmentId ? environmentById(environmentId) : null;
  const os = environment ? osForEnvironment(environment) : null;
  return AGENT_IDS.map((agentId) => {
    const adapter = adapterFor(agentId);
    const library = AGENT_LIBRARY[agentId];
    let selectable = true;
    let reason = 'Can be launched here.';
    if (os === null) {
      selectable = false;
      reason = environment
        ? `The ${environment.name} environment is not one an agent can run on.`
        : 'Choose an environment first.';
    } else {
      const eligibility = launchEligibility(agentId, os, environment);
      selectable = eligibility.eligible;
      reason = eligibility.reason;
    }
    if (selectable && adapter.record.install[os as OsId] === undefined) {
      selectable = false;
      reason = `No documented install for this agent on ${os}.`;
    }
    return { agentId, name: adapter.record.name, lifecycle: library.lifecycle, selectable, reason };
  });
}

export function modeOptions(environmentId: string | null, agentId: AgentId | null): ModeOption[] {
  if (!agentId) return [];
  const adapter = adapterFor(agentId);
  return adapter.record.displayModes.map((mode) => {
    const support = adapter.modeSupport(mode);
    const reason =
      support === 'verified'
        ? 'This mode has been exercised in a real session.'
        : support === 'documented'
          ? 'Documented, but not exercised in Agent Hub yet, so it may fail.'
          : 'This agent has no such mode.';
    return { mode, support, selectable: support !== 'unsupported', reason };
  });
}

function step(id: SelectionStepId, ok: boolean, detail: string): SelectionStep {
  return { id, ok, detail };
}

/**
 * The whole decision for one launch attempt: what would run, and every reason it
 * would not. A caller shows the failing steps instead of a generic error.
 */
export function launchSelection(input: {
  environmentId: string | null;
  agentId: AgentId | null;
  mode: DisplayMode | null;
  task?: string;
}): LaunchSelection {
  const steps: SelectionStep[] = [];
  const environment = input.environmentId ? environmentById(input.environmentId) : null;
  const os = environment ? osForEnvironment(environment) : null;
  const adapter = input.agentId ? adapterFor(input.agentId) : null;

  if (!environment) {
    steps.push(step('environment', false, 'No environment has been chosen.'));
  } else if (environment.status === 'unavailable' || environment.status === 'requires-self-hosted' || os === null) {
    const option = environmentOptions().find((entry) => entry.id === environment.id);
    steps.push(step('environment', false, option?.reason ?? 'This environment cannot be dispatched to.'));
  } else {
    steps.push(
      step(
        'environment',
        true,
        `${environment.name} (${environment.label || environment.distribution}) runs on ${environment.provider}, ${environment.architecture}, ${environment.resources.privateRepo.cpu} CPU for a private repository.`,
      ),
    );
  }

  if (!adapter || !os) {
    steps.push(step('agent', false, adapter ? 'The environment has no operating system to install onto.' : 'No agent has been chosen.'));
  } else {
    const eligibility = launchEligibility(adapter.id, os, environment);
    steps.push(step('agent', eligibility.eligible, eligibility.reason));
  }

  const install = adapter && os ? adapter.installPlan(os) : null;
  if (!install) {
    steps.push(step('install', false, 'No install plan: choose an environment and an agent.'));
  } else {
    steps.push(
      step(
        'install',
        install.available,
        install.available
          ? `Install: ${install.steps.map((entry) => [entry.command, ...entry.args].join(' ')).join(', then ')}`
          : install.reason,
      ),
    );
  }

  const requirements = adapter && os ? adapter.runtimeRequirements(os) : [];
  const missing = requirements.filter((requirement) => requirement.required);
  steps.push(
    step(
      'runtime',
      missing.length === 0 || Boolean(adapter && os),
      missing.length === 0
        ? 'No extra runtime requirements recorded for this OS.'
        : `Needs ${missing.map((requirement) => `${requirement.name}${requirement.versionRange ? ` ${requirement.versionRange}` : ''}`).join(', ')}. The runner installs or verifies these before the agent starts.`,
    ),
  );

  const auth = adapter && os ? adapter.authPlan(os) : null;
  steps.push(
    step(
      'auth',
      true,
      auth
        ? auth.requiresUserLogin
          ? `Sign-in needed: ${auth.note}`
          : `No interactive sign-in: ${auth.note}`
        : 'No authentication step recorded.',
    ),
  );

  const healthChecks = adapter && os ? adapter.healthChecks(os) : [];
  steps.push(
    step(
      'health',
      healthChecks.length > 0,
      healthChecks.length > 0
        ? `Checked before launch: ${healthChecks.map((check) => check.name).join(', ')}.`
        : 'No health check is recorded for this agent on this OS, so a failed start cannot be diagnosed automatically.',
    ),
  );

  const launch = adapter && os && input.mode ? adapter.launchPlan(os, input.mode, { task: input.task }) : null;
  if (!input.mode) {
    steps.push(step('mode', false, 'No display mode has been chosen.'));
  } else if (!launch) {
    steps.push(step('mode', false, 'No launch plan for that mode.'));
  } else {
    steps.push(step('mode', launch.available, launch.available ? `${launch.reason} Command: ${[launch.command, ...launch.args].join(' ')}` : launch.reason));
  }

  const blocked = steps.filter((entry) => !entry.ok);
  const ok = blocked.length === 0;
  return {
    ok,
    steps,
    environmentId: environment?.id ?? null,
    agentId: adapter?.id ?? null,
    mode: input.mode,
    os,
    // A command is only returned when every step passed: a blocked launch must
    // not hand back something that looks runnable.
    command: ok && launch && launch.available ? launch.command : null,
    args: ok && launch && launch.available ? launch.args : [],
    environmentVariables: adapter && os ? adapter.environment(os) : {},
    install,
    requirements,
    auth,
    healthChecks,
    blockedReason: blocked.length === 0 ? null : blocked[0].detail,
  };
}
