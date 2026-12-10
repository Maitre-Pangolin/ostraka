// The work overview's API: each Activity source's latest data, and whether a window shows the app.
import { Hono } from 'hono'
import type { Activity } from './poller.ts'

/** Reads the GitLab and Jira tokens from the Keychain again (`liveCredentials().reload`). */
export type ReloadCredentials = () => Promise<void>

export function activityRoutes(activity: Activity, reloadCredentials?: ReloadCredentials) {
  const routes = new Hono()

  // Each Activity source's latest data, or why it is failing or off.
  routes.get('/', (c) => c.json({ sources: activity.statuses() }))

  // A window shows or hides the app: the server owns the schedule, the window only says whether it is seen.
  routes.post('/visibility', async (c) => {
    const body = (await c.req.json().catch(() => undefined)) as { client?: unknown; visible?: unknown } | undefined
    if (typeof body?.client !== 'string' || typeof body.visible !== 'boolean') {
      return c.json({ error: 'Expected { client: string, visible: boolean }' }, 400)
    }
    activity.setVisibility(body.client, body.visible)
    return c.body(null, 204)
  })

  // Refresh: the tokens read from the Keychain again (one prompt per item), then every source polled at once. Answers
  // with the statuses after it, as `GET /` would.
  routes.post('/refresh', async (c) => {
    await reloadCredentials?.()
    await activity.refresh()
    return c.json({ sources: activity.statuses() })
  })

  return routes
}
