// One issue for the Lead section's side panel: what it loads on opening (description, comments, the workflow's
// transitions) and the edits it sends (a transition, the assignee, the priority, a plain-text comment).
import type { LeadComment, LeadIssueDetails, LeadTransition } from '@ostraka/core/lead'
import { SourceHttpError } from '../activity/http.ts'
import { statusCategory } from '../activity/jira.ts'
import { jiraJson, NoWriteScopeError, type JiraApi } from './jira-http.ts'

/** An edit the side panel sends. */
export type LeadEdit = { transition: string } | { assignee: string | null } | { priority: string } | { comment: string }

type RawComment = { id: string; author?: { displayName?: string }; created: string; body: unknown }
type RawTransition = { id: string; name: string; to: { name: string; statusCategory: { key: string } } }

const issuePath = (key: string) => `/issue/${encodeURIComponent(key)}`

const comment = (raw: RawComment): LeadComment => ({
  id: raw.id,
  author: raw.author?.displayName ?? 'Someone',
  created: raw.created,
  body: raw.body,
})

/** The description, comments (oldest first) and transitions, read at once. */
export async function issueDetails(api: JiraApi, key: string): Promise<Omit<LeadIssueDetails, 'writable'>> {
  const [issue, comments, transitions] = await Promise.all([
    jiraJson<{ fields: { description?: unknown } }>(api, `${issuePath(key)}?fields=description`),
    jiraJson<{ comments: RawComment[] }>(
      api,
      `${issuePath(key)}/comment?${new URLSearchParams({ orderBy: 'created', maxResults: '100' })}`,
    ),
    jiraJson<{ transitions: RawTransition[] }>(api, `${issuePath(key)}/transitions`),
  ])
  return {
    key,
    ...(issue.fields.description != null && { description: issue.fields.description }),
    comments: comments.comments.map(comment),
    transitions: transitions.transitions.map((transition): LeadTransition => ({
      id: transition.id,
      name: transition.name,
      to: transition.to.name,
      category: statusCategory(transition.to.statusCategory.key),
    })),
  }
}

/**
 * Whether the token may edit, asked without changing anything: a comment with no body. The gateway refuses a token
 * without `write:jira-work` before Jira sees it (401, "scope does not match"); with the scope, Jira refuses the empty
 * comment itself (400).
 */
export async function probeWriteScope(api: JiraApi, key: string): Promise<LeadIssueDetails['writable']> {
  try {
    await jiraJson(api, `${issuePath(key)}/comment`, { method: 'POST', body: {}, write: true })
    return { ok: true }
  } catch (error) {
    if (error instanceof NoWriteScopeError) return { ok: false, reason: error.message }
    if (error instanceof SourceHttpError && error.status === 400) return { ok: true }
    throw error
  }
}

/** A plain-text comment as Atlassian Document Format: a paragraph per blank-line-separated block, line breaks kept. */
export function textToAdf(text: string) {
  const paragraphs = text
    .trim()
    .split(/\n\s*\n/)
    .map((block) => ({
      type: 'paragraph',
      content: block
        .split('\n')
        .flatMap((line, index) => [...(index ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : [])]),
    }))
  return { type: 'doc', version: 1, content: paragraphs }
}

/** Sends the edit; a comment answers with itself. */
export async function applyEdit(api: JiraApi, key: string, edit: LeadEdit): Promise<LeadComment | undefined> {
  const path = issuePath(key)
  if ('transition' in edit) {
    await jiraJson(api, `${path}/transitions`, { method: 'POST', body: { transition: { id: edit.transition } }, write: true })
  } else if ('assignee' in edit) {
    await jiraJson(api, `${path}/assignee`, { method: 'PUT', body: { accountId: edit.assignee }, write: true })
  } else if ('priority' in edit) {
    await jiraJson(api, path, { method: 'PUT', body: { fields: { priority: { id: edit.priority } } }, write: true })
  } else {
    return comment(
      await jiraJson<RawComment>(api, `${path}/comment`, { method: 'POST', body: { body: textToAdf(edit.comment) }, write: true }),
    )
  }
  return undefined
}
