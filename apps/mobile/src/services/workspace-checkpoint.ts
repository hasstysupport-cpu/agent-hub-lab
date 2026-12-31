/** Device-private checkpoint adapter. No raw terminal events or provider auth. */
import * as SecureStore from 'expo-secure-store';
import { getPat, getUser } from './secure-store';
import { getBranchHead, getUser as fetchGitHubUser } from './github';
import { PrivateWorkspaceCheckpoints } from './workspace-checkpoint-core';

async function currentAccount(): Promise<number | null> {
  // Cached profile alone is insufficient after logout, token change, or expiry.
  const [pat, stored] = await Promise.all([getPat(), getUser()]);
  if (!pat || !stored) return null;
  const live = await fetchGitHubUser(pat);
  return live.id === stored.id ? live.id : null;
}

export const workspaceCheckpoints = new PrivateWorkspaceCheckpoints({
  owner: currentAccount,
  read: key => SecureStore.getItemAsync(key),
  write: (key, value) => SecureStore.setItemAsync(key, value),
  head: async (repo, ref) => {
    const pat = await getPat();
    if (!pat) throw new Error('Sign in to GitHub first.');
    const head = await getBranchHead(pat, repo, ref);
    return head.commitSha;
  },
  now: Date.now,
});
