/**
 * Compatibility engine and dispatch validation.
 *
 * The app asks this before it offers an OS for an agent, and the runner
 * workflows refuse anything that is not allowlisted here.
 */
import { AGENTS, AGENT_IDS } from './agents';
import { ALLOWED_RUNNER_LABELS, OS_IDS, RUNNER_PROFILES, isOsId, workflowFileForOs } from './os';
import type { AgentId, AgentManifest, CompatibilityResult, OsId } from './types';

export function isAgentId(value: string): value is AgentId {
  return (AGENT_IDS as string[]).includes(value);
}

export function agentManifest(id: AgentId): AgentManifest {
  return AGENTS[id];
}

/** Whether the app may offer this agent on this OS, and why. */
export function compatibility(agentId: AgentId, os: OsId): CompatibilityResult {
  const agent = AGENTS[agentId];
  const support = agent.osSupport[os];
  const supported = support.status !== 'coming_soon' && Boolean(agent.install[os]) && Boolean(agent.launch[os]);
  const install = agent.install[os];
  const pinnedStartup = install?.command === 'node' && install.args[0] === 'agent-runtime.mjs' && install.args[1] === 'install' && install.args[2] === agentId && install.args[3] === '--experimental';
  return {
    agentId,
    os,
    supported,
    status: support.status,
    reason: supported
      ? support.status === 'available'
        ? 'Ready on this operating system.'
        : pinnedStartup ? 'Pinned Linux native startup tested; experimental opt-in, provider authentication and inference not verified.' : 'Installable, but this combination has not been smoke-tested yet.'
      : 'This agent has no trusted automated install on this operating system yet.',
    note: support.note,
  };
}

/** OS options for a chosen agent: only the ones it can actually run on. */
export function compatibleOsList(agentId: AgentId): OsId[] {
  return OS_IDS.filter((os) => compatibility(agentId, os).supported);
}

/** Agents that can run on a chosen OS. */
export function agentsForOs(os: OsId): AgentManifest[] {
  return AGENT_IDS.map((id) => AGENTS[id]).filter((a) => compatibility(a.id, os).supported);
}

export interface MatrixCell extends CompatibilityResult {
  runnerLabel: string;
  workflowFile: string;
}

/** The full agent x OS matrix, for the compatibility screen and the tests. */
export function compatibilityMatrix(): MatrixCell[] {
  const cells: MatrixCell[] = [];
  for (const agentId of AGENT_IDS) {
    for (const os of OS_IDS) {
      cells.push({
        ...compatibility(agentId, os),
        runnerLabel: RUNNER_PROFILES[os].label,
        workflowFile: workflowFileForOs(os),
      });
    }
  }
  return cells;
}

export interface DispatchInput {
  session_id: string;
  gateway_url: string;
  agent_id: string;
  os: string;
  mode?: string;
}

export interface DispatchValidation {
  ok: boolean;
  errors: string[];
  normalized?: {
    session_id: string;
    gateway_url: string;
    agent_id: AgentId;
    os: OsId;
    mode: 'codex' | 'bash';
  };
}

const SESSION_ID_RE = /^[A-Za-z0-9_-]{8,64}$/;
const GATEWAY_URL_RE = /^wss?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?(\/[A-Za-z0-9._~\-/]*)?$/;

/**
 * Validate what a dispatch is allowed to ask for. Anything outside the
 * allowlists is rejected, so a workflow can never be pointed at an arbitrary
 * runner or an unknown agent.
 */
export function validateDispatch(input: DispatchInput): DispatchValidation {
  const errors: string[] = [];
  const sessionId = String(input.session_id || '');
  const gatewayUrl = String(input.gateway_url || '');
  const agentId = String(input.agent_id || '');
  const os = String(input.os || '');
  const mode = String(input.mode || 'codex');

  if (!SESSION_ID_RE.test(sessionId)) errors.push('session_id must be 8-64 chars of [A-Za-z0-9_-].');
  if (!GATEWAY_URL_RE.test(gatewayUrl)) errors.push('gateway_url must be a ws:// or wss:// URL.');
  if (!isAgentId(agentId)) errors.push(`agent_id must be one of: ${AGENT_IDS.join(', ')}.`);
  if (!isOsId(os)) errors.push(`os must be one of: ${OS_IDS.join(', ')}.`);
  if (mode !== 'codex' && mode !== 'bash') errors.push("mode must be 'codex' or 'bash'.");

  if (errors.length === 0 && isAgentId(agentId) && isOsId(os)) {
    const compat = compatibility(agentId, os);
    if (!compat.supported) errors.push(`agent ${agentId} is not supported on ${os}.`);
  }

  if (errors.length > 0) return { ok: false, errors };
  return {
    ok: true,
    errors: [],
    normalized: {
      session_id: sessionId,
      gateway_url: gatewayUrl,
      agent_id: agentId as AgentId,
      os: os as OsId,
      mode: mode as 'codex' | 'bash',
    },
  };
}

/** Labels a workflow may use. Exported so the generator and tests share one list. */
export function allowedRunnerLabels(): string[] {
  return [...ALLOWED_RUNNER_LABELS];
}
