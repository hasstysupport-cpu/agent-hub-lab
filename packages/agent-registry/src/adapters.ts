/**
 * The provider-neutral agent adapter (master prompt §6.4).
 *
 * One interface, one implementation, driven entirely by the agent record. The
 * app, the runner and the tests all ask the same questions of it, so nothing
 * downstream has to know that one agent installs with npm and another with uv,
 * or that one resumes with a flag and another cannot resume at all.
 *
 * What this layer refuses to do:
 *   - invent an install, launch or resume command for an OS the manifest has no
 *     entry for (it returns `available: false` with the reason instead);
 *   - present an unexercised display mode as usable (a mode is `documented` at
 *     best until the test log says it was driven);
 *   - let a secret through in captured output.
 */
import { AGENTS } from './agents';
import { AGENT_LIBRARY, agentRecord, lifecycleOffers, BASE_REDACTION_RULES } from './library';
import type { AgentLibraryRecord, AgentRecord, AgentTestLogEntry, HealthCheck } from './library';
import type { RedactionRule } from './types';
import type { AgentId, DisplayMode, OsId } from './types';

export type ModeSupport = 'verified' | 'documented' | 'unsupported';

/** Display modes that have actually been exercised, per agent. */
export const VERIFIED_MODES: Record<AgentId, DisplayMode[]> = {
  codex: ['terminal'],
  claude: [],
  gemini: [],
  copilot: [],
  opencode: ['web'],
  cline: [],
  aider: [],
  goose: [],
  pi: [],
  openhands: [],
  'continue-cli': [],
  qwen: [],
  crush: [],
  cursor: [],
  amp: [],
  droid: [],
  junie: [],
  'amazon-q': [],
  kiro: [],
  auggie: [],
  plandex: [],
  kilo: [],
  roo: [],
  qoder: [],
  codebuff: [],
  'gpt-engineer': [],
  cody: [],
  tabby: [],
  warp: [],
  zed: [],
};

export interface PlanStep {
  command: string;
  args: string[];
  note?: string;
}

export interface InstallPlan {
  available: boolean;
  reason: string;
  steps: PlanStep[];
}

export interface LaunchPlan {
  available: boolean;
  reason: string;
  mode: DisplayMode;
  command: string | null;
  args: string[];
}

export interface AuthPlan {
  /** Command that starts the provider login, when the agent has a separate one. */
  command: string | null;
  args: string[];
  requiresUserLogin: boolean;
  note: string;
}

export interface HealthVerdict {
  check: string;
  state: 'ok' | 'failed' | 'unknown';
  detail: string;
}

export interface HealthResult {
  exitCode: number | null;
  stdout?: string;
  stderr?: string;
}

export interface LaunchOptions {
  /** Seed task for agents that take one. */
  task?: string;
  /** Conversation id to resume. */
  resumeId?: string;
  /** Only for agents whose manifest documents the flag. */
  alwaysApprove?: boolean;
}

export interface AgentAdapter {
  id: AgentId;
  record: AgentRecord;
  lifecycle: AgentLibraryRecord['lifecycle'];
  installPlan(os: OsId): InstallPlan;
  versionCheck(os: OsId): PlanStep | null;
  runtimeRequirements(os: OsId): AgentLibraryRecord['requirements'][OsId];
  authPlan(os: OsId): AuthPlan;
  launchPlan(os: OsId, mode: DisplayMode, options?: LaunchOptions): LaunchPlan;
  modeSupport(mode: DisplayMode): ModeSupport;
  environment(os: OsId): Record<string, string>;
  resumePlan(os: OsId, resumeId?: string): PlanStep | null;
  stopPlan(os: OsId): AgentLibraryRecord['stop'];
  healthChecks(os: OsId): HealthCheck[];
  judgeHealth(check: HealthCheck, result: HealthResult): HealthVerdict;
  redact(text: string): string;
  /** The newest passing test log entry that backs the current status. */
  lastEvidence(): AgentTestLogEntry | null;
}

const NO_LAUNCH = 'No launch command is recorded for this agent on this operating system.';

