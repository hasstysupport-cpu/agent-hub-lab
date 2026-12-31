/**
 * The nine agents, as manifests.
 *
 * Install and launch commands were checked against the npm registry and PyPI on
 * 2026-12-09 (package name, latest version and declared binary). They are not
 * recalled from memory. An agent is only marked `available` where the path has
 * actually been exercised end to end; everything else says so.
 */
import type { AgentId, AgentManifest } from './types';
import { MORE_AGENTS } from './agents-more';

const NPM = (pkg: string) => ({ command: 'npm', args: ['install', '-g', pkg] });

const untested = (os: string) => `Not smoke-tested on ${os} yet.`;

const CORE_AGENTS = {
  codex: {
    id: 'codex',
    name: 'Codex CLI',
    vendor: 'OpenAI',
    description: 'OpenAI coding agent with an interactive terminal interface.',
    website: 'https://github.com/openai/codex',
    repository: 'https://github.com/openai/codex',
    binary: 'codex',
    osSupport: {
      linux: { status: 'available', note: 'Proven end to end on the Linux runner.' },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: {
        status: 'experimental',
        note: 'The official CLI treats native Windows as secondary; WSL is the documented route.',
      },
    },
    install: {
      linux: { ...NPM('@openai/codex'), verifyArgs: ['--version'], note: 'Installs the codex binary globally.' },
      macos: { ...NPM('@openai/codex'), verifyArgs: ['--version'] },
      windows: { ...NPM('@openai/codex'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'codex', args: [], loginArgs: ['login', '--device-auth'], loginStatusArgs: ['login', 'status'] },
      macos: { command: 'codex', args: [], loginArgs: ['login', '--device-auth'], loginStatusArgs: ['login', 'status'] },
      windows: { command: 'codex', args: [], loginArgs: ['login', '--device-auth'], loginStatusArgs: ['login', 'status'] },
    },
    auth: {
      kind: 'provider_device_login',
      label: 'ChatGPT account',
      requiresUserLogin: true,
      note: 'Device-code login inside the terminal. No OpenAI API key is used.',
    },
    displayModes: ['terminal', 'app_server'],
    defaultDisplayMode: 'terminal',
    limitations: ['App Server mode is not wired into the app yet.'],
  },

  claude: {
    id: 'claude',
    name: 'Claude Code',
    vendor: 'Anthropic',
    description: "Anthropic's terminal coding agent.",
    website: 'https://code.claude.com/docs/en/overview',
    repository: 'https://github.com/anthropics/claude-code',
    binary: 'claude',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: untested('Windows') },
    },
    install: {
      linux: { ...NPM('@anthropic-ai/claude-code'), verifyArgs: ['--version'] },
      macos: { ...NPM('@anthropic-ai/claude-code'), verifyArgs: ['--version'] },
      windows: { ...NPM('@anthropic-ai/claude-code'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'claude', args: [] },
      macos: { command: 'claude', args: [] },
      windows: { command: 'claude', args: [] },
    },
    auth: {
      kind: 'account_login',
      label: 'Claude account',
      requiresUserLogin: true,
      note: 'Signs in inside its own interface on first run. Subscription rules are the provider\'s.',
    },
    displayModes: ['terminal', 'acp'],
    defaultDisplayMode: 'terminal',
    limitations: ['ACP mode is documented upstream but not implemented in the app yet.'],
  },

  gemini: {
    id: 'gemini',
    name: 'Gemini CLI',
    vendor: 'Google',
    description: 'Google Gemini coding agent for the terminal.',
    website: 'https://github.com/google-gemini/gemini-cli',
    repository: 'https://github.com/google-gemini/gemini-cli',
    binary: 'gemini',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: untested('Windows') },
    },
    install: {
      linux: { ...NPM('@google/gemini-cli'), verifyArgs: ['--version'] },
      macos: { ...NPM('@google/gemini-cli'), verifyArgs: ['--version'] },
      windows: { ...NPM('@google/gemini-cli'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'gemini', args: [] },
      macos: { command: 'gemini', args: [] },
      windows: { command: 'gemini', args: [] },
    },
    auth: {
      kind: 'provider_choice',
      label: 'Google account or Gemini API key',
      requiresUserLogin: true,
      note: 'Google account login or an API key the user provides in their own session.',
    },
    displayModes: ['terminal', 'acp'],
    defaultDisplayMode: 'terminal',
    limitations: ['Vertex AI authentication is not handled by the app.'],
  },

  copilot: {
    id: 'copilot',
    name: 'GitHub Copilot CLI',
    vendor: 'GitHub',
    description: 'Copilot coding agent driven from the terminal.',
    website: 'https://docs.github.com/en/copilot/get-started/cli-quickstart',
    repository: 'https://github.com/github/copilot-cli',
    binary: 'copilot',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: untested('Windows') },
    },
    install: {
      linux: { ...NPM('@github/copilot'), verifyArgs: ['--version'] },
      macos: { ...NPM('@github/copilot'), verifyArgs: ['--version'] },
      windows: { ...NPM('@github/copilot'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'copilot', args: [] },
      macos: { command: 'copilot', args: [] },
      windows: { command: 'copilot', args: [] },
    },
    auth: {
      kind: 'github_account',
      label: 'GitHub account with Copilot access',
      requiresUserLogin: true,
      note: 'The account must already have Copilot access; the app does not grant it.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['Copilot policy on the account is not checked before launch.'],
  },

  opencode: {
    id: 'opencode',
    name: 'OpenCode',
    vendor: 'OpenCode',
    description: 'Provider-agnostic coding agent with a terminal interface.',
    website: 'https://opencode.ai/docs/',
    repository: 'https://github.com/anomalyco/opencode',
    binary: 'opencode',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: 'The package declares win32 support; untested here.' },
    },
    install: {
      linux: { ...NPM('opencode-ai'), verifyArgs: ['--version'] },
      macos: { ...NPM('opencode-ai'), verifyArgs: ['--version'] },
      windows: { ...NPM('opencode-ai'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'opencode', args: [] },
      macos: { command: 'opencode', args: [] },
      windows: { command: 'opencode', args: [] },
    },
    auth: {
      kind: 'provider_choice',
      label: 'Provider login or provider key',
      requiresUserLogin: true,
      note: 'Each provider has its own login; the app does not bundle any provider key.',
    },
    displayModes: ['terminal', 'acp', 'web'],
    defaultDisplayMode: 'terminal',
    limitations: ['ACP is not wired. Legacy OpenCode Web UI served through the existing authenticated gateway was smoke-tested; direct V2 native pairing is a separate local candidate, not a remotely authorized host proof.'],
  },

  cline: {
    id: 'cline',
    name: 'Cline',
    vendor: 'Cline',
    description: 'Autonomous coding agent CLI.',
    website: 'https://docs.cline.bot/',
    repository: 'https://github.com/cline/cline',
    binary: 'cline',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: untested('Windows') },
    },
    install: {
      linux: { ...NPM('cline'), verifyArgs: ['--version'] },
      macos: { ...NPM('cline'), verifyArgs: ['--version'] },
      windows: { ...NPM('cline'), verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'cline', args: [] },
      macos: { command: 'cline', args: [] },
      windows: { command: 'cline', args: [] },
    },
    auth: {
      kind: 'provider_choice',
      label: 'Cline account or provider key',
      requiresUserLogin: true,
    },
    displayModes: ['terminal', 'headless'],
    defaultDisplayMode: 'terminal',
    limitations: ['Headless mode is not exposed by the app.'],
  },

  aider: {
    id: 'aider',
    name: 'Aider',
    vendor: 'Aider',
    description: 'Git-aware pair-programming agent for the terminal.',
    website: 'https://aider.chat/docs/',
    repository: 'https://github.com/Aider-AI/aider',
    binary: 'aider',
    osSupport: {
      linux: { status: 'experimental', note: untested('Linux') },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: 'Python install path on Windows; untested here.' },
    },
    install: {
      linux: {
        command: 'python3',
        args: ['-m', 'pip', 'install', '--user', 'aider-chat'],
        verifyArgs: ['--version'],
        note: 'Installs from PyPI (aider-chat). Needs a Python 3 toolchain on the runner.',
      },
      macos: {
        command: 'python3',
        args: ['-m', 'pip', 'install', '--user', 'aider-chat'],
        verifyArgs: ['--version'],
      },
      windows: {
        command: 'py',
        args: ['-m', 'pip', 'install', '--user', 'aider-chat'],
        verifyArgs: ['--version'],
      },
    },
    launch: {
      linux: { command: 'aider', args: [] },
      macos: { command: 'aider', args: [] },
      windows: { command: 'aider', args: [] },
    },
    auth: {
      kind: 'api_key',
      label: 'Model provider key',
      requiresUserLogin: true,
      note: 'Aider bills the model provider directly; the user supplies their own key in-session.',
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: ['The app does not manage model selection or provider keys for Aider.'],
  },

  goose: {
    id: 'goose',
    name: 'Goose',
    vendor: 'Block',
    description: 'Open-source extensible coding agent.',
    website: 'https://goose-docs.ai/',
    repository: 'https://github.com/block/goose',
    binary: 'goose',
    osSupport: {
      linux: { status: 'experimental', note: 'Pinned Linux x64 archive 1.64.0 installed, checked and native configure opened in CI 52927095286; no provider sign-in or inference.' },
      macos: { status: 'coming_soon', note: 'No trusted automated install yet.' },
      windows: { status: 'coming_soon', note: 'No trusted automated install yet.' },
    },
    install: { linux: { command: 'node', args: ['agent-runtime.mjs', 'install', 'goose', '--experimental'], note: 'Bundled pinned archive adapter only; run from trusted bridge directory, not arbitrary shell installer.' } },
    launch: { linux: { command: 'node', args: ['agent-runtime.mjs', 'launch', 'goose', '--experimental'] } },
    auth: {
      kind: 'provider_choice',
      label: 'Eligible provider, native configure',
      requiresUserLogin: true,
    },
    displayModes: ['terminal'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'The verified archive adapter opens native configure first. User explicitly chooses telemetry/provider and, after successful configuration, chooses whether to start a session. Raw credential entry through replay is not supported.',
    ],
  },

  pi: {
    id: 'pi',
    name: 'Pi Coding Agent',
    vendor: 'Earendil',
    description: 'Minimal coding agent with session management.',
    website: 'https://github.com/earendil-works/pi',
    repository: 'https://github.com/earendil-works/pi',
    binary: 'pi',
    osSupport: {
      linux: { status: 'experimental', note: 'Native startup verified on Linux Node 24; model authentication not tested.' },
      macos: { status: 'experimental', note: untested('macOS') },
      windows: { status: 'experimental', note: untested('Windows') },
    },
    install: {
      linux: { command: 'npm', args: ['install', '-g', '--ignore-scripts', '@earendil-works/pi-coding-agent@1.12.0'], verifyArgs: ['--version'] },
      macos: { command: 'npm', args: ['install', '-g', '--ignore-scripts', '@earendil-works/pi-coding-agent@1.12.0'], verifyArgs: ['--version'] },
      windows: { command: 'npm', args: ['install', '-g', '--ignore-scripts', '@earendil-works/pi-coding-agent@1.12.0'], verifyArgs: ['--version'] },
    },
    launch: {
      linux: { command: 'pi', args: [] },
      macos: { command: 'pi', args: [] },
      windows: { command: 'pi', args: [] },
    },
    auth: {
      kind: 'provider_choice',
      label: 'User-configured provider',
      requiresUserLogin: true,
    },
    displayModes: ['terminal', 'acp'],
    defaultDisplayMode: 'terminal',
    limitations: ['Node.js >=22.19 is required. Model provider authentication is separate; ACP mode is not wired into the app.'],
  },

  openhands: {
    id: 'openhands',
    name: 'OpenHands',
    vendor: 'All Hands AI',
    description: 'Open-source agent platform. Its CLI runs in a terminal; its maintained stack is a browser client over an agent server.',
    website: 'https://docs.openhands.dev/',
    repository: 'https://github.com/OpenHands/OpenHands',
    binary: 'openhands',
    osSupport: {
      linux: {
        status: 'experimental',
        note: 'Legacy uv CLI remains documented-only. The separate maintained Agent Canvas 1.60.0 local Web stack and native pairing API were exercised; no mobile host integration or legacy CLI run.',
      },
      macos: {
        status: 'experimental',
        note: 'The vendor documents the same uv install for macOS. Untested here.',
      },
      windows: {
        status: 'experimental',
        note: 'The vendor says to run it inside WSL (Ubuntu), not native Windows.',
      },
    },
    install: {
      linux: {
        command: 'uv',
        args: ['tool', 'install', 'openhands', '--python', '3.12'],
        verifyArgs: ['--version'],
        note: 'Requires uv 0.11.6 or newer. The vendor also publishes a shell-script installer, which is not run automatically.',
      },
      macos: {
        command: 'uv',
        args: ['tool', 'install', 'openhands', '--python', '3.12'],
        verifyArgs: ['--version'],
        note: 'Requires uv 0.11.6 or newer.',
      },
      windows: {
        command: 'wsl',
        args: ['-d', 'Ubuntu', '--', 'uv', 'tool', 'install', 'openhands', '--python', '3.12'],
        verifyArgs: ['--version'],
        note: 'Installs inside WSL, which the vendor requires on Windows.',
      },
    },
    launch: {
      linux: { command: 'openhands', args: [] },
      macos: { command: 'openhands', args: [] },
      windows: { command: 'wsl', args: ['-d', 'Ubuntu', '--', 'openhands'] },
    },
    auth: {
      kind: 'provider_choice',
      label: 'Model provider, configured on first run',
      requiresUserLogin: true,
      note: 'The first run walks through LLM settings and stores them in ~/.openhands/agent_settings.json. LLM_* environment variables are ignored unless the CLI is started with --override-with-envs.',
    },
    displayModes: ['terminal', 'web', 'acp', 'headless', 'app_server'],
    defaultDisplayMode: 'terminal',
    limitations: [
      'Not a single binary: the CLI needs Python 3.12-3.13 plus uv, and its default sandbox provider needs a Docker daemon.',
      'The vendor marks the CLI as no longer actively maintained; the maintained route is Agent Canvas, a separate npm package that serves a browser UI over an agent server.',
      'No mode of this agent has been installed or run in Agent Hub, so none of them may be offered yet.',
    ],
  },

} satisfies Record<string, AgentManifest>;

/**
 * The core agents, each with an install path and an honest per-OS verdict, plus
 * the wider catalogue in `agents-more.ts`. `satisfies` makes the compiler fail
 * if any id in the `AgentId` union is missing from either half.
 */
export const AGENTS: Record<AgentId, AgentManifest> = { ...CORE_AGENTS, ...MORE_AGENTS };

export const AGENT_IDS = Object.keys(AGENTS) as AgentId[];

export const AGENT_LIST: AgentManifest[] = AGENT_IDS.map((id) => AGENTS[id]);
