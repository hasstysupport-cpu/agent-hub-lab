/**
 * Session-scoped embedded display target. This is not a general browser or
 * a proxy for arbitrary hosts. The gateway is configured by the user and the
 * only document target supplied by Agent Hub is that session's relay.
 */
export interface EmbeddedDisplayTarget {
  url: string;
  origin: string;
  pathPrefix: string;
}

export function validDisplaySessionId(sid: string): boolean {
  return /^[a-f0-9]{16,64}$/.test(sid);
}

export function embeddedDisplayTarget(gateway: string, sid: string): EmbeddedDisplayTarget | null {
  if (!validDisplaySessionId(sid)) return null;
  try {
    const parsed = new URL(gateway);
    if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password ||
      parsed.search || parsed.hash || (parsed.pathname !== '/' && parsed.pathname !== '')) return null;
    const pathPrefix = `/web/${sid}/`;
    return { origin: parsed.origin, pathPrefix, url: `${parsed.origin}${pathPrefix}` };
  } catch {
    return null;
  }
}

/** Top-level navigation guard; resource and API security remains at the gateway. */
export function permitsEmbeddedNavigation(target: EmbeddedDisplayTarget, candidate: string): boolean {
  try {
    const url = new URL(candidate);
    if (url.protocol !== 'https:' || url.username || url.password || url.origin !== target.origin ||
      !url.pathname.startsWith(target.pathPrefix)) return false;
    const rest = url.pathname.slice(target.pathPrefix.length);
    // Reject separators and traversal in encoded or decoded form, in addition
    // to the platform URL parser's normalization and the gateway path checks.
    for (const segment of rest.split('/')) {
      const decoded = decodeURIComponent(segment);
      if (decoded === '.' || decoded === '..' || /[\\/\u0000-\u001f]/.test(decoded)) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export type EmbeddedFailure = 'authorization' | 'waiting' | 'timeout' | 'http';
export function classifyEmbeddedHttp(status: number): EmbeddedFailure | null {
  if (status === 401 || status === 403) return 'authorization';
  if (status === 502 || status === 503) return 'waiting';
  if (status === 504) return 'timeout';
  return status >= 400 ? 'http' : null;
}

