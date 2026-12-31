/**
 * One place to turn a failure into something a person can act on.
 *
 * The web build has no secure storage, and a phone that has never signed in has
 * no PAT, so both surface as storage or identity errors that mean the same thing
 * to a user: sign in. Everything else keeps its own message, because a network
 * failure and a permissions problem are not the same problem.
 */
export function friendlyError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  if (/getValueWithKeyAsync|SecureStore|is not a function|no pat|sign in first/i.test(raw)) {
    return 'No GitHub token on this device yet. Sign in to load this.';
  }
  if (/identity token|unauthorized/i.test(raw)) {
    return 'No identity token yet. Sign in to load this from the database.';
  }
  return raw;
}
