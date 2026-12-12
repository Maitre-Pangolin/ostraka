// The Lead section's data: the team's Jira tree, held by the server and fetched again every 3 minutes while a window
// shows the Lead section, never otherwise. A window opening it gets a fresh load; Refresh fetches at once. Nothing is
// written to the content folder.
import type { Config } from '@ostraka/core/config-schema'
import type { LeadComment, LeadData, LeadIssue, LeadIssueDetails, LeadMergeRequest, LeadStatus } from '@ostraka/core/lead'
import type { Clock } from '../activity/clock.ts'
import type { Fetch } from '../activity/http.ts'
import { jiraConnection } from '../activity/jira.ts'
import { SourceOffError } from '../activity/poller.ts'
import type { Secret } from '../keychain.ts'
import { mergeRequestsFor } from './gitlab-mrs.ts'
import { NoWriteScopeError, type JiraApi } from './jira-http.ts'
import { applyEdit, issueDetails, probeWriteScope, type LeadEdit } from './jira-issue.ts'
import { discover, fetchRow, fetchTree, type Discovery, type TreeSettings } from './jira-tree.ts'

const MINUTE = 60_000
/** How often the tree is fetched again while a window shows the Lead section. */
export const LEAD_POLL_MS = 3 * MINUTE
/** Opening the Lead section fetches again unless the tree is fresher than this. */
const FRESH_MS = 30_000
/** At most this many tickets' MRs per ask, looked up this many at a time. */
const MAX_MR_KEYS = 200
const MR_CALLS_AT_ONCE = 4

export type LeadChange = { kind: 'lead' }
export type LeadListener = (change: LeadChange) => void

export type Lead = {
  status(): LeadStatus
  /** A window's live-updates stream opened; its disconnect forgets whether it showed the Lead section. */
  connect(client: string): () => void
  /** A window shows the Lead section (open and visible) or stops showing it. */
  setVisibility(client: string, visible: boolean): void
  /** Fetches the tree now and resolves once it has answered. */
  refresh(): Promise<void>
  subscribe(listener: LeadListener): () => void
  /** What the side panel loads on opening an issue, and whether edits can be saved. */
  issue(key: string): Promise<LeadIssueDetails>
  /**
   * Sends an edit to Jira, then reads the issue's row again and puts it in the tree (live updates tell the windows).
   * Answers with the new row, or the new comment.
   */
  edit(key: string, edit: LeadEdit): Promise<LeadIssue | LeadComment>
  /**
   * The MRs linked to these tickets, from GitLab, for the rows that show: only rows whose Development field reports
   * MRs go to GitLab. Kept until the tree is fetched again.
   */
  mergeRequests(keys: string[]): Promise<Record<string, LeadMergeRequest[]>>
  stop(): void
}

/** An edit refused before it reaches Jira, such as assigning someone outside the team. */
export class LeadEditError extends Error {}

export type LeadOptions = {
  fetch: Fetch
  /** Read at each call, so a token read again from the Keychain (the top bar's Refresh) applies at once. */
  token: () => Secret | undefined
  /** config.yml, read before each fetch so an edit applies without a restart. */
  config: () => Promise<Config>
  /** The GitLab token, read at each call like the Jira one. */
  gitlabToken: () => Secret | undefined
  /** The Jira account ids of the team's members (Persons flagged `team`): the only ones an issue is assigned to here. */
  team: () => Promise<string[]>
  clock: Clock
}

/** Where the tree comes from: off, with the reason, until Jira and the `lead` section are set up. */
export function leadSettings(config: Config, token: Secret | undefined, fetch: Fetch): { api: JiraApi; settings: TreeSettings } {
  const { api, authorization } = jiraConnection(config.jira, token)
  if (!config.lead?.team_id) throw new SourceOffError('No lead.team_id in config.yml.')
  if (!config.lead.jql) throw new SourceOffError('No lead.jql in config.yml.')
  return {
    api: { api, authorization, fetch },
    settings: {
      teamId: config.lead.team_id,
      jql: config.lead.jql,
      ...(config.lead.rmi_jql && { rmiJql: config.lead.rmi_jql }),
      ...(config.jira?.board_id !== undefined && { boardId: config.jira.board_id }),
      ...(config.jira?.site && { site: config.jira.site.replace(/\/+$/, '') }),
    },
  }
}

