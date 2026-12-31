/**
 * Secret shapes that must never reach a log, a screenshot or the phone.
 *
 * Kept in its own module so the agent catalogue can use them without importing
 * the whole library, which would make the two modules import each other.
 */
import type { RedactionRule } from './types';

export type { RedactionRule };

/** Secret shapes that must never reach a log, a screenshot or the phone. */
export const BASE_REDACTION_RULES: RedactionRule[] = [
  { label: 'openai-key', pattern: '\\bsk-[A-Za-z0-9_-]{16,}\\b', replacement: '[redacted openai key]' },
  { label: 'anthropic-key', pattern: '\\bsk-ant-[A-Za-z0-9_-]{16,}\\b', replacement: '[redacted anthropic key]' },
  { label: 'github-token', pattern: '\\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\\b', replacement: '[redacted github token]' },
  { label: 'github-pat', pattern: '\\bgithub_pat_[A-Za-z0-9_]{20,}\\b', replacement: '[redacted github token]' },
  { label: 'slack-token', pattern: '\\bxox[baprs]-[A-Za-z0-9-]{10,}\\b', replacement: '[redacted slack token]' },
  { label: 'aws-key', pattern: '\\bAKIA[0-9A-Z]{16}\\b', replacement: '[redacted aws key]' },
  { label: 'google-key', pattern: '\\bAIza[0-9A-Za-z_-]{35}\\b', replacement: '[redacted google key]' },
  { label: 'bearer', ignoreCase: true, pattern: '\\bbearer\\s+[A-Za-z0-9._-]{16,}', replacement: 'Bearer [redacted]' },
  { label: 'env-assignment', ignoreCase: true, pattern: '\\b([A-Z0-9_]*(?:API_KEY|SECRET|TOKEN|PASSWORD)[A-Z0-9_]*)\\s*=\\s*\\S+', replacement: '$1=[redacted]' },
  { label: 'flag-value', ignoreCase: true, pattern: '(--(?:api-key|token|password|secret)[= ])\\S+', replacement: '$1[redacted]' },
];

