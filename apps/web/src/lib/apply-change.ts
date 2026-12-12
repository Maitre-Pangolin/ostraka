// What one live update refetches: the changed kind's queries, but one that already holds the item as it is now.
import type { QueryClient } from '@tanstack/react-query'
import { ownWritesTo } from './api'

/** A change to content from the server's stream: a kind, a Markdown item's id and the version it has now. */
export type LiveChange = { kind: string; id?: string; version?: string }

/** Whether a query's data is the changed item at the changed version, so refetching it would bring nothing new. */
const holds = (data: unknown, { id, version }: LiveChange) =>
  version !== undefined &&
  typeof data === 'object' &&
  data !== null &&
  (data as { id?: unknown }).id === id &&
  (data as { version?: unknown }).version === version

/**
 * Refetches what a change touched: its kind's queries (but one already holding the item as it is now), Tags, the
 * Mention counts and search. A change to an item this window is still saving waits for the save's answer, so it is not fetched twice.
 */
export async function applyChange(queryClient: QueryClient, change: LiveChange): Promise<void> {
  if (change.id !== undefined && change.version !== undefined) await ownWritesTo(`/${change.kind}/${encodeURIComponent(change.id)}`)
  // The work overview and the Lead section come from GitLab and Jira, not the content folder.
  const content = change.kind !== 'activity' && change.kind !== 'lead'
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: [change.kind], predicate: (query) => !holds(query.state.data, change) }),
    // Tags and Mention counts are gathered from every kind's content, and search covers every kind.
    content && queryClient.invalidateQueries({ queryKey: ['tags'] }),
    content && queryClient.invalidateQueries({ queryKey: ['people', 'mentions'] }),
    content && queryClient.invalidateQueries({ queryKey: ['search'] }),
  ])
}