export function leadService({ fetch, token, gitlabToken, config, team, clock }: LeadOptions): Lead {
  const listeners = new Set<LeadListener>()
  /** Each window, and whether it shows the Lead section. */
  const windows = new Map<string, boolean>()
  /** Open live-update streams per window: a reconnecting window may open its new one before the old one closes. */
  const streams = new Map<string, number>()
  let discovery: Discovery | undefined
  let data: LeadData | undefined
  let updatedAt: number | undefined
  /** When the last fetch started, whatever it answered. */
  let lastRun: number | undefined
  let error: string | undefined
  let off: string | undefined
  let loading: Promise<void> | undefined
  let cancel: (() => void) | undefined
  let stopped = false
  /** Whether the token may edit, found once per token (the top bar's Refresh may read a new one). */
  let writable: { token: Secret | undefined; answer: LeadIssueDetails['writable'] } | undefined
  /** Rows edited while a fetch runs: its answer may predate them, so they are put back over it. */
  const editedDuringLoad = new Map<string, LeadIssue>()
  /** Each ticket's MRs from GitLab, until the tree is fetched again. */
  let mergeRequests = new Map<string, Promise<LeadMergeRequest[]>>()

  const putRow = (row: LeadIssue) => {
    if (data) data = { ...data, issues: data.issues.map((issue) => (issue.key === row.key ? row : issue)) }
  }

  const watched = () => [...windows.values()].some(Boolean)
  const notify = () => {
    for (const listener of listeners) listener({ kind: 'lead' })
  }

  /** Plans the next fetch while a window shows the section: `now`, or 3 minutes after the last one. */
  const schedule = (now = false) => {
    cancel?.()
    cancel = undefined
    if (stopped || !watched() || loading) return
    const due = now || lastRun === undefined ? clock.now() : lastRun + LEAD_POLL_MS
    cancel = clock.setTimeout(() => load(), Math.max(0, due - clock.now()))
  }

  const fetchOnce = async () => {
    lastRun = clock.now()
    try {
      const { api, settings } = leadSettings(await config(), token(), fetch)
      discovery ??= await discover(api)
      data = await fetchTree(api, discovery, settings)
      for (const row of editedDuringLoad.values()) putRow(row)
      mergeRequests = new Map()
      updatedAt = clock.now()
      error = undefined
      off = undefined
    } catch (failure) {
      if (failure instanceof SourceOffError) {
        off = failure.message
        data = undefined
        updatedAt = undefined
      } else {
        error = failure instanceof Error ? failure.message : String(failure)
        // The site may have changed (config.yml edited): look the fields up again next time.
        discovery = undefined
      }
    }
  }

  /** One fetch at a time: a call while one runs shares it. */
  const load = (): Promise<void> => {
    cancel?.()
    cancel = undefined
    loading ??= fetchOnce().finally(() => {
      loading = undefined
      editedDuringLoad.clear()
      if (stopped) return
      notify()
      schedule()
    })
    return loading
  }

  const changeWindows = (change: () => void) => {
    const before = watched()
    change()
    const after = watched()
    if (before === after) return
    // Opening the Lead section gets a fresh tree, unless one just arrived.
    schedule(after && (updatedAt === undefined || clock.now() - updatedAt > FRESH_MS))
  }

  return {
    status() {
      if (off !== undefined) return { state: 'off', reason: off, stale: false }
      const base = { ...(data && { data }), ...(updatedAt !== undefined && { updatedAt: new Date(updatedAt).toISOString() }) }
      if (error !== undefined) return { ...base, state: 'failing', reason: error, stale: data !== undefined }
      if (updatedAt === undefined) return { ...base, state: 'loading', stale: false }
      return { ...base, state: 'ok', stale: false }
    },
    connect(client) {
      streams.set(client, (streams.get(client) ?? 0) + 1)
      return () => {
        const left = (streams.get(client) ?? 1) - 1
        if (left > 0) return void streams.set(client, left)
        streams.delete(client)
        changeWindows(() => windows.delete(client))
      }
    },
    setVisibility(client, visible) {
      changeWindows(() => windows.set(client, visible))
    },
    refresh: () => load(),
    async issue(key) {
      const { api } = leadSettings(await config(), token(), fetch)
      const details = await issueDetails(api, key)
      const current = token()
      let answer = writable && writable.token === current ? writable.answer : undefined
      if (!answer) {
        answer = await probeWriteScope(api, key)
        writable = { token: current, answer }
      }
      return { ...details, writable: answer }
    },
    async mergeRequests(keys) {
      const base = (await config()).gitlab?.base_url
      const withMrs = new Set((data?.issues ?? []).filter((issue) => issue.mrs).map((issue) => issue.key))
      const wanted = [...new Set(keys)].filter((key) => withMrs.has(key)).slice(0, MAX_MR_KEYS)
      const found: Record<string, LeadMergeRequest[]> = {}
      // A few at a time, so a long list doesn't hit GitLab all at once.
      for (let at = 0; at < wanted.length; at += MR_CALLS_AT_ONCE) {
        await Promise.all(
          wanted.slice(at, at + MR_CALLS_AT_ONCE).map(async (key) => {
            let pending = mergeRequests.get(key)
            if (!pending) {
              pending = mergeRequestsFor(fetch, base, gitlabToken(), key)
              mergeRequests.set(key, pending)
              // A failure is not kept: the next ask tries again.
              pending.catch(() => mergeRequests.get(key) === pending && mergeRequests.delete(key))
            }
            found[key] = await pending
          }),
        )
      }
      return found
    },
    async edit(key, change) {
      const { api } = leadSettings(await config(), token(), fetch)
      if ('assignee' in change && change.assignee !== null && !(await team()).includes(change.assignee)) {
        throw new LeadEditError('Only a member of the team (a Person flagged team in the People directory) can be assigned here.')
      }
      let answer: LeadComment | undefined
      try {
        answer = await applyEdit(api, key, change)
      } catch (failure) {
        if (failure instanceof NoWriteScopeError) writable = { token: token(), answer: { ok: false, reason: failure.message } }
        throw failure
      }
      writable = { token: token(), answer: { ok: true } }
      if (answer) return answer
      discovery ??= await discover(api)
      const row = await fetchRow(api, discovery, key, data?.sprints ?? [])
      if (loading) editedDuringLoad.set(key, row)
      putRow(row)
      notify()
      return row
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => void listeners.delete(listener)
    },
    stop() {
      stopped = true
      cancel?.()
    },
  }
}
