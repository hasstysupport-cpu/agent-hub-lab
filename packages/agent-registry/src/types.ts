/**
 * Shared types for the Agent Hub agent registry.
 *
 * The registry is the single source of truth for what an agent is, how it is
 * installed and launched on each operating system, how it authenticates, and how
 * honestly ready it is. The mobile app, the runner workflows and the bridge all
 * read from it, so a new agent is added in one place.
 */

export type OsId = 'linux' | 'windows' | 'macos';

export type Arch = 'x64' | 'arm64';

export type AgentId =
  | 'codex'
  | 'claude'
  | 'gemini'
  | 'copilot'
  | 'opencode'
  | 'cline'
  | 'aider'
  | 'goose'
  | 'pi'
  | 'openhands'
  | 'continue-cli'
  | 'qwen'
  | 'crush'
  | 'cursor'
  | 'amp'
  | 'droid'
  | 'junie'
  | 'amazon-q'
  | 'kiro'
  | 'auggie'
  | 'plandex'
  | 'kilo'
  | 'roo'
  | 'qoder'
  | 'codebuff'
  | 'gpt-engineer'
  | 'cody'
  | 'tabby'
  | 'warp'
  | 'zed';

/**
 * `available`   - install and launch are known-good and were exercised
 * `experimental`- the commands are real but the path has not been smoke-tested
 * `coming_soon` - no trusted automated install yet; the app must not offer it
 */
export type AgentStatus = 'available' | 'experimental' | 'coming_soon';

export type DisplayMode = 'terminal' | 'acp' | 'app_server' | 'web' | 'headless';

export type AuthMethodKind =
  | 'provider_device_login'
  | 'account_login'
  | 'github_account'
  | 'api_key'
  | 'provider_choice';

export interface AuthMethod {
  kind: AuthMethodKind;
  /** Short label for the UI, e.g. "ChatGPT account". */
  label: string;
  /** True when the user must complete a login themselves inside the session. */
  requiresUserLogin: boolean;
  note?: string;
}

export interface InstallSpec {
  command: string;
  args: string[];
  /** Args that prove the binary is on PATH after install, e.g. ['--version']. */
  verifyArgs?: string[];
  note?: string;
}

export interface LaunchSpec {
  command: string;
  args: string[];
  /** Command that starts the provider login when it is a separate step. */
  loginArgs?: string[];
  /** Args that report whether the agent is already logged in. */
  loginStatusArgs?: string[];
  note?: string;
}

export interface AgentOsSupport {
  status: AgentStatus;
  note?: string;
}

export interface AgentManifest {
  id: AgentId;
  name: string;
  vendor: string;
  description: string;
  website: string;
  repository: string;
  /** Executable the install step puts on PATH. */
  binary: string;
  /** Per-OS support verdict. Every OS key is present so the UI can show all three. */
  osSupport: Record<OsId, AgentOsSupport>;
  install: Partial<Record<OsId, InstallSpec>>;
  launch: Partial<Record<OsId, LaunchSpec>>;
  auth: AuthMethod;
  displayModes: DisplayMode[];
  defaultDisplayMode: DisplayMode;
  /** Facts that keep the app from promising more than the agent delivers. */
  limitations: string[];
}

export interface CompatibilityResult {
  agentId: AgentId;
  os: OsId;
  supported: boolean;
  status: AgentStatus;
  reason: string;
  note?: string;
}

/** A pattern applied to captured agent output before it leaves the runner. */
export interface RedactionRule {
  label: string;
  /** JavaScript regex source, applied globally. */
  pattern: string;
  replacement: string;
  /** Applied case-insensitively when true. */
  ignoreCase?: boolean;
}
