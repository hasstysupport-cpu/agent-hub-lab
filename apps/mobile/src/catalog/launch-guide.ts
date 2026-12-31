import type { AgentCatalogItem } from '@agenthub/catalog';
import { agentReadiness, taskRouteFor } from './readiness';

/** Provider-hosted workspaces documented by each vendor. These are fixed URLs; never append repository names, credentials or tasks. */
const EXTERNAL_WORKSPACES: Record<string, {url:string; source:string}> = {
  devin: {url:'https://app.devin.ai/', source:'https://docs.devin.ai/get-started/devin-intro'},
  replit: {url:'https://replit.com/', source:'https://docs.replit.com/build/your-first-app'},
  lovable: {url:'https://lovable.dev/', source:'https://docs.lovable.dev/introduction/faq'},
  v0: {url:'https://v0.app/', source:'https://v0.app/docs/quickstart'},
  'bolt-new': {url:'https://bolt.new/', source:'https://support.bolt.new/get-started/intro-bolt'},
};
export function officialWorkspaceFor(item: AgentCatalogItem) {
  if (item.category !== 'cloud' || !item.runtimes.includes('external-cloud') ||
      ['legacy', 'archived', 'unavailable'].includes(item.status)) return undefined;
  return Object.prototype.hasOwnProperty.call(EXTERNAL_WORKSPACES,item.id) ? EXTERNAL_WORKSPACES[item.id] : undefined;
}
export type GuideAction = 'choose-project' | 'review-task' | 'external-only' | 'reference-only';
/** The guide describes readiness; it never installs packages or dispatches a session. */
export function agentGuide(item: AgentCatalogItem, repo = '', ref = '') {
  const readiness = agentReadiness(item);
  const route = taskRouteFor(item, repo, ref);
  const docs = [item.officialDocumentation, item.officialRepository, item.officialWebsite]
    .find((value): value is string => typeof value === 'string' && /^https:\/\//i.test(value));
  const action: GuideAction = readiness.launchHere ? (route ? 'review-task' : 'choose-project')
    : readiness.reason === 'retired' ? 'reference-only' : 'external-only';
  return { readiness, route, docs, action, workspace: officialWorkspaceFor(item) };
}
