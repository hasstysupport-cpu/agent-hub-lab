import type { AgentCatalogItem } from '@agenthub/catalog';
import { agentReadiness, launchableAgent, taskRouteFor } from './readiness';
import { isMobileAgentId, type MobileAgentId } from './mobile-launch';

/** Explicit intent only. A missing/invalid route param must not quietly pick Codex. */
export function explicitLaunchAgent(value: unknown): MobileAgentId | undefined {
  return isMobileAgentId(value) && launchableAgent(value) ? value : undefined;
}
export function projectSetupRoute(value?: unknown) {
  const agentId = explicitLaunchAgent(value);
  return { pathname: '/(tabs)/projects' as const, params: agentId ? { agentId } : {} };
}
export function loginForLaunch(value?: unknown) {
  const agentId = explicitLaunchAgent(value);
  return { pathname: '/login' as const, params: agentId ? { agentId } : {} };
}
export function connectingForLaunch(login: string, value?: unknown) {
  const agentId = explicitLaunchAgent(value);
  return { pathname: '/connecting' as const, params: { login, ...(agentId ? { agentId } : {}) } };
}
/** A button only opens the next setup screen; it never installs or dispatches. */
export function catalogSetupRoute(item: AgentCatalogItem, repo = '', ref = '') {
  const verdict = agentReadiness(item);
  if (!verdict.launchHere || !verdict.mode) return null;
  const validRepo = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo);
  return (validRepo && taskRouteFor(item, repo, ref)) || projectSetupRoute(verdict.mode);
}
/** For project navigation and repository changes, preserve validated mode only. */
export function selectionParams(value?: unknown) {
  const agentId = explicitLaunchAgent(value);
  return agentId ? { agentId } : {};
}
