// `/api/lead`: the Lead section's tree of the team's Jira work, and whether a window shows the section.
import { Hono, type Context } from 'hono'
import { SourceHttpError } from '../activity/http.ts'
import { SourceOffError } from '../activity/poller.ts'
import { NoWriteScopeError } from './jira-http.ts'
import type { LeadEdit } from './jira-issue.ts'
import { LeadEditError, type Lead } from './lead.ts'

/** Jira's keys, so a path segment can't reach another endpoint. */
const KEY = /^[A-Z][A-Z0-9_]*-\d+$/

const NUMERIC_ID = /^\d+$/

/** The body of an edit to `field`, checked; a string says what is wrong with it. */
function readEdit(field: string, body: unknown): LeadEdit | string {
  const value = (name: string) => (typeof body === 'object' && body !== null ? (body as Record<string, unknown>)[name] : undefined)
  if (field === 'transition') {
    const id = value('id')
    return typeof id === 'string' && NUMERIC_ID.test(id) ? { transition: id } : "Expected { id: the transition's id }"
  }
  if (field === 'assignee') {
    const accountId = value('accountId')
    return accountId === null || (typeof accountId === 'string' && accountId !== '')
      ? { assignee: accountId }
      : 'Expected { accountId: string | null }'
  }
  if (field === 'priority') {
    const id = value('id')
    return typeof id === 'string' && NUMERIC_ID.test(id) ? { priority: id } : "Expected { id: the priority's id }"
  }
  const text = value('text')
  if (typeof text !== 'string') return 'Expected { text: string }'
  return text.trim() ? { comment: text.trim() } : 'The comment is empty.'
}

function onLeadError(error: Error, c: Context) {
  if (error instanceof LeadEditError) return c.json({ error: error.message }, 400)
  if (error instanceof NoWriteScopeError) return c.json({ error: error.message }, 403)
  if (error instanceof SourceOffError) return c.json({ error: error.message }, 409)
  if (error instanceof SourceHttpError) return c.json({ error: error.message }, error.status === 404 ? 404 : 502)
  throw error
}

export function leadRoutes(lead: Lead) {
  const routes = new Hono()
  routes.onError(onLeadError)

  // The tree as last fetched, or why there is none.
  routes.get('/', (c) => c.json(lead.status()))

  // A window shows the Lead section (open and visible) or stops showing it: the server polls only while one does.
  routes.post('/visibility', async (c) => {
    const body = (await c.req.json().catch(() => undefined)) as { client?: unknown; visible?: unknown } | undefined
    if (typeof body?.client !== 'string' || typeof body.visible !== 'boolean') {
      return c.json({ error: 'Expected { client: string, visible: boolean }' }, 400)
    }
    lead.setVisibility(body.client, body.visible)
    return c.body(null, 204)
  })

  // Refresh: fetches the tree now, and answers with it.
  routes.post('/refresh', async (c) => {
    await lead.refresh()
    return c.json(lead.status())
  })

  // MR chips: the MRs GitLab links to these tickets, `?keys=ACME-1,ACME-2`.
  routes.get('/mrs', async (c) => {
    const keys = (c.req.query('keys') ?? '').split(',').filter((key) => KEY.test(key))
    return c.json(await lead.mergeRequests(keys))
  })

  // The side panel: an issue's description, comments and transitions, and whether edits can be saved.
  routes.get('/issues/:key', async (c) => {
    const key = c.req.param('key')
    if (!KEY.test(key)) return c.json({ error: `Not a Jira key: ${key}` }, 400)
    return c.json(await lead.issue(key))
  })

  // Edits, straight to Jira: a transition, the assignee (a team member or null), the priority, a plain-text comment.
  routes.on(['POST', 'PUT'], '/issues/:key/:field', async (c) => {
    const key = c.req.param('key')
    const field = c.req.param('field')
    if (!KEY.test(key) || !['transition', 'assignee', 'priority', 'comments'].includes(field)) return c.json({ error: 'Not found' }, 404)
    const change = readEdit(field, await c.req.json().catch(() => undefined))
    if (typeof change === 'string') return c.json({ error: change }, 400)
    return c.json(await lead.edit(key, change), field === 'comments' ? 201 : 200)
  })

  return routes
}
