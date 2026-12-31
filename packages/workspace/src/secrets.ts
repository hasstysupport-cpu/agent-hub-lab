/**
 * Secret scan for workspace files (section 12: "keep actual secret values out").
 *
 * The workspace repository is committed and readable by every session, so a
 * credential that lands in it is a credential that leaks. This is the gate before
 * any file is written: it refuses a token, key or password shape, and it refuses
 * a file that looks like an auth cache.
 *
 * It complements `packages/memory`'s redactor: that one scrubs text on its way
 * into a prompt, this one blocks a commit.
 */

interface Pattern {
  name: string;
  re: RegExp;
}

const PATTERNS: Pattern[] = [
  { name: 'github token', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/ },
  { name: 'github fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/ },
  { name: 'supabase secret key', re: /\bsb_secret_[A-Za-z0-9_-]{10,}\b/ },
  { name: 'supabase personal access token', re: /\bsbp_[A-Za-z0-9]{20,}\b/ },
  { name: 'openai key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'anthropic key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/ },
  { name: 'aws access key', re: /\bAKIA[0-9A-Z]{16}\b/ },
  { name: 'google api key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'slack token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/ },
  { name: 'private key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
  { name: 'bearer header', re: /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/i },
  { name: 'password assignment', re: /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["']?[^\s"'$<]{8,}/i },
];

/** Names that should never be committed at all, whatever their content. */
const FORBIDDEN_PATHS = [
  /(^|\/)\.env(\.|$)/,
  /(^|\/)auth\.json$/,
  /(^|\/)credentials(\.json)?$/,
  /(^|\/)\.npmrc$/,
  /(^|\/)\.netrc$/,
  /(^|\/)id_(rsa|ed25519)(\.pub)?$/,
  /\.pem$/,
  /\.p12$/,
];

export interface SecretFinding {
  path: string;
  reason: string;
}

/** Returns the first credential-shaped match in the text, or null. */
export function findSecret(text: string): string | null {
  for (const pattern of PATTERNS) {
    const match = pattern.re.exec(text);
    if (match) return pattern.name;
  }
  return null;
}

export function looksLikeSecret(text: string): boolean {
  return findSecret(text) !== null;
}

/** True when the path itself must never be part of the workspace repository. */
export function isForbiddenPath(path: string): boolean {
  return FORBIDDEN_PATHS.some((re) => re.test(path));
}
