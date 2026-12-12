// Merge requests linked to Jira tickets, for the Lead section's MR chips. Jira's dev-status API refuses a scoped token
// through the gateway, so the links come from GitLab: MRs whose title or source branch carries the ticket key, which
// is how the GitLab–Jira integration links them.
import type { LeadMergeRequest } from '@ostraka/core/lead'
import { gitlabConnection } from '../activity/gitlab.ts'
import { getJson, type Fetch } from '../activity/http.ts'
import type { Secret } from '../keychain.ts'

type RestMergeRequest = {
  iid: number
  title: string
  web_url: string
  state: string
  draft?: boolean
  work_in_progress?: boolean
  source_branch: string
  references: { full: string }
}

const PER_KEY = 20

/** Whether `text` names `key` on its own: `ACME-12` is not in `ACME-123`. */
const names = (text: string, key: string) => new RegExp(`(^|[^A-Za-z0-9])${key.replace('-', '[-_]')}(?![0-9])`, 'i').test(text)

const state = (raw: string): LeadMergeRequest['state'] => (raw === 'merged' ? 'merged' : raw === 'opened' ? 'opened' : 'closed')

/** One ticket's MRs, found by GitLab's search on titles, kept when the title or the source branch names the key. */
export async function mergeRequestsFor(
  fetch: Fetch,
  base: string | undefined,
  token: Secret | undefined,
  key: string,
): Promise<LeadMergeRequest[]> {
  const { base: root, headers } = gitlabConnection(base, token)
  const query = new URLSearchParams({ scope: 'all', search: key, in: 'title', per_page: String(PER_KEY), order_by: 'updated_at' })
  const found = await getJson<RestMergeRequest[]>(fetch, `${root}/api/v4/merge_requests?${query}`, 'GitLab', { headers })
  return found
    .filter((mr) => names(mr.title, key) || names(mr.source_branch, key))
    .map((mr) => ({
      reference: mr.references.full,
      title: mr.title,
      url: mr.web_url,
      state: state(mr.state),
      draft: Boolean(mr.draft ?? mr.work_in_progress),
    }))
}
