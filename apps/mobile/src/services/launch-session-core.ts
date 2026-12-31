export type DispatchState = 'prepared' | 'dispatching' | 'dispatched' | 'uncertain' | 'not_dispatched';
export const isDispatchState = (value: unknown): value is DispatchState =>
  typeof value === 'string' && ['prepared','dispatching','dispatched','uncertain','not_dispatched'].includes(value);

export function exactGatewayRunId(metadata: unknown, expectedRepo: string): number | undefined {
  if (!metadata || typeof metadata !== 'object' || !expectedRepo) return undefined;
  const { repo, run_id } = metadata as { repo?: unknown; run_id?: unknown };
  return typeof repo === 'string' && repo.toLowerCase() === expectedRepo.toLowerCase() &&
    typeof run_id === 'number' && Number.isSafeInteger(run_id) && run_id > 0 ? run_id : undefined;
}
export function verifiedStoredRunId(record?: {runId?:unknown;runIdSource?:unknown}): number | undefined {
  return record?.runIdSource === 'gateway' && typeof record.runId === 'number' &&
    Number.isSafeInteger(record.runId) && record.runId > 0 ? record.runId : undefined;
}

export type LaunchResult = {
  state: DispatchState;
  durable: boolean;
};

/** The launch operation must be explicit and at most one dispatch per call.
 * Persist "dispatching" BEFORE starting the network request. On timeout/network
 * failure, the server may have accepted it: never automatically retry. The
 * recorded SID is the recovery key even if the result write itself fails.
 */
export async function launchDispatchOnce({
  persist, saveCredential, canContinue, dispatch,
}: {
  persist(state: DispatchState): Promise<void>;
  saveCredential(): Promise<void>;
  canContinue(): boolean;
  dispatch(): Promise<void>;
}): Promise<LaunchResult> {
  let prepared = false;
  const mark = async (state: DispatchState): Promise<LaunchResult> => {
    try { await persist(state); return { state, durable:true }; }
    catch { return { state, durable:false }; }
  };
  try {
    // Persist the already-created identity even if the user changed target;
    // the caller's account guard on persist forbids crossing accounts.
    await persist('prepared');
    prepared = true;
    await saveCredential();
    if (!canContinue()) return mark('not_dispatched');
    await persist('dispatching');
    // Account or target can change during a SecureStore or disk write.
    if (!canContinue()) return mark('not_dispatched');
  } catch (error) {
    if (prepared) await mark('not_dispatched');
    // Pre-dispatch failures are definitive: no request has been sent.
    throw error;
  }
  try { await dispatch(); }
  catch { return mark('uncertain'); }
  return mark('dispatched');
}
