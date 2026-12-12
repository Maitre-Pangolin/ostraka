// `/api/lead`: the Lead section's tree of the team's Jira work, and whether a window shows the section.
import { Hono } from 'hono'
import type { Lead } from './lead.ts'

export function leadRoutes(lead: Lead) {
  const routes = new Hono()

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

  return routes
}
