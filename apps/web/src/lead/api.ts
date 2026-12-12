// The Lead section over the server API (`/api/lead`). The server fetches the team's Jira tree while a window shows the
// section, and says when it changed over live updates (`{ kind: 'lead' }`), which invalidates `['lead']`. The view
// only reports whether it is showing (`useLeadVisibility`); Refresh asks the server to fetch now.
import type { LeadStatus } from '@ostraka/core/lead'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { post, request } from '@/lib/api'
import { CLIENT, LIVE_READY } from '@/lib/client'

const LEAD = ['lead'] as const

export function useLead() {
  return useQuery({ queryKey: LEAD, queryFn: () => request<LeadStatus>('/lead') })
}

/** Refresh: the server fetches the tree now and answers with it. */
export function useRefreshLead() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => post<LeadStatus>('/lead/refresh'),
    onSuccess: (answer) => queryClient.setQueryData(LEAD, answer),
  })
}

function report(visible: boolean) {
  void fetch('/api/lead/visibility', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client: CLIENT, visible }),
    // Still sent when the window is closing.
    keepalive: true,
  }).catch(() => {})
}

/**
 * While mounted, tells the server whether this window shows the Lead section: it fetches the tree every 3 minutes
 * while one does, never otherwise. Reported again when the window is shown or hidden, and when live updates reconnect.
 */
export function useLeadVisibility() {
  useEffect(() => {
    const now = () => report(document.visibilityState === 'visible')
    now()
    document.addEventListener('visibilitychange', now)
    window.addEventListener(LIVE_READY, now)
    return () => {
      document.removeEventListener('visibilitychange', now)
      window.removeEventListener(LIVE_READY, now)
      report(false)
    }
  }, [])
}
