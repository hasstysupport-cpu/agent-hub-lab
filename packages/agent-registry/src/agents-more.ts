/**
 * The wider agent catalogue.
 *
 * Every entry here was added because its vendor's own install and run
 * documentation was read on 2026-12-09 and is linked in `sources`. The pinned
 * Amp, Grok Build and Junie Linux adapters have since passed native startup CI;
 * other entries keep their prior evidence status. A product is in this file
 * because it has a real terminal or server interface and a documented install,
 * not because it exists.
 *
 * Three names the user asked about are catalogued as `unsupported` with the
 * reason: Tabby, Warp and Zed are not installable terminal agents.
 */
import type {
  AgentManifest,
  AgentOsSupport,
  AuthMethod,
  DisplayMode,
  InstallSpec,
  LaunchSpec,
  OsId,
} from './types';
import type { AgentId } from './types';
import type { AgentLibraryRecord, EnvVarSpec, HealthCheck, RuntimeRequirement } from './library';
import { BASE_REDACTION_RULES } from './redaction';

/** Compact install spec from an argv. */
const i = (argv: string[], note?: string): InstallSpec => ({
  command: argv[0],
  args: argv.slice(1),
  verifyArgs: ['--version'],
  note,
});

/** Compact launch spec from an argv. */
const l = (argv: string[], extra: Partial<LaunchSpec> = {}): LaunchSpec => ({
  command: argv[0],
  args: argv.slice(1),
  ...extra,
});

interface Facts {
  id: AgentId;
  name: string;
  vendor: string;
  description: string;
  website: string;
  repository: string;
  binary: string;
  install: Partial<Record<OsId, InstallSpec>>;
  launch: Partial<Record<OsId, LaunchSpec>>;
  auth: AuthMethod;
  displayModes: DisplayMode[];
  defaultDisplayMode: DisplayMode;
  limitations: string[];
  /** Lifecycle this entry has earned. */
  lifecycle: AgentLibraryRecord['lifecycle'];
  lifecycleNote: string;
  /** Native startup only, not authentication or inference. */
  pinnedStartup?: { version: string; observation: string };
  /** What was read, and what it said. */
  evidence: string;
  requirements: Partial<Record<OsId, RuntimeRequirement[]>>;
  env: EnvVarSpec[];
  interaction: AgentLibraryRecord['interaction'];
  resume: AgentLibraryRecord['resume'];
  healthCommand: string[];
  cost: string;
  sources: string[];
}

const node20 = (sourceUrl: string): RuntimeRequirement => ({
  kind: 'node',
  name: 'Node.js',
  versionRange: '>=20',
  required: true,
  note: 'Installed from npm, so Node is required.',
  sourceUrl,
});

const envKey = (name: string, purpose: string): EnvVarSpec => ({ name, purpose, required: false, secret: true });

const noResume = (note: string): AgentLibraryRecord['resume'] => ({
  supported: false,
  listCommand: null,
  resumeCommand: null,
  storage: null,
  note,
});

const term = (note: string): AgentLibraryRecord['interaction'] => ({
  terminal: true,
  webUi: false,
  appServer: false,
  acp: false,
  headless: false,
  note,
});

const ptyStop: AgentLibraryRecord['stop'] = {
  signal: 'SIGINT',
  escalateTo: 'SIGTERM',
  note: 'Ctrl+C is written to the PTY; if the process is still alive the bridge terminates its group.',
};

const versionHealth = (binary: string, sourceUrl: string): HealthCheck => ({
  name: 'installed',
  command: [binary, '--version'],
  judge: 'exit-code',
  passMeaning: 'The binary is on PATH and answers.',
  failMeaning: 'The binary is missing or broken.',
  evidence: 'documented',
  sourceUrl,
});

const ubuntu = 'ubuntu-24.04';