function applyRules(text: string, rules: RedactionRule[]): string {
  let out = text;
  for (const rule of rules) {
    out = out.replace(new RegExp(rule.pattern, rule.ignoreCase ? 'gi' : 'g'), rule.replacement);
  }
  return out;
}

export function createAdapter(id: AgentId): AgentAdapter {
  const record = agentRecord(id);
  const library = AGENT_LIBRARY[id];

  const adapter: AgentAdapter = {
    id,
    record,
    lifecycle: library.lifecycle,

    installPlan(os) {
      const spec = record.install[os];
      if (!spec) {
        return { available: false, reason: `No trusted automated install for ${id} on ${os}.`, steps: [] };
      }
      const steps: PlanStep[] = [{ command: spec.command, args: spec.args, note: spec.note }];
      if (spec.verifyArgs) steps.push({ command: record.binary, args: spec.verifyArgs, note: 'Confirms the binary is on PATH.' });
      return { available: true, reason: 'Official install method recorded in the manifest.', steps };
    },

    versionCheck(os) {
      const spec = record.install[os];
      const args = spec?.verifyArgs ?? ['--version'];
      if (!spec) return null;
      // Pinned bundled adapters verify via their exact native runtime, never a PATH binary.
      if (spec.command === 'node' && spec.args[0] === 'agent-runtime.mjs' && spec.args[1] === 'install' && spec.args[2] === id && spec.args[3] === '--experimental') {
        return { command: 'node', args: ['agent-runtime.mjs','check',id,'--experimental'] };
      }
      return { command: record.binary, args };
    },

    runtimeRequirements(os) {
      return library.requirements[os];
    },

    authPlan(os) {
      const launch = record.launch[os];
      return {
        command: launch && launch.loginArgs ? launch.command : null,
        args: launch?.loginArgs ?? [],
        requiresUserLogin: record.auth.requiresUserLogin,
        note: record.auth.note ?? record.auth.label,
      };
    },

    launchPlan(os, mode, options = {}) {
      const launch = record.launch[os];
      if (!launch) {
        return { available: false, reason: NO_LAUNCH, mode, command: null, args: [] };
      }
      const support = adapter.modeSupport(mode);
      if (support === 'unsupported') {
        return {
          available: false,
          reason: `${record.name} has no ${mode} mode recorded, so the app will not offer it.`,
          mode,
          command: null,
          args: [],
        };
      }
      const pinnedStartup = mode === 'terminal' && launch.command === 'node' && launch.args[0] === 'agent-runtime.mjs' && launch.args[1] === 'launch' && launch.args[2] === id && launch.args[3] === '--experimental';
      const base = { available: true, reason: support === 'verified' ? 'This mode has been exercised.' : pinnedStartup ? 'Pinned native startup tested; provider authentication and inference not verified.' : 'Documented but not yet exercised in Agent Hub.', mode };
      switch (mode) {
        case 'terminal':
          return { ...base, command: launch.command, args: [...launch.args, ...(options.alwaysApprove && id === 'openhands' ? ['--always-approve'] : [])] };
        case 'acp':
          return { ...base, command: launch.command, args: ['acp'] };
        case 'headless':
          if (!options.task) return { available: false, reason: 'Headless mode needs a task.', mode, command: null, args: [] };
          return { ...base, command: launch.command, args: ['--headless', '-t', options.task] };
        case 'web':
          return { ...base, command: launch.command, args: ['web'] };
        case 'app_server':
          return { ...base, command: launch.command, args: ['serve'] };
        default:
          return { available: false, reason: `Unknown display mode ${String(mode)}.`, mode, command: null, args: [] };
      }
    },

    modeSupport(mode) {
      if (!record.displayModes.includes(mode)) return 'unsupported';
      const verified = VERIFIED_MODES[id] ?? [];
      if (verified.includes(mode)) return 'verified';
      const interaction = library.interaction;
      const exists =
        (mode === 'terminal' && interaction.terminal) ||
        (mode === 'web' && interaction.webUi) ||
        (mode === 'acp' && interaction.acp) ||
        (mode === 'headless' && interaction.headless) ||
        (mode === 'app_server' && interaction.appServer);
      return exists ? 'documented' : 'unsupported';
    },

    environment() {
      // Nothing agent-specific is injected by default: a variable the agent did
      // not ask for could change what it does. Only the PTY settings the bridge
      // itself relies on.
      return { NO_COLOR: '1', TERM: 'xterm-256color' };
    },

    resumePlan(os, resumeId) {
      if (!library.resume.supported) return null;
      if (!record.launch[os]) return null;
      if (!resumeId) {
        return library.resume.listCommand ? { command: library.resume.listCommand[0], args: library.resume.listCommand.slice(1) } : null;
      }
      if (!library.resume.resumeCommand) return null;
      const [command, ...rest] = library.resume.resumeCommand;
      return { command, args: rest.map((part) => part.replace('{id}', resumeId)) };
    },

    stopPlan() {
      return library.stop;
    },

    healthChecks(os) {
      return library.health[os];
    },

    judgeHealth(check, result) {
      const stdout = result.stdout ?? '';
      const stderr = result.stderr ?? '';
      if (check.judge === 'exit-code') {
        if (result.exitCode === null) return { check: check.name, state: 'unknown', detail: 'The command did not report an exit code.' };
        return result.exitCode === 0
          ? { check: check.name, state: 'ok', detail: check.passMeaning }
          : { check: check.name, state: 'failed', detail: check.failMeaning };
      }
      const pattern = new RegExp(check.pattern ?? '', 'm');
      const hit = pattern.test(stdout) || pattern.test(stderr);
      if (check.judge === 'stdout-contains') {
        return hit
          ? { check: check.name, state: 'ok', detail: check.passMeaning }
          : { check: check.name, state: 'failed', detail: check.failMeaning };
      }
      return hit
        ? { check: check.name, state: 'failed', detail: check.failMeaning }
        : { check: check.name, state: 'ok', detail: check.passMeaning };
    },

    redact(text) {
      return applyRules(text, library.redaction);
    },

    lastEvidence() {
      const passed = library.testLog.filter((entry) => entry.result === 'passed');
      if (passed.length === 0) return null;
      return passed.reduce((newest, entry) => (entry.at >= newest.at ? entry : newest));
    },
  };

  return adapter;
}

