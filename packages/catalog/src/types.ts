/**
 * Catalogue types (catalogue prompt §7).
 *
 * The catalogue is a directory of real products and real environments. It is not
 * a promise that any of them runs: `status` says what has been established, and
 * `registryAgentId` points at the execution registry when the item is an agent
 * Agent Hub can actually launch.
 */

export type CatalogStatus =
  | 'verified'
  | 'candidate'
  | 'needs_auth'
  | 'needs_configuration'
  | 'experimental'
  | 'legacy'
  | 'archived'
  | 'unavailable'
  | 'not_tested';

export type ProductSurface =
  | 'cli'
  | 'tui'
  | 'ide-extension'
  | 'desktop-app'
  | 'web-app'
  | 'cloud-agent'
  | 'api'
  | 'sdk'
  | 'review-bot'
  | 'agent-platform';

export type RuntimeKind =
  | 'github-hosted-runner'
  | 'container'
  | 'vm'
  | 'emulator'
  | 'simulator'
  | 'wsl'
  | 'external-cloud'
  | 'self-hosted'
  | 'catalog-only';

export type CatalogCategory = 'cli' | 'ide' | 'cloud' | 'review' | 'platform' | 'legacy';

export type EnvironmentCategory =
  | 'native-runner'
  | 'linux-distribution'
  | 'windows'
  | 'macos'
  | 'bsd'
  | 'container'
  | 'virtual-machine'
  | 'mobile-emulator'
  | 'runtime'
  | 'other';

export interface CatalogImage {
  /** Catalogue id of the bundled mark, or null when none could be sourced. */
  logoId: string | null;
  /** Where it came from, for the audit. Empty when nothing was sourced. */
  sourceUrl: string;
  sourceKind: string;
  usageNote: string;
}

export interface AgentCatalogItem {
  id: string;
  name: string;
  vendor: string;
  category: CatalogCategory;
  shortDescription: string;
  officialWebsite: string;
  officialDocumentation?: string;
  officialRepository?: string;
  logo: CatalogImage;
  surfaces: ProductSurface[];
  runtimes: RuntimeKind[];
  status: CatalogStatus;
  /** Present when Agent Hub's execution registry also knows this agent. */
  registryAgentId?: string;
  requiresAccount: boolean;
  licensingNote?: string;
  limitations: string[];
  sources: string[];
}

export interface EnvironmentCatalogItem {
  id: string;
  name: string;
  category: EnvironmentCategory;
  family: string;
  version?: string;
  architectures: string[];
  runtimeKind: RuntimeKind;
  provider: string;
  logo: CatalogImage;
  runnerLabels: string[];
  baseImage?: string;
  available: boolean;
  status: CatalogStatus;
  costNote?: string;
  officialWebsite: string;
  limitations: string[];
  sources: string[];
}
