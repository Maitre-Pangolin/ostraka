// The Lead section over the server API (`/api/lead`). The server fetches the team's Jira tree while a window shows the
// section, and says when it changed over live updates (`{ kind: 'lead' }`), which invalidates `['lead']`. The view
// only reports whether it is showing (`useLeadVisibility`); Refresh asks the server to fetch now.
import type { LeadComment, LeadIssue, LeadIssueDetails, LeadMergeRequest, LeadStatus, StatusCategory } from '@ostraka/core/lead'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { post, put, request } from '@/lib/api'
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

const issuePath = (key: string) => `/lead/issues/${encodeURIComponent(key)}`
const ISSUE = (key: string) => ['lead', 'issue', key] as const

/** The side panel's issue: description, comments, transitions, and whether edits can be saved. Refetched with the tree. */
export function useLeadIssue(key: string) {
  return useQuery({ queryKey: ISSUE(key), queryFn: () => request<LeadIssueDetails>(issuePath(key)) })
}

/** An edit from the side panel, with what the row shows once it is saved. */
export type IssueChange =
  | { field: 'transition'; id: string; status: string; category: StatusCategory }
  | { field: 'assignee'; accountId: string | null; name?: string }
  | { field: 'priority'; id: string; name: string }

function applied(issue: LeadIssue, change: IssueChange): LeadIssue {
  if (change.field === 'transition') return { ...issue, status: change.status, category: change.category }
  if (change.field === 'priority') return { ...issue, priority: change.name }
  const { assignee: _, ...rest } = issue
  return change.accountId ? { ...rest, assignee: { accountId: change.accountId, name: change.name ?? change.accountId } } : rest
}

/** Status, assignee and priority edits: straight to Jira, shown at once and rolled back if refused. */
export function useEditIssue(key: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (change: IssueChange) =>
      change.field === 'transition'
        ? post<LeadIssue>(`${issuePath(key)}/transition`, { id: change.id })
        : change.field === 'assignee'
          ? put<LeadIssue>(`${issuePath(key)}/assignee`, { accountId: change.accountId })
          : put<LeadIssue>(`${issuePath(key)}/priority`, { id: change.id }),
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: LEAD, exact: true })
      const before = queryClient.getQueryData<LeadStatus>(LEAD)
      queryClient.setQueryData<LeadStatus>(LEAD, (status) =>
        status?.data
          ? {
              ...status,
              data: { ...status.data, issues: status.data.issues.map((issue) => (issue.key === key ? applied(issue, change) : issue)) },
            }
          : status,
      )
      return { before }
    },
    onError: (_error, _change, context) => queryClient.setQueryData(LEAD, context?.before),
    // The tree and the issue's transitions, which depend on its status.
    onSettled: () => queryClient.invalidateQueries({ queryKey: LEAD }),
  })
}

/** A plain-text comment: shown at once, rolled back if Jira refuses it. */
export function useCommentIssue(key: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (text: string) => post<LeadComment>(`${issuePath(key)}/comments`, { text }),
    onMutate: async (text) => {
      await queryClient.cancelQueries({ queryKey: ISSUE(key) })
      const before = queryClient.getQueryData<LeadIssueDetails>(ISSUE(key))
      const pending: LeadComment = {
        id: 'pending',
        author: 'You',
        created: new Date().toISOString(),
        body: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
      }
      queryClient.setQueryData<LeadIssueDetails>(
        ISSUE(key),
        (details) => details && { ...details, comments: [...details.comments, pending] },
      )
      return { before }
    },
    onError: (_error, _text, context) => queryClient.setQueryData(ISSUE(key), context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ISSUE(key) }),
  })
}

/**
 * The MRs GitLab links to the tickets shown, for those whose Development field reports some. Refetched with the tree
 * (the server keeps them until its next fetch); the previous answer stays while new rows are asked about.
 */
export function useLeadMergeRequests(keys: string[]) {
  const sorted = [...new Set(keys)].toSorted()
  return useQuery({
    queryKey: ['lead', 'mrs', ...sorted],
    queryFn: () => request<Record<string, LeadMergeRequest[]>>(`/lead/mrs?${new URLSearchParams({ keys: sorted.join(',') })}`),
    enabled: sorted.length > 0,
    placeholderData: keepPreviousData,
  })
}
