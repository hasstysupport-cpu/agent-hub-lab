import type { AgentCatalogItem } from '@agenthub/catalog';
import { agentReadiness, taskRouteFor } from './readiness';

export type GuideAction = 'choose-project' | 'review-task' | 'external-only' | 'reference-only';
/** The guide describes readiness; it never installs packages or dispatches a session. */
export function agentGuide(item: AgentCatalogItem, repo = '', ref = '') {
  const readiness = agentReadiness(item);
  const route = taskRouteFor(item, repo, ref);
  const docs = [item.officialDocumentation, item.officialRepository, item.officialWebsite]
    .find((value): value is string => typeof value === 'string' && /^https:\/\//i.test(value));
  const action: GuideAction = readiness.launchHere ? (route ? 'review-task' : 'choose-project')
    : readiness.reason === 'retired' ? 'reference-only' : 'external-only';
  return { readiness, route, docs, action };
}
