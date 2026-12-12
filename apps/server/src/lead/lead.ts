// The Lead section's data: the team's Jira tree, held by the server and fetched again every 3 minutes while a window
// shows the Lead section, never otherwise. A window opening it gets a fresh load; Refresh fetches at once. Nothing is
// written to the content folder.
import type { Config } from '@ostraka/core/config-schema'
import type { LeadData, LeadStatus } from '@ostraka/core/lead'
import type { Clock } from '../activity/clock.ts'
import type { Fetch } from '../activity/http.ts'
import { jiraConnection } from '../activity/jira.ts'
import { SourceOffError } from '../activity/poller.ts'
import type { Secret } from '../keychain.ts'
import type { JiraApi } from './jira-http.ts'
import { discover, fetchTree, type Discovery, type TreeSettings } from './jira-tree.ts'

const MINUTE = 60_000
/** How often the tree is fetched again while a window shows the Lead section. */
export const LEAD_POLL_MS = 3 * MINUTE
/** Opening the Lead section fetches again unless the tree is fresher than this. */
const FRESH_MS = 30_000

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
  stop(): void
}

export type LeadOptions = {
  fetch: Fetch
  /** Read at each call, so a token read again from the Keychain (the top bar's Refresh) applies at once. */
  token: () => Secret | undefined
  /** config.yml, read before each fetch so an edit applies without a restart. */
  config: () => Promise<Config>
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

export function leadService({ fetch, token, config, clock }: LeadOptions): Lead {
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