const cache = new Map<AgentId, AgentAdapter>();

export function adapterFor(id: AgentId): AgentAdapter {
  const existing = cache.get(id);
  if (existing) return existing;
  const adapter = createAdapter(id);
  cache.set(id, adapter);
  return adapter;
}

/** Every adapter, in catalogue order. */
export function allAdapters(): AgentAdapter[] {
  return Object.keys(AGENTS).map((id) => adapterFor(id as AgentId));
}

/**
 * Whether a launch may be offered for this agent on this environment.
 *
 * The environment has to be one the agent supports, the environment has to be
 * one that can actually run something, and the agent has to have earned a
 * status that permits offering it.
 */
export function launchEligibility(
  agentId: AgentId,
  os: OsId,
  environment: { id: string; status: string; compatibleAgents: string[] } | null,
): { eligible: boolean; reason: string } {
  const adapter = adapterFor(agentId);
  const offers = lifecycleOffers(adapter.lifecycle);
  if (!offers.offers) return { eligible: false, reason: offers.reason };
  if (!adapter.record.install[os] || !adapter.record.launch[os]) {
    return { eligible: false, reason: `No install or launch path for ${agentId} on ${os}.` };
  }
  if (!environment) {
    return { eligible: true, reason: 'No environment chosen yet; the OS default applies.' };
  }
  if (environment.status === 'unavailable') {
    return { eligible: false, reason: `The ${environment.id} environment is unavailable.` };
  }
  if (!environment.compatibleAgents.includes(agentId)) {
    return { eligible: false, reason: `${agentId} is not offered on ${environment.id}.` };
  }
  return { eligible: true, reason: 'Agent status and environment both allow a launch.' };
}

/** Redaction for anything that is not agent output: logs, URLs, error text. */
export function redactGeneric(text: string): string {
  return applyRules(text, BASE_REDACTION_RULES);
}