const FACTS: Facts[] = [
  {
    id: 'continue-cli',
    name: 'Continue CLI',
    vendor: 'Continue',
    description: 'Terminal coding agent from the Continue project. The command is `cn`.',
    website: 'https://docs.continue.dev/cli/quickstart',
    repository: 'https://github.com/continuedev/continue',
    binary: 'cn',
    install: {
      linux: i(['npm', 'i', '-g', '@continuedev/cli'], 'Node.js 20 or newer. The vendor also ships a curl installer.'),
      macos: i(['npm', 'i', '-g', '@continuedev/cli'], 'Node.js 20 or newer.'),
      windows: i(['npm', 'i', '-g', '@continuedev/cli'], 'Node.js 20 or newer.'),
    },
    launch: { linux: l(['cn']), macos: l(['cn']), windows: l(['cn']) },
    auth: {
      kind: 'provider_choice',
      label: 'Continue account or Anthropic API key',
      requiresUserLogin: true,
      note: 'The vendor quickstart lists a Continue account or an Anthropic API key as the two ways in.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Only the terminal interface was documented in what was read; no ACP or web UI is claimed.'],
    lifecycle: 'documented',
    lifecycleNote: 'Official quickstart and npm entry read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.continue.dev/cli/quickstart (install, verify `cn --version`, requirements) and the npm entry for @continuedev/cli 1.5.47.',
    requirements: { linux: [node20('https://docs.continue.dev/cli/quickstart')], macos: [node20('https://docs.continue.dev/cli/quickstart')], windows: [node20('https://docs.continue.dev/cli/quickstart')] },
    env: [envKey('ANTHROPIC_API_KEY', 'Used when the user chooses the Anthropic key path instead of a Continue account.')],
    interaction: term('Interactive terminal agent.'),
    resume: noResume('Nothing about resuming a session was documented in what was read.'),
    healthCommand: ['cn', '--version'],
    cost: 'Free tool; model usage is billed to the Continue account or the provider key in use.',
    sources: ['https://docs.continue.dev/cli/quickstart', 'https://www.npmjs.com/package/@continuedev/cli'],
  },
  {
    id: 'qwen',
    name: 'Qwen Code',
    vendor: 'Alibaba Qwen',
    description: 'Open-source coding agent for the terminal from the Qwen project.',
    website: 'https://qwenlm.github.io/qwen-code-docs/en/users/quickstart/',
    repository: 'https://github.com/QwenLM/qwen-code',
    binary: 'qwen',
    install: {
      linux: i(['npm', 'i', '-g', '@qwen-code/qwen-code'], 'Node.js required for the npm path; the vendor also publishes install scripts.'),
      macos: i(['npm', 'i', '-g', '@qwen-code/qwen-code'], 'Node.js required for the npm path.'),
      windows: i(['npm', 'i', '-g', '@qwen-code/qwen-code'], 'Node.js required for the npm path.'),
    },
    launch: { linux: l(['qwen']), macos: l(['qwen']), windows: l(['qwen']) },
    auth: {
      kind: 'provider_choice',
      label: 'Qwen account, QwenCloud key or ModelStudio key',
      requiresUserLogin: true,
      note: 'The vendor lists a Qwen Plus/Pro account, a QwenCloud API key or Token Plan, or an Alibaba Cloud ModelStudio key.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Access paths are regional (China and international endpoints); the user has to pick the right one.'],
    lifecycle: 'documented',
    lifecycleNote: 'Quickstart and npm entry read on 2026-12-09. Nothing installed or run.',
    evidence: 'qwenlm.github.io quickstart (prerequisites, install methods) and the npm entry for @qwen-code/qwen-code 0.29.7.',
    requirements: { linux: [node20('https://qwenlm.github.io/qwen-code-docs/en/users/quickstart/')], macos: [node20('https://qwenlm.github.io/qwen-code-docs/en/users/quickstart/')], windows: [node20('https://qwenlm.github.io/qwen-code-docs/en/users/quickstart/')] },
    env: [envKey('OPENAI_API_KEY', 'One of the supported key paths for model access.')],
    interaction: term('Interactive terminal agent.'),
    resume: noResume('Nothing about resuming a session was documented in what was read.'),
    healthCommand: ['qwen', '--version'],
    cost: 'Free tool; model usage is billed through the Qwen or Alibaba Cloud account the user connects.',
    sources: ['https://qwenlm.github.io/qwen-code-docs/en/users/quickstart/', 'https://www.npmjs.com/package/@qwen-code/qwen-code'],
  },
  {
    id: 'crush',
    name: 'Crush',
    vendor: 'Charm',
    description: 'Terminal coding agent that ships as a single binary and installs from npm, Homebrew or a package manager.',
    website: 'https://crush.charm.land/',
    repository: 'https://github.com/charmbracelet/crush',
    binary: 'crush',
    install: {
      linux: i(['npm', 'install', '-g', '@charmland/crush'], 'The vendor lists npm as the anywhere option, plus distro packages.'),
      macos: i(['npm', 'install', '-g', '@charmland/crush'], 'Homebrew is the vendor-preferred macOS route.'),
      windows: i(['npm', 'install', '-g', '@charmland/crush'], 'Winget and Scoop are also documented.'),
    },
    launch: { linux: l(['crush']), macos: l(['crush']), windows: l(['crush']) },
    auth: {
      kind: 'provider_choice',
      label: 'Model provider configured inside the agent',
      requiresUserLogin: true,
      note: 'Crush supports many providers and OpenAI/Anthropic-compatible endpoints; the key is configured in its own settings.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Sessions are per project; nothing about resuming one from outside was documented.'],
    lifecycle: 'documented',
    lifecycleNote: 'Installation and product docs read on 2026-12-09. Nothing installed or run.',
    evidence: 'crush.charm.land installation page (npm, Homebrew, distro packages, Windows package managers) and the repository README.',
    requirements: { linux: [node20('https://crush.charm.land/installation/')], macos: [], windows: [node20('https://crush.charm.land/installation/')] },
    env: [envKey('ANTHROPIC_API_KEY', 'One supported provider key.'), envKey('OPENAI_API_KEY', 'One supported provider key.')],
    interaction: term('Interactive terminal agent with LSP context and MCP support.'),
    resume: noResume('Crush keeps sessions per project, but no resume command was documented in what was read.'),
    healthCommand: ['crush', '--version'],
    cost: 'Free tool; model usage is billed to whichever provider key the user configures.',
    sources: ['https://crush.charm.land/installation/', 'https://github.com/charmbracelet/crush'],
  },
  {
    id: 'cursor',
    name: 'Grok Build CLI (formerly Cursor)',
    vendor: 'SpaceXSI / Grok Build',
    description: 'Unified Grok Build terminal agent. Historical cursor ID and agent alias retained for compatibility.',
    website: 'https://docs.grok.com/build/whats-new',
    repository: 'https://docs.grok.com/build/whats-new',
    binary: 'agent',
    install: { linux: { command: 'node', args: ['agent-runtime.mjs','install','cursor','--experimental'], note: 'Bundled pinned Linux x64 adapter only (trusted bridge directory). No remote shell script.' } },
    launch: { linux: { command: 'node', args: ['agent-runtime.mjs','launch','cursor','--experimental'] } },
    auth: {
      kind: 'account_login',
      label: 'Eligible Grok Build account',
      requiresUserLogin: true,
      note: 'Native account selection; legacy Cursor accounts require 18+/majority, Grok consumer 13–17 requires guardian consent. No eligibility or sign-in inferred.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Unified native CLI startup only; no desktop/headless mode or provider authentication proven in Agent Hub.'],
    lifecycle: 'experimental',
    lifecycleNote: 'Bundled CI 52927095286: pinned Linux x64 2.0.31, install/check and native startup passed; opt-in only, no auth or inference.',
    pinnedStartup: { version: '2.0.31', observation: 'Unified Grok Build native signed-out/login interface opened without input.' },
    evidence: 'Official Grok Build unified CLI announcement, pricing and current account terms; exact pinned runtime native startup CI 52927095286.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [envKey('CURSOR_API_KEY', 'Legacy vendor automation key path; not enabled in Agent Hub replay.')],
    interaction: term('Unified native signed-out/login startup only; provider access and inference untested.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['agent', '--version'],
    cost: 'Limited free core usage for eligible accounts; third-party models may be charged separately.',
    sources: ['https://grok.com/help/account-and-billing/pricing','https://grok.com/news/cursor-is-now-grok-build','https://cursor.com/terms-of-service','https://spacexsi.com/legal/terms-of-service', 'https://cursor.com/docs/cli/installation', 'https://docs.grok.com/build/whats-new'],
  },
  {
    id: 'amp',
    name: 'Amp',
    vendor: 'Amp',
    description: 'Amp agent in the terminal, shipped as a single-file executable.',
    website: 'https://ampcode.com/docs/markdown/cli',
    repository: 'https://ampcode.com/docs/markdown/cli',
    binary: 'amp',
    install: { linux: { command: 'node', args: ['agent-runtime.mjs','install','amp','--experimental'], note: 'Bundled pinned Linux x64 adapter only (trusted bridge directory). No remote shell script.' } },
    launch: { linux: { command: 'node', args: ['agent-runtime.mjs','launch','amp','--experimental'] } },
    auth: {
      kind: 'account_login',
      label: 'Amp account',
      requiresUserLogin: true,
      note: 'Native user sign-in only; account and provider eligibility required. No raw API key entry through replay.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Pinned binary adapter replaces retired npm installer; native sign-in startup only; no provider access or model verification.'],
    lifecycle: 'experimental',
    lifecycleNote: 'Bundled CI 52927095286: pinned Linux x64 0.0.1798689656-g46c18b, install/check and native startup passed; opt-in only, no auth or inference.',
    pinnedStartup: { version: '0.0.1798689656-g46c18b', observation: 'Native Amp sign-in prompt opened without input.' },
    evidence: 'ampcode.com/docs/markdown/cli (install for macOS/Linux/WSL and Windows) and ampcode.com/news/npm-package-changes (npm path retired).',
    requirements: { linux: [], macos: [], windows: [] },
    env: [envKey('AMP_API_KEY', 'Documented vendor key path; not enabled through Agent Hub replay.')],
    interaction: term('Interactive terminal agent; it can run the agent locally, in an orb, or on a connected runner.'),
    resume: noResume('Threads are a vendor feature; no resume command was documented in what was read.'),
    healthCommand: ['amp', '--version'],
    cost: 'Hobby has no monthly fee, but model provider access, Amp credits and tools can incur charges.',
    sources: ['https://ampcode.com/pricing', 'https://ampcode.com/docs/markdown/cli', 'https://ampcode.com/news/npm-package-changes'],
  },
  {
    id: 'droid',
    name: 'Droid CLI',
    vendor: 'Factory',
    description: 'Factory agent in the terminal, with an interactive REPL and a non-interactive `droid exec` mode.',
    website: 'https://docs.factory.com/droid-cli/quickstart.md',
    repository: 'https://docs.factory.com/droid-cli/cli-reference',
    binary: 'droid',
    install: {
      linux: i(['npm', 'install', '-g', '@factory-ai/droid'], 'The vendor lists npm as the cross-platform route and Homebrew for macOS/Linux.'),
      macos: i(['brew', 'install', 'factory-ai/tap/droid'], 'Homebrew tap as documented.'),
      windows: i(['npm', 'install', '-g', '@factory-ai/droid'], 'npm is the documented Windows route.'),
    },
    launch: { linux: l(['droid']), macos: l(['droid']), windows: l(['droid']) },
    auth: {
      kind: 'account_login',
      label: 'Factory account',
      requiresUserLogin: true,
      note: 'The CLI signs in to a Factory account.',
    },
    displayModes: ['terminal', 'headless'],
    defaultDisplayMode: 'terminal',
    limitations: ['`droid exec` is the automation mode; it is documented but has not been exercised here.'],
    lifecycle: 'documented',
    lifecycleNote: 'Quickstart and CLI reference read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.factory.com Droid CLI quickstart and CLI reference (Homebrew, npm, Windows; interactive `droid` and `droid exec`).',
    requirements: { linux: [node20('https://docs.factory.com/droid-cli/cli-reference')], macos: [], windows: [node20('https://docs.factory.com/droid-cli/cli-reference')] },
    env: [envKey('FACTORY_API_KEY', 'Documented key path for automation; not verified here.')],
    interaction: {
      terminal: true,
      webUi: false,
      appServer: false,
      acp: false,
      headless: true,
      note: 'Interactive REPL and non-interactive `droid exec` are both documented.',
    },
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['droid', '--version'],
    cost: 'Billed to the Factory account and its plan.',
    sources: ['https://docs.factory.com/droid-cli/quickstart.md', 'https://docs.factory.com/droid-cli/cli-reference'],
  },
  {
    id: 'junie',
    name: 'Junie CLI',
    vendor: 'JetBrains',
    description: 'JetBrains agent with an interactive terminal interface.',
    website: 'https://junie.jetbrains.com/docs/junie-cli.html',
    repository: 'https://github.com/JetBrains/junie',
    binary: 'junie',
    install: { linux: { command: 'node', args: ['agent-runtime.mjs','install','junie','--experimental'], note: 'Bundled pinned Linux x64 adapter only (trusted bridge directory). No remote shell script.' } },
    launch: { linux: { command: 'node', args: ['agent-runtime.mjs','launch','junie','--experimental'] } },
    auth: {
      kind: 'account_login',
      label: 'JetBrains account',
      requiresUserLogin: true,
      note: 'Native privacy and login options; under-18 requires legal capacity or valid guardian consent, provider terms separate. No choice made in QA.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Pinned official ZIP installed without remote shell; privacy consent is the user choice. Provider authentication and inference untested.'],
    lifecycle: 'experimental',
    lifecycleNote: 'Bundled CI 52927095286: pinned Linux x64 26.12.2 (4327.12), install/check and native startup passed; opt-in only, no auth or inference.',
    pinnedStartup: { version: '26.12.2 (4327.12)', observation: 'Native privacy/anonymous statistics choice opened without input.' },
    evidence: 'junie.jetbrains.com/docs/junie-cli.html (supported OSes, install commands) and the generated install.sh in the JetBrains/junie repository.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: term('Interactive terminal interface for reviewing, writing and modifying code.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['junie', '--version'],
    cost: 'Junie Lite free model for eligible accounts; other models use credits, provider plans or paid key usage.',
    sources: ['https://junie.jetbrains.com/blog/junie-lite/','https://www.jetbrains.com/legal/docs/agreements/jetbrains_account/','https://www.jetbrains.com/legal/docs/terms/jetbrains-ai-platform/', 'https://junie.jetbrains.com/docs/junie-cli.html', 'https://github.com/JetBrains/junie'],
  },
  {
    id: 'amazon-q',
    name: 'Amazon Q Developer CLI',
    vendor: 'AWS',
    description: 'AWS coding agent for the terminal. The binary is `q`.',
    website: 'https://docs.aws.amazon.com/en_us/amazonq/latest/qdeveloper-ug/command-line-chat.html',
    repository: 'https://aws.amazon.com/q/developer/getting-started/',
    binary: 'q',
    install: {
      linux: i(['bash', '-c', 'curl --proto "=https" --tlsv1.2 -sSf https://desktop-release.q.us-east-1.amazonaws.com/latest/q-x86_64-linux.zip -o q.zip && unzip -o q.zip && ./q/install.sh'], 'The vendor publishes per-platform archives; the exact URL differs by architecture.'),
      macos: i(['brew', 'install', '--cask', 'amazon-q'], 'Homebrew cask is the documented macOS route.'),
      windows: i(['powershell', '-NoProfile', '-Command', 'irm https://desktop-release.q.us-east-1.amazonaws.com/latest/q-x86_64-windows.zip -OutFile q.zip'], 'The vendor documents a Windows download and installer.'),
    },
    launch: { linux: l(['q', 'chat']), macos: l(['q', 'chat']), windows: l(['q', 'chat']) },
    auth: {
      kind: 'account_login',
      label: 'AWS Builder ID or IAM Identity Center',
      requiresUserLogin: true,
      note: 'The CLI authenticates against AWS; the vendor documents a login subcommand.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'The install URL embeds a region and an architecture, so the exact command must be re-read from the vendor page per machine rather than copied blindly.',
      'Subscription tiers limit what the CLI can do; that is the vendor\'s rule and not something Agent Hub changes.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'The command-line chat page and the getting-started page read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.aws.amazon.com command-line-chat (`q chat`, `/quit`) and the AWS getting-started page listing macOS, Linux and Windows installs.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [envKey('AWS_ACCESS_KEY_ID', 'Only for the key-based path; the interactive path uses a browser login.'), envKey('AWS_SECRET_ACCESS_KEY', 'Only for the key-based path.')],
    interaction: term('Interactive chat in the terminal via `q chat`.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['q', '--version'],
    cost: 'Billed through AWS, with a free tier and paid tiers the vendor defines.',
    sources: [
      'https://docs.aws.amazon.com/en_us/amazonq/latest/qdeveloper-ug/command-line-chat.html',
      'https://aws.amazon.com/q/developer/getting-started/',
    ],
  },
  {
    id: 'kiro',
    name: 'Kiro CLI',
    vendor: 'AWS',
    description: 'Kiro agent in the terminal. Version 3 and later is a single standalone `kiro-cli` binary.',
    website: 'https://kiro.dev/docs/cli/',
    repository: 'https://kiro.dev/docs/getting-started/installation/',
    binary: 'kiro-cli',
    install: {
      linux: i(['bash', '-c', 'curl -fsSL https://kiro.dev/install.sh | bash'], 'The vendor installation page carries the current per-platform command.'),
      macos: i(['bash', '-c', 'curl -fsSL https://kiro.dev/install.sh | bash'], 'Same page, macOS variant.'),
      windows: i(['powershell', '-NoProfile', '-Command', 'irm https://kiro.dev/install.ps1 | iex'], 'PowerShell variant documented by the vendor.'),
    },
    launch: { linux: l(['kiro-cli']), macos: l(['kiro-cli']), windows: l(['kiro-cli']) },
    auth: {
      kind: 'account_login',
      label: 'Kiro account',
      requiresUserLogin: true,
      note: 'The CLI shares `.kiro` configuration with the Kiro IDE and web app.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Kiro CLI 3.0.0 changed the agent harness and retired the desktop app and shell autocomplete; version matters.',
      'The vendor lists OS minimums per distribution (for example Ubuntu 24+, Debian 13+), which an older image would not meet.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'Installation and CLI pages read on 2026-12-09. Nothing installed or run.',
    evidence: 'kiro.dev installation page (surfaces, system requirements) and kiro.dev/docs/cli (single standalone binary from 3.0.0, shared configuration).',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: term('Interactive terminal agent that shares Steering, hooks, permissions and MCP settings with the IDE.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['kiro-cli', '--version'],
    cost: 'Billed to the Kiro account and its plan.',
    sources: ['https://kiro.dev/docs/cli/', 'https://kiro.dev/docs/getting-started/installation/'],
  },
  {
    id: 'auggie',
    name: 'Auggie CLI',
    vendor: 'Augment Code',
    description: 'Augment agent in the terminal, installed from npm.',
    website: 'https://docs.augmentcode.com/cli/setup-auggie/install-auggie-cli',
    repository: 'https://docs.augmentcode.com/cli/overview',
    binary: 'auggie',
    install: {
      linux: i(['npm', 'install', '-g', '@augmentcode/auggie'], 'Node 20 or later.'),
      macos: i(['npm', 'install', '-g', '@augmentcode/auggie'], 'Node 20 or later.'),
      windows: i(['npm', 'install', '-g', '@augmentcode/auggie'], 'Node 20 or later.'),
    },
    launch: { linux: l(['auggie']), macos: l(['auggie']), windows: l(['auggie']) },
    auth: {
      kind: 'account_login',
      label: 'Augment account',
      requiresUserLogin: true,
      note: 'The CLI signs in to an Augment account.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['The vendor docs read were for the 1.x prerelease line; 0.x behaves differently.'],
    lifecycle: 'documented',
    lifecycleNote: 'Install and overview pages read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.augmentcode.com install page (`npm install -g @augmentcode/auggie`, Node 20+) and the CLI overview (interactive and automation use).',
    requirements: { linux: [node20('https://docs.augmentcode.com/cli/setup-auggie/install-auggie-cli')], macos: [node20('https://docs.augmentcode.com/cli/setup-auggie/install-auggie-cli')], windows: [node20('https://docs.augmentcode.com/cli/setup-auggie/install-auggie-cli')] },
    env: [envKey('AUGMENT_SESSION_AUTH', 'Documented token path for automation; not verified here.')],
    interaction: term('Interactive terminal agent, also usable in automations.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['auggie', '--version'],
    cost: 'Billed to the Augment account.',
    sources: ['https://docs.augmentcode.com/cli/setup-auggie/install-auggie-cli', 'https://docs.augmentcode.com/cli/overview'],
  },
  {
    id: 'plandex',
    name: 'Plandex',
    vendor: 'Plandex',
    description: 'Terminal agent built as a client to a Plandex server, which can be self-hosted or cloud.',
    website: 'https://docs.plandex.ai/install',
    repository: 'https://github.com/plandex-ai/plandex',
    binary: 'plandex',
    install: {
      linux: i(['bash', '-c', 'curl -sL https://plandex.ai/install.sh | bash'], 'Installs the client binary; a server is still needed.'),
      macos: i(['bash', '-c', 'curl -sL https://plandex.ai/install.sh | bash'], 'Same client installer.'),
    },
    launch: { linux: l(['plandex']), macos: l(['plandex']) },
    auth: {
      kind: 'account_login',
      label: 'Plandex Cloud account or self-hosted server',
      requiresUserLogin: true,
      note: 'The client talks to a server; the vendor documents local self-hosting with git, docker and docker-compose.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Client-server architecture: the binary alone is not enough, a server has to exist and be reachable.',
      'Windows is supported only through WSL, so no native Windows entry is offered.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'Install and self-hosting pages read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.plandex.ai/install (quick install, manual binary, Windows via WSL) and the self-hosting local-mode quickstart (git, docker, docker-compose).',
    requirements: {
      linux: [{ kind: 'docker', name: 'Docker and docker-compose', required: false, note: 'Only for the self-hosted server path.', sourceUrl: 'https://docs.plandex.ai/hosting/self-hosting/local-mode-quickstart/' }],
      macos: [],
    },
    env: [envKey('OPENAI_API_KEY', 'One supported model provider key for the server side.')],
    interaction: term('Interactive terminal client.'),
    resume: noResume('The server keeps plans and branches, but no client resume command was documented in what was read.'),
    healthCommand: ['plandex', '--version'],
    cost: 'Free and open source; self-hosting costs whatever the server costs, and Plandex Cloud bills separately.',
    sources: ['https://docs.plandex.ai/install', 'https://docs.plandex.ai/hosting/self-hosting/local-mode-quickstart/'],
  },
  {
    id: 'kilo',
    name: 'Kilo Code CLI',
    vendor: 'Kilo',
    description: 'Kilo agent for the terminal, with an interactive TUI and `kilo run` for one-off tasks.',
    website: 'https://kilo.ai/docs/code-with-ai/platforms/cli',
    repository: 'https://www.npmjs.com/package/@kilocode/cli',
    binary: 'kilo',
    install: {
      linux: i(['npm', 'install', '-g', '@kilocode/cli'], 'Also runnable through npx.'),
      macos: i(['npm', 'install', '-g', '@kilocode/cli'], 'Also runnable through npx.'),
      windows: i(['npm', 'install', '-g', '@kilocode/cli'], 'Also runnable through npx.'),
    },
    launch: { linux: l(['kilo']), macos: l(['kilo']), windows: l(['kilo']) },
    auth: {
      kind: 'provider_choice',
      label: 'Kilo account or provider key',
      requiresUserLogin: true,
      note: 'The vendor advertises many models; the key or account is chosen inside the CLI.',
    },
    displayModes: ['terminal', 'headless'],
    defaultDisplayMode: 'terminal',
    limitations: ['The vendor docs read apply to version 1.0 and later.'],
    lifecycle: 'documented',
    lifecycleNote: 'CLI docs and the npm entry read on 2026-12-09. Nothing installed or run.',
    evidence: 'kilo.ai CLI page and the npm entry for @kilocode/cli 7.8.40 (install, `kilo` TUI, `kilo run "task"`).',
    requirements: { linux: [node20('https://www.npmjs.com/package/@kilocode/cli')], macos: [node20('https://www.npmjs.com/package/@kilocode/cli')], windows: [node20('https://www.npmjs.com/package/@kilocode/cli')] },
    env: [],
    interaction: {
      terminal: true,
      webUi: false,
      appServer: false,
      acp: false,
      headless: true,
      note: 'Interactive TUI and one-off `kilo run "task"` are both documented.',
    },
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['kilo', '--version'],
    cost: 'Free CLI; model usage is billed to the chosen provider or Kilo account.',
    sources: ['https://kilo.ai/docs/code-with-ai/platforms/cli', 'https://www.npmjs.com/package/@kilocode/cli'],
  },
  {
    id: 'roo',
    name: 'Roo Code CLI',
    vendor: 'Roo Code',
    description: 'The Roo Code agent in the terminal, without VS Code.',
    website: 'https://github.com/RooCodeInc/Roo-Code/blob/main/apps/cli/README.md',
    repository: 'https://github.com/RooCodeInc/Roo-Code',
    binary: 'roo',
    install: {
      linux: i(['bash', '-c', 'curl -fsSL https://raw.githubusercontent.com/RooCodeInc/Roo-Code/main/apps/cli/install.sh | sh'], 'The installer defaults to ~/.roo/cli with a symlink in ~/.local/bin.'),
      macos: i(['bash', '-c', 'curl -fsSL https://raw.githubusercontent.com/RooCodeInc/Roo-Code/main/apps/cli/install.sh | sh'], 'Same installer.'),
    },
    launch: { linux: l(['roo']), macos: l(['roo']) },
    auth: {
      kind: 'provider_choice',
      label: 'Provider configured as in the extension',
      requiresUserLogin: true,
      note: 'The CLI runs the extension through a compatibility shim, so it uses the same provider settings.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'The binary name was not confirmed from the vendor README that was read, only the install script and its directories, so the launch command here is unconfirmed.',
      'It runs the VS Code extension through a shim, which is a fragile base.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'The CLI README and install script read on 2026-12-09. Nothing installed or run.',
    evidence: 'apps/cli/README.md (installation, shim architecture) and apps/cli/install.sh (ROO_INSTALL_DIR, ROO_BIN_DIR, ROO_VERSION).',
    requirements: { linux: [node20('https://github.com/RooCodeInc/Roo-Code/blob/main/apps/cli/README.md')], macos: [node20('https://github.com/RooCodeInc/Roo-Code/blob/main/apps/cli/README.md')] },
    env: [],
    interaction: term('Terminal interface running the Roo Code extension through a VS Code API shim.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['roo', '--version'],
    cost: 'Free tool; model usage is billed to the configured provider.',
    sources: ['https://github.com/RooCodeInc/Roo-Code/blob/main/apps/cli/README.md', 'https://github.com/RooCodeInc/Roo-Code/blob/main/apps/cli/install.sh'],
  },
  {
    id: 'qoder',
    name: 'Qoder CLI',
    vendor: 'Qoder',
    description: 'Qoder agent in the terminal, installed from a native standalone script.',
    website: 'https://docs.qoder.com/cli/installation.md',
    repository: 'https://qoder.com/cli',
    binary: 'qoder',
    install: {
      linux: i(['bash', '-c', 'curl -fsSL https://qoder.com/install | bash'], 'The vendor recommends the script; npm is the legacy path.'),
      macos: i(['bash', '-c', 'curl -fsSL https://qoder.com/install | bash'], 'Same script.'),
      windows: i(['powershell', '-NoProfile', '-Command', 'irm https://qoder.com/install.ps1 | iex'], 'PowerShell installer as documented.'),
    },
    launch: { linux: l(['qoder']), macos: l(['qoder']), windows: l(['qoder']) },
    auth: {
      kind: 'account_login',
      label: 'Qoder account',
      requiresUserLogin: true,
      note: 'The CLI signs in to a Qoder account.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Windows on arm64 is documented as unsupported.'],
    lifecycle: 'documented',
    lifecycleNote: 'Installation page read on 2026-12-09. Nothing installed or run.',
    evidence: 'docs.qoder.com/cli/installation.md (requirements, script install, legacy npm) and qoder.com/cli (install commands per platform).',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: term('Interactive terminal agent.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['qoder', '--version'],
    cost: 'Billed to the Qoder account.',
    sources: ['https://docs.qoder.com/cli/installation.md', 'https://qoder.com/cli'],
  },
  {
    id: 'codebuff',
    name: 'Codebuff',
    vendor: 'Codebuff',
    description: 'Terminal coding agent installed from npm.',
    website: 'https://www.codebuff.com/docs/help/quick-start',
    repository: 'https://github.com/CodebuffAI/codebuff',
    binary: 'codebuff',
    install: {
      linux: i(['npm', 'install', '-g', 'codebuff'], 'Node required.'),
      macos: i(['npm', 'install', '-g', 'codebuff'], 'Node required.'),
      windows: i(['npm', 'install', '-g', 'codebuff'], 'Node required.'),
    },
    launch: { linux: l(['codebuff']), macos: l(['codebuff']), windows: l(['codebuff']) },
    auth: {
      kind: 'account_login',
      label: 'Codebuff account',
      requiresUserLogin: true,
      note: 'The vendor documents free, max and plan modes, which implies an account.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['The agent runs commands in the terminal as it sees fit; that is the vendor\'s design and it is not sandboxed by Agent Hub.'],
    lifecycle: 'documented',
    lifecycleNote: 'Quick-start docs and the npm registry entry read on 2026-12-09. Nothing installed or run.',
    evidence: 'codebuff.com quick-start (install, `codebuff`, `/init`) and the npm registry entry for codebuff 1.0.676.',
    requirements: { linux: [node20('https://www.codebuff.com/docs/help/quick-start')], macos: [node20('https://www.codebuff.com/docs/help/quick-start')], windows: [node20('https://www.codebuff.com/docs/help/quick-start')] },
    env: [],
    interaction: term('Interactive terminal agent.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['codebuff', '--version'],
    cost: 'The vendor sells tiers; model usage is part of that plan.',
    sources: ['https://www.codebuff.com/docs/help/quick-start', 'https://registry.npmjs.org/codebuff'],
  },
  {
    id: 'gpt-engineer',
    name: 'gpt-engineer',
    vendor: 'gpt-engineer org',
    description: 'Python tool that builds a project from a prompt, installed with pip.',
    website: 'https://gpt-engineer.readthedocs.io/en/latest/installation.html',
    repository: 'https://github.com/gpt-engineer-org/gpt-engineer',
    binary: 'gpt-engineer',
    install: {
      linux: i(['python', '-m', 'pip', 'install', 'gpt-engineer'], 'Python 3.10 to 3.12 as declared on PyPI.'),
      macos: i(['python', '-m', 'pip', 'install', 'gpt-engineer'], 'Python 3.10 to 3.12.'),
      windows: i(['python', '-m', 'pip', 'install', 'gpt-engineer'], 'Python 3.10 to 3.12.'),
    },
    launch: { linux: l(['gpt-engineer']), macos: l(['gpt-engineer']), windows: l(['gpt-engineer']) },
    auth: {
      kind: 'api_key',
      label: 'OpenAI API key',
      requiresUserLogin: false,
      note: 'Set as an environment variable before running.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Prompt-driven rather than a long-lived interactive session; the "interface" is a run that asks a question and writes files.',
      'The last release on PyPI is 0.3.1 and the project moves slowly; treat it as a historical tool rather than a current agent.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'Read the docs installation page and the PyPI entry on 2026-12-09. Nothing installed or run.',
    evidence: 'gpt-engineer.readthedocs.io installation page (`python -m pip install gpt-engineer`) and PyPI metadata for 0.3.1 (Python <3.13,>=3.10).',
    requirements: {
      linux: [{ kind: 'python', name: 'Python', versionRange: '>=3.10,<3.13', required: true, note: 'Declared by the package.', sourceUrl: 'https://pypi.org/project/gpt-engineer/' }],
      macos: [{ kind: 'python', name: 'Python', versionRange: '>=3.10,<3.13', required: true, note: 'Declared by the package.', sourceUrl: 'https://pypi.org/project/gpt-engineer/' }],
      windows: [{ kind: 'python', name: 'Python', versionRange: '>=3.10,<3.13', required: true, note: 'Declared by the package.', sourceUrl: 'https://pypi.org/project/gpt-engineer/' }],
    },
    env: [envKey('OPENAI_API_KEY', 'Required; the tool calls the provider directly.')],
    interaction: term('Runs a build from a prompt in the current directory.'),
    resume: noResume('There is no session to resume; each run works from a prompt and a folder.'),
    healthCommand: ['gpt-engineer', '--version'],
    cost: 'Free tool; every request is billed to the OpenAI key in use.',
    sources: ['https://gpt-engineer.readthedocs.io/en/latest/installation.html', 'https://pypi.org/project/gpt-engineer/'],
  },
  {
    id: 'cody',
    name: 'Cody CLI',
    vendor: 'Sourcegraph',
    description: 'Sourcegraph Cody in the terminal, installed from npm. The vendor labels the CLI experimental.',
    website: 'https://sourcegraph.com/docs/cody/clients/install-cli',
    repository: 'https://www.npmjs.com/package/@sourcegraph/cody',
    binary: 'cody',
    install: {
      linux: i(['npm', 'install', '-g', '@sourcegraph/cody'], 'Node required.'),
      macos: i(['npm', 'install', '-g', '@sourcegraph/cody'], 'Node required.'),
      windows: i(['npm', 'install', '-g', '@sourcegraph/cody'], 'Node required.'),
    },
    launch: { linux: l(['cody', 'chat']), macos: l(['cody', 'chat']), windows: l(['cody', 'chat']) },
    auth: {
      kind: 'account_login',
      label: 'Sourcegraph account',
      requiresUserLogin: true,
      note: 'Cody needs a Sourcegraph account with Cody enabled.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'The vendor marks Cody CLI as experimental for Enterprise accounts, so its own support level is already limited.',
      'The terminal surface is `cody chat`; the JSON-RPC agent package is a separate thing meant for IDE plugins.',
    ],
    lifecycle: 'documented',
    lifecycleNote: 'The install page and the npm entry read on 2026-12-09. Nothing installed or run.',
    evidence: 'sourcegraph.com/docs/cody/clients/install-cli (`cody chat`, experimental status) and the npm entry for @sourcegraph/cody 5.5.26.',
    requirements: { linux: [node20('https://sourcegraph.com/docs/cody/clients/install-cli')], macos: [node20('https://sourcegraph.com/docs/cody/clients/install-cli')], windows: [node20('https://sourcegraph.com/docs/cody/clients/install-cli')] },
    env: [envKey('SRC_ACCESS_TOKEN', 'Documented token path for automation; not verified here.')],
    interaction: term('Chat subcommand in the terminal.'),
    resume: noResume('Resume was not documented in what was read.'),
    healthCommand: ['cody', '--version'],
    cost: 'Billed to the Sourcegraph account and its Cody plan.',
    sources: ['https://sourcegraph.com/docs/cody/clients/install-cli', 'https://www.npmjs.com/package/@sourcegraph/cody'],
  },
];

/** Products the user named that are not installable terminal agents. */
const NOT_AGENTS: Facts[] = [
  {
    id: 'tabby',
    name: 'Tabby',
    vendor: 'TabbyML',
    description: 'Self-hosted code completion server with editor integrations. Not a terminal agent.',
    website: 'https://tabby.tabbyml.com/docs/quick-start/installation/docker/',
    repository: 'https://github.com/TabbyML/tabby',
    binary: '',
    install: {},
    launch: {},
    auth: { kind: 'account_login', label: 'Self-hosted server token', requiresUserLogin: true },
    displayModes: [],
    defaultDisplayMode: 'terminal',
    limitations: [
      'It is a server plus editor extensions, not an interactive agent, so it does not fit a session in Agent Hub.',
      'Running it needs a GPU-backed container for the documented setup, which is a different product from a coding-agent session.',
    ],
    lifecycle: 'unsupported',
    lifecycleNote: 'Read the vendor docs on 2026-12-09: the documented deployment is a Docker server for completions, not a terminal agent.',
    evidence: 'tabby.tabbyml.com Docker quick start (registry.tabbyml.com image, serve command) and the repository README.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: { terminal: false, webUi: false, appServer: true, acp: false, headless: false, note: 'HTTP API and editor plugins only.' },
    resume: noResume('No session to resume.'),
    healthCommand: [],
    cost: 'Free and open source; self-hosting costs whatever the host costs.',
    sources: ['https://tabby.tabbyml.com/docs/quick-start/installation/docker/', 'https://github.com/TabbyML/tabby'],
  },
  {
    id: 'warp',
    name: 'Warp',
    vendor: 'Warp',
    description: 'A terminal emulator with a built-in agent. Not an agent you can install into another terminal.',
    website: 'https://www.warp.dev/',
    repository: 'https://www.warp.dev/',
    binary: '',
    install: {},
    launch: {},
    auth: { kind: 'account_login', label: 'Warp account', requiresUserLogin: true },
    displayModes: [],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Warp is the terminal itself; its agent cannot be launched as a program inside the Agent Hub PTY.',
      'Its GUI cannot be relayed the way a web UI can, so mode C does not apply either.',
    ],
    lifecycle: 'unsupported',
    lifecycleNote: 'Checked the vendor site on 2026-12-09: the product is a terminal application, not an installable CLI agent.',
    evidence: 'warp.dev product pages; no documented CLI entry point for the agent.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: { terminal: false, webUi: false, appServer: false, acp: false, headless: false, note: 'Desktop terminal application.' },
    resume: noResume('No session to resume.'),
    healthCommand: [],
    cost: 'Vendor plan applies.',
    sources: ['https://www.warp.dev/'],
  },
  {
    id: 'zed',
    name: 'Zed agent',
    vendor: 'Zed Industries',
    description: 'The agent panel inside the Zed editor, which speaks ACP to agent servers. The editor is not a headless agent.',
    website: 'https://zed.dev/docs/ai/overview',
    repository: 'https://github.com/zed-industries/zed',
    binary: '',
    install: {},
    launch: {},
    auth: { kind: 'account_login', label: 'Zed account or provider key', requiresUserLogin: true },
    displayModes: [],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Zed is an editor with a GUI; there is no headless CLI agent to attach to a PTY here.',
      'ACP matters for Agent Hub as a protocol Zed consumes, not as an agent Agent Hub can run.',
    ],
    lifecycle: 'unsupported',
    lifecycleNote: 'Checked the vendor docs on 2026-12-09: the agent is a panel inside a GUI editor.',
    evidence: 'zed.dev docs on the agent panel and ACP; no documented headless agent CLI.',
    requirements: { linux: [], macos: [], windows: [] },
    env: [],
    interaction: { terminal: false, webUi: false, appServer: false, acp: true, headless: false, note: 'ACP client inside a desktop editor.' },
    resume: noResume('No session to resume.'),
    healthCommand: [],
    cost: 'Vendor plan applies.',
    sources: ['https://zed.dev/docs/ai/overview'],
  },
];

const ALL_FACTS = [...FACTS, ...NOT_AGENTS];

function osSupportFor(facts: Facts, os: OsId): AgentOsSupport {
  const install = facts.install[os];
  const launch = facts.launch[os];
  if (install && launch) {
    return { status: 'experimental', note: facts.pinnedStartup ? facts.lifecycleNote : `Documented, never installed or run in Agent Hub. ${facts.lifecycleNote}` };
  }
  return { status: 'coming_soon', note: 'No trusted automated install recorded for this operating system.' };
}

function manifestOf(facts: Facts): AgentManifest {
  return {
    id: facts.id,
    name: facts.name,
    vendor: facts.vendor,
    description: facts.description,
    website: facts.website,
    repository: facts.repository,
    binary: facts.binary,
    osSupport: {
      linux: osSupportFor(facts, 'linux'),
      macos: osSupportFor(facts, 'macos'),
      windows: osSupportFor(facts, 'windows'),
    },
    install: facts.install,
    launch: facts.launch,
    auth: facts.auth,
    displayModes: facts.displayModes,
    defaultDisplayMode: facts.defaultDisplayMode,
    limitations: facts.limitations,
  };
}

function libraryOf(facts: Facts): AgentLibraryRecord {
  const health: Record<OsId, HealthCheck[]> = {
    linux: facts.healthCommand.length ? [versionHealth(facts.healthCommand[0], facts.sources[0])] : [],
    macos: facts.healthCommand.length ? [versionHealth(facts.healthCommand[0], facts.sources[0])] : [],
    windows: facts.healthCommand.length ? [versionHealth(facts.healthCommand[0], facts.sources[0])] : [],
  };
  if (facts.pinnedStartup) {
    health.linux = [{ name:'installed', command:['node','agent-runtime.mjs','check',facts.id,'--experimental'], judge:'exit-code', passMeaning:'Pinned installed binary answers; no authentication implied.', failMeaning:'Pinned install missing or invalid.', evidence:'observed', sourceUrl:facts.sources[0] }];
    health.macos = []; health.windows = [];
  }
  const testLog: AgentLibraryRecord['testLog'] = facts.pinnedStartup
    ? [
        {at:'2026-12-31', kind:'install', result:'passed', environment:'ubuntu-24.04', agentVersion:facts.pinnedStartup.version, evidence:'Bundled CI 52927095286: exact pinned installer and version check passed.'},
        {at:'2026-12-31', kind:'smoke', result:'passed', environment:'ubuntu-24.04', agentVersion:facts.pinnedStartup.version, evidence:'Bundled CI 52927095286: '+facts.pinnedStartup.observation+' No provider sign-in, consent or inference.'},
      ]
    : facts.lifecycle === 'unsupported' || facts.lifecycle === 'candidate'
      ? []
      : [
          {
            at: '2026-12-09',
            kind: 'documentation-review',
            result: 'passed',
            environment: 'docs',
            agentVersion: null,
            evidence: facts.evidence,
          },
        ];
  return {
    id: facts.id,
    lifecycle: facts.lifecycle,
    lastVerifiedAt: facts.pinnedStartup ? '2026-12-31' : facts.lifecycle === 'documented' ? '2026-12-09' : null,
    lifecycleNote: facts.lifecycleNote,
    testLog,
    requirements: { linux: facts.requirements.linux ?? [], macos: facts.requirements.macos ?? [], windows: facts.requirements.windows ?? [] },
    environmentVariables: facts.env,
    interaction: facts.interaction,
    resume: facts.resume,
    stop: ptyStop,
    health,
    redaction: BASE_REDACTION_RULES,
    cost: { description: facts.cost, sourceUrl: facts.sources[0] },
    sources: facts.sources,
  };
}

function factOf(id: string): Facts {
  const found = ALL_FACTS.find((facts) => facts.id === id);
  if (!found) throw new Error(`No catalogue facts for ${id}`);
  return found;
}

export const MORE_AGENTS = {
  'continue-cli': manifestOf(factOf('continue-cli')),
  qwen: manifestOf(factOf('qwen')),
  crush: manifestOf(factOf('crush')),
  cursor: manifestOf(factOf('cursor')),
  amp: manifestOf(factOf('amp')),
  droid: manifestOf(factOf('droid')),
  junie: manifestOf(factOf('junie')),
  'amazon-q': manifestOf(factOf('amazon-q')),
  kiro: manifestOf(factOf('kiro')),
  auggie: manifestOf(factOf('auggie')),
  plandex: manifestOf(factOf('plandex')),
  kilo: manifestOf(factOf('kilo')),
  roo: manifestOf(factOf('roo')),
  qoder: manifestOf(factOf('qoder')),
  codebuff: manifestOf(factOf('codebuff')),
  'gpt-engineer': manifestOf(factOf('gpt-engineer')),
  cody: manifestOf(factOf('cody')),
  tabby: manifestOf(factOf('tabby')),
  warp: manifestOf(factOf('warp')),
  zed: manifestOf(factOf('zed')),
} satisfies Record<string, AgentManifest>;

export const MORE_LIBRARY = {
  'continue-cli': libraryOf(factOf('continue-cli')),
  qwen: libraryOf(factOf('qwen')),
  crush: libraryOf(factOf('crush')),
  cursor: libraryOf(factOf('cursor')),
  amp: libraryOf(factOf('amp')),
  droid: libraryOf(factOf('droid')),
  junie: libraryOf(factOf('junie')),
  'amazon-q': libraryOf(factOf('amazon-q')),
  kiro: libraryOf(factOf('kiro')),
  auggie: libraryOf(factOf('auggie')),
  plandex: libraryOf(factOf('plandex')),
  kilo: libraryOf(factOf('kilo')),
  roo: libraryOf(factOf('roo')),
  qoder: libraryOf(factOf('qoder')),
  codebuff: libraryOf(factOf('codebuff')),
  'gpt-engineer': libraryOf(factOf('gpt-engineer')),
  cody: libraryOf(factOf('cody')),
  tabby: libraryOf(factOf('tabby')),
  warp: libraryOf(factOf('warp')),
  zed: libraryOf(factOf('zed')),
} satisfies Record<string, AgentLibraryRecord>;

/** Everything the wider catalogue covers, for the screen and the tests. */
export const MORE_AGENT_IDS = ALL_FACTS.map((facts) => facts.id) as string[];

export const CATALOGUE_NOTE = `Every entry in this part of the catalogue comes from the vendor's own install and run documentation read on 2026-12-09. Pinned Amp, Grok Build and Junie have native startup evidence on Linux with explicit experimental opt-in; this is not provider-auth or inference evidence. Other entries retain their documented or unsupported status.`;
