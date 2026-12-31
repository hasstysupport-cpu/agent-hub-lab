/**
 * The catalogue package: data, filters and the numbers the audit reports.
 *
 * Kept separate from the execution registry on purpose. The registry answers
 * "can this launch here"; the catalogue answers "what exists, where is its real
 * logo, and what is its official source". A catalogue item links to the registry
 * through `registryAgentId` when both describe the same product.
 */
import { AGENT_CATALOG } from './agents';
import { ENVIRONMENT_CATALOG } from './environments';
import type { AgentCatalogItem, CatalogCategory, EnvironmentCatalogItem, EnvironmentCategory } from './types';

export * from './types';
export { AGENT_CATALOG, AGENT_CATALOG_IDS } from './agents';
export { ENVIRONMENT_CATALOG, ENVIRONMENT_CATALOG_IDS } from './environments';

export const AGENT_CATEGORIES: { id: CatalogCategory; label: string }[] = [
  { id: 'cli', label: 'CLI / TUI' },
  { id: 'ide', label: 'IDE / Desktop' },
  { id: 'cloud', label: 'Cloud agents' },
  { id: 'review', label: 'Code review' },
  { id: 'platform', label: 'Platforms' },
  { id: 'legacy', label: 'Legacy / Archived' },
];

export const ENVIRONMENT_CATEGORIES: { id: EnvironmentCategory; label: string }[] = [
  { id: 'native-runner', label: 'Native runners' },
  { id: 'linux-distribution', label: 'Linux distributions' },
  { id: 'windows', label: 'Windows' },
  { id: 'macos', label: 'macOS' },
  { id: 'bsd', label: 'BSD' },
  { id: 'container', label: 'Containers' },
  { id: 'virtual-machine', label: 'Virtual machines' },
  { id: 'mobile-emulator', label: 'Emulators and simulators' },
  { id: 'runtime', label: 'Runtimes' },
  { id: 'other', label: 'Other' },
];

/** Products that are not archived, legacy or unavailable: the default filter. */
export function activeAgents(): AgentCatalogItem[] {
  return AGENT_CATALOG.filter((item) => !['archived', 'legacy', 'unavailable'].includes(item.status));
}

export function agentsInCategory(category: CatalogCategory): AgentCatalogItem[] {
  return AGENT_CATALOG.filter((item) => item.category === category);
}

export function searchAgents(query: string): AgentCatalogItem[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return AGENT_CATALOG;
  return AGENT_CATALOG.filter(
    (item) => item.name.toLowerCase().includes(needle) || item.vendor.toLowerCase().includes(needle),
  );
}

export function environmentsInCategory(category: EnvironmentCategory): EnvironmentCatalogItem[] {
  return ENVIRONMENT_CATALOG.filter((item) => item.category === category);
}

/** Environments a session can actually be started on today. */
export function dispatchableEnvironments(): EnvironmentCatalogItem[] {
  return ENVIRONMENT_CATALOG.filter((item) => item.available && item.runnerLabels.length > 0);
}

/** Catalogue items with no bundled mark, which the UI must show as name-only. */
export function missingAgentLogos(): AgentCatalogItem[] {
  return AGENT_CATALOG.filter((item) => item.logo.logoId === null);
}

export function missingEnvironmentLogos(): EnvironmentCatalogItem[] {
  return ENVIRONMENT_CATALOG.filter((item) => item.logo.logoId === null);
}

export interface CatalogStats {
  agents: number;
  agentsActive: number;
  agentsLegacy: number;
  agentsCloud: number;
  agentsWithLogo: number;
  agentsMissingLogo: number;
  environments: number;
  environmentsNative: number;
  environmentsContainer: number;
  environmentsUnavailable: number;
  environmentsWithLogo: number;
  environmentsMissingLogo: number;
}

export function catalogStats(): CatalogStats {
  const byCategory = (category: CatalogCategory) => AGENT_CATALOG.filter((item) => item.category === category).length;
  return {
    agents: AGENT_CATALOG.length,
    agentsActive: activeAgents().length,
    agentsLegacy: byCategory('legacy'),
    agentsCloud: byCategory('cloud'),
    agentsWithLogo: AGENT_CATALOG.filter((item) => item.logo.logoId !== null).length,
    agentsMissingLogo: missingAgentLogos().length,
    environments: ENVIRONMENT_CATALOG.length,
    environmentsNative: ENVIRONMENT_CATALOG.filter((item) => item.runnerLabels.length > 0).length,
    environmentsContainer: ENVIRONMENT_CATALOG.filter((item) => item.runtimeKind === 'container').length,
    environmentsUnavailable: ENVIRONMENT_CATALOG.filter((item) => !item.available).length,
    environmentsWithLogo: ENVIRONMENT_CATALOG.filter((item) => item.logo.logoId !== null).length,
    environmentsMissingLogo: missingEnvironmentLogos().length,
  };
}
