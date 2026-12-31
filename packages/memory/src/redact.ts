/**
 * Credential redaction for anything that is about to enter a prompt.
 *
 * Memory is written by agents and users, and a careless paste can put a token in
 * it. The database refuses raw secret columns, but a token can still arrive
 * inside a memory body. Everything that leaves this package passes through here
 * first, so a leaked token never reaches a model, a log or an artifact.
 *
 * This is a safety net, not a licence to store secrets: the rule stays "no
 * credential in memory".
 */

interface Pattern {
  name: string;
  re: RegExp;
}

const PATTERNS: Pattern[] = [
  { name: 'github-pat', re: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b/g },
  { name: 'github-fine-grained', re: /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g },
  { name: 'supabase-secret', re: /\bsb_secret_[A-Za-z0-9_-]{10,}\b/g },
  { name: 'supabase-token', re: /\bsbp_[A-Za-z0-9]{20,}\b/g },
  { name: 'openai-key', re: /\bsk-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'anthropic-key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g },
  { name: 'aws-access-key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'google-api-key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'slack-token', re: /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'private-key-block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { name: 'jwt', re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g },
  { name: 'bearer', re: /\bBearer\s+[A-Za-z0-9._~+/-]{16,}=*/gi },
  { name: 'assignment', re: /\b(password|passwd|secret|token|api[_-]?key)\s*[:=]\s*["']?[^\s"']{8,}/gi },
];

export const REDACTION_MARK = '[redacted]';

/** True when the text contains something that looks like a credential. */
export function containsSecret(text: string): boolean {
  return PATTERNS.some((p) => {
    p.re.lastIndex = 0;
    return p.re.test(text);
  });
}

/** Replace every credential-shaped run with a marker. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const p of PATTERNS) {
    p.re.lastIndex = 0;
    out = out.replace(p.re, REDACTION_MARK);
  }
  return out;
}

/** Redact and report whether anything was removed. */
export function redact(text: string): { text: string; changed: boolean } {
  const out = redactSecrets(text);
  return { text: out, changed: out !== text };
}
