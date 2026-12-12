// Live updates: the server streams `{kind, id?, version?}` whenever a content file changes, whoever changed it (this app,
// the CLI, an agent). Each event invalidates the queries of that kind, so the cache refetches; there is no
// second client store. Query keys therefore start with the content kind: `['todos', …]`, `['notes', id]`.
// A Markdown item's event carries the version it has now: a query already holding that item at that version (the
// answer to this window's own save) is left alone.
// The work overview's sources arrive the same way, as `{ kind: 'activity', id: source }`, and the Lead section's tree
// as `{ kind: 'lead' }`.
import { useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { applyChange, type LiveChange } from './apply-change'
import { CLIENT, LIVE_READY } from './client'

/** Tells the server whether this window shows the app. It owns the polling schedule; the window only reports. */
function reportVisibility() {
  void fetch('/api/activity/visibility', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client: CLIENT, visible: document.visibilityState === 'visible' }),
    // Still sent when the window is closing.
    keepalive: true,
  }).catch(() => {})
}

/** Keeps every content query current while the app is open. Mounted once, inside the QueryClientProvider. */
export function LiveUpdates() {
  const queryClient = useQueryClient()

  useEffect(() => {
    const events = new EventSource(`/api/events?client=${CLIENT}`)
    events.addEventListener('message', (event) => {
      void applyChange(queryClient, JSON.parse(event.data as string) as LiveChange)
    })
    // `ready` starts every connection, the first and each reconnect: changes made while the stream was down
    // (or before it was up) were never sent, so everything shown is refetched. The server knows this window
    // only from its stream, so it reports its visibility again.
    events.addEventListener('ready', () => {
      reportVisibility()
      window.dispatchEvent(new Event(LIVE_READY))
      void queryClient.invalidateQueries()
    })
    document.addEventListener('visibilitychange', reportVisibility)
    return () => {
      document.removeEventListener('visibilitychange', reportVisibility)
      events.close()
    }
  }, [queryClient])

  return null
}
