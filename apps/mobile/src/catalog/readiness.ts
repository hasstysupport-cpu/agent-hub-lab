import type { AgentCatalogItem } from '@agenthub/catalog';
import { AGENTS, AGENT_IDS, AGENT_LIBRARY, VERIFIED_MODES } from '@agenthub/agent-registry';
import type { AgentId, DisplayMode } from '@agenthub/agent-registry';
import { catalogIdForAgent, isMobileAgentId, readSelectedAgent, type MobileAgentId } from './mobile-launch';
import { AGENT_CATALOG } from '@agenthub/catalog';

/** Evidence about a product is not the same thing as a route wired into this app. */
export type Evidence = 'proven' | 'experimental' | 'unsupported';
export type EvidenceFilter = 'all' | 'ready' | Evidence;
export type ToolFilter = 'all' | 'cli' | 'ide' | 'cloud' | 'other' | 'legacy';
export interface Readiness {
  evidence: Evidence;
  provenModes: DisplayMode[];
  launchHere: boolean;
  /** Exact workflow mode, present only when this app has a matching dispatch route. */
  mode?: MobileAgentId;
  reason: 'codex' | 'connected-experimental' | 'verified-unwired' | 'needs-testing' | 'catalog-only' | 'retired' | 'unsupported';
}

export function agentReadiness(item: AgentCatalogItem): Readiness {
  const id = AGENT_IDS.find((entry: AgentId) => entry === item.registryAgentId);
  if (item.status === 'archived' || item.status === 'legacy' || item.status === 'unavailable') {
    return { evidence: 'unsupported', provenModes: [], launchHere: false, reason: 'retired' };
  }
  if (!id) return { evidence: 'unsupported', provenModes: [], launchHere: false, reason: 'catalog-only' };
  const manifest = AGENTS[id];
  const record = AGENT_LIBRARY[id];
  if (record.lifecycle === 'unsupported' || !manifest.install.linux || !manifest.launch.linux) {
    return { evidence: 'unsupported', provenModes: [], launchHere: false, reason: 'unsupported' };
  }
  const modes = (VERIFIED_MODES[id] ?? []).filter((mode) => manifest.displayModes.includes(mode));
  // Allow only named IDs with a matching, non-retired catalogue record and a Linux native terminal manifest.
  // Startup capability is not proof of provider authentication or inference.
  const connected = isMobileAgentId(id) && catalogIdForAgent(id) === item.id &&
    manifest.osSupport.linux.status !== 'coming_soon' && manifest.displayModes.includes('terminal');
  if (connected && id === 'codex' && manifest.osSupport.linux.status === 'available' && modes.includes('terminal')) {
    return { evidence: 'proven', provenModes: modes, launchHere: true, mode: id, reason: 'codex' };
  }
  if (connected && id !== 'codex') return { evidence: 'experimental', provenModes: modes, launchHere: true, mode: id, reason: 'connected-experimental' };
  if (modes.length > 0) return { evidence: 'proven', provenModes: modes, launchHere: false, reason: 'verified-unwired' };
  return { evidence: 'experimental', provenModes: [], launchHere: false, reason: 'needs-testing' };
}

export function matchesTool(item: AgentCatalogItem, filter: ToolFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'legacy') return item.category === 'legacy' || item.status === 'legacy' || item.status === 'archived';
  if (filter === 'cli') return item.surfaces.includes('cli') || item.surfaces.includes('tui') || item.category === 'cli';
  if (filter === 'ide') return item.surfaces.includes('ide-extension') || item.surfaces.includes('desktop-app') || item.category === 'ide';
  if (filter === 'cloud') return item.surfaces.includes('cloud-agent') || item.category === 'cloud';
  return item.category === 'review' || item.category === 'platform';
}

export function filterTools(items: AgentCatalogItem[], filter: ToolFilter, evidence: EvidenceFilter, query: string): AgentCatalogItem[] {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    if (!matchesTool(item, filter)) return false;
    const verdict = agentReadiness(item);
    if (evidence === 'ready' && !verdict.launchHere) return false;
    if (evidence !== 'all' && evidence !== 'ready' && verdict.evidence !== evidence) return false;
    const searchable = [item.name, item.vendor, item.id, item.shortDescription, item.category, ...item.surfaces].join(' ').toLowerCase();
    return words.every((word) => searchable.includes(word));
  }).sort((a, b) => Number(agentReadiness(b).launchHere) - Number(agentReadiness(a).launchHere));
}

/** A caller must pass the exact picked catalog record, not merely a provider name. */
export function taskRouteFor(item: AgentCatalogItem, repo: string, ref: string) {
  const verdict = agentReadiness(item);
  if (!verdict.launchHere || !verdict.mode || !repo.trim() || !ref.trim()) return null;
  return { pathname: '/task-config' as const, params: { repo, ref, agentId: verdict.mode } };
}

/** Validate a selected ID against the actual catalog/registry before any workflow operation. */
export function launchableAgent(value: unknown): AgentCatalogItem | null {
  const id = readSelectedAgent(value);
  if (!id) return null;
  const item = AGENT_CATALOG.find(entry => entry.id === catalogIdForAgent(id));
  return item && agentReadiness(item).mode === id ? item : null;
}
