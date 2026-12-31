/** Trusted host metadata. Never derive this from a selected catalogue entry,
 * user-provided hostname, runner.connected payload, or displayed OS label.
 * The gateway's distinct authorized host enrollment is not implemented yet.
 */
export type HostProvider = 'unknown' | 'github-actions' | 'authorized-self-hosted';
export type HostPlatform = 'unknown' | 'linux' | 'windows' | 'macos' | 'other';
export type GraphicalHostPlatform = 'windows' | 'macos' | 'other';
export interface HostMetadata {
  provider: HostProvider;
  platform: HostPlatform;
}
export const UNKNOWN_HOST: HostMetadata = {provider:'unknown',platform:'unknown'};
/** OIDC proves the Actions job identity, not an arbitrary machine's OS/desktop
 * ownership. This route never authorizes graphical desktop, including self-hosted Actions.
 */
export const ACTIONS_HOST: HostMetadata = {provider:'github-actions',platform:'unknown'};

export function isEligibleGraphicalHost(value: unknown): value is {provider:'authorized-self-hosted';platform:GraphicalHostPlatform} {
  if (!value || typeof value !== 'object') return false;
  const host = value as Record<string, unknown>;
  return host.provider === 'authorized-self-hosted' &&
    (host.platform === 'windows' || host.platform === 'macos' || host.platform === 'other');
}
