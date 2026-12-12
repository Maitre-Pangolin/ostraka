// The Lead section's data and view logic: the team's Jira work as the server answers it, the view's state in the URL,
// the filter, the tree (RMI → Epic → Story/Task/Bug → sub-task) and the Team tab's grouping. Pure and free of Node and
// zod, so the server and the web app share it.

/** Jira's status category: `new` (to do), `indeterminate` (in progress) or `done`. */
export type StatusCategory = 'new' | 'indeterminate' | 'done'

/** MRs Jira's Development field knows of for an issue: how many, the overall state (OPEN, MERGED, DECLINED). */
export type DevSummary = { count: number; state: string; open: boolean }

/** One Jira issue as a row: the fields the tree and the Team tab show, nothing more. */
export type LeadIssue = {
  key: string
  summary: string
  /** Jira's hierarchy level: 2 RMI, 1 Epic, 0 Story, Task, Bug…, -1 sub-task. */
  level: number
  /** The issue type's name, such as "Story". */
  type: string
  status: string
  category: StatusCategory
  assignee?: { accountId: string; name: string }
  /** The priority's name, such as "High". */
  priority?: string
  /** The Parent field's key. */
  parent?: string
  /** Its open sprint's id (one of `LeadData.sprints`); absent in the backlog, or when its sprints are all closed. */
  sprint?: number
  /** Board order (LexoRank), compared as text. */
  rank?: string
  /** Absent when the Development field reports no MR. */
  mrs?: DevSummary
}

/** An open sprint some issue is in: the active one, or a future (undated) grooming bucket, maybe of another board. */
export type LeadSprint = {
  id: number
  name: string
  state: 'active' | 'future'
  /** Whether it is the configured board's (`jira.board_id`). */
  board: boolean
  endDate?: string
}

export type LeadPriority = { id: string; name: string }

/** The whole tree, as `GET /api/lead` answers it. */
export type LeadData = {
  team: { id: string; name?: string }
  /** Every issue fetched, done ones included, each level in board order. */
  issues: LeadIssue[]
  /** The sprint the Team tab shows (the configured board's active one), then every other open sprint, in order. */
  sprints: LeadSprint[]
  /** Jira's priorities in order, Escalation to None. */
  priorities: LeadPriority[]
  /** Set when the issue cap was hit: the tree holds this many and leaves the rest out. */
  capped?: number
  /** The Jira site, for links to an issue's page. */
  site?: string
}

/** `GET /api/lead`: the tree, or why there is none. Data from before a failure is kept, and marked stale. */
export type LeadStatus = {
  state: 'loading' | 'ok' | 'failing' | 'off'
  reason?: string
  data?: LeadData
  /** When data last arrived, as an ISO date. */
  updatedAt?: string
  stale: boolean
}

/** One Jira comment, its body as Atlassian Document Format. */
export type LeadComment = { id: string; author: string; created: string; body: unknown }

/** A transition the issue's workflow offers from its status, named after its target. */
export type LeadTransition = { id: string; name: string; to: string; category: StatusCategory }

/** What the side panel loads on opening: `GET /api/lead/issues/:key`. */
export type LeadIssueDetails = {
  key: string
  /** Atlassian Document Format; absent when there is none. */
  description?: unknown
  comments: LeadComment[]
  transitions: LeadTransition[]
  /** Whether edits can be saved: the token needs `write:jira-work`. */
  writable: { ok: true } | { ok: false; reason: string }
}

/** A merge request linked to a ticket, from GitLab: `GET /api/lead/mrs?keys=`. */
export type LeadMergeRequest = {
  /** `group/project!iid`. */
  reference: string
  title: string
  url: string
  state: 'opened' | 'merged' | 'closed'
  draft: boolean
}

// --- View state in the URL --------------------------------------------------------------------------------------

export const LEAD_FILTER_GROUPS = ['status', 'who', 'prio', 'type'] as const
export type LeadFilterGroup = (typeof LEAD_FILTER_GROUPS)[number]

/** `who` holds Jira account ids, `none` for Unassigned. */
export const UNASSIGNED = 'none'

/**
 * What the lists are narrowed to: per group, any of its values (`not`: none of them); groups combine with All (and),
 * or Any (or) with `any`. Nothing is hidden by default.
 */
export type LeadFilter = { [Group in LeadFilterGroup]?: string[] } & { not?: LeadFilterGroup[]; any?: true }

export type LeadView = LeadFilter & { tab?: 'team'; open?: string }

const strings = (raw: unknown) => {
  const list = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw]
  return [...new Set(list.filter((value): value is string => typeof value === 'string' && value !== ''))]
}

/** The filter in URL search params, checked: empty groups, `not` on an unset group and a lone group's `any` left out. */
export function parseLeadFilter(search: Record<string, unknown>): LeadFilter {
  const filter: LeadFilter = {}
  for (const group of LEAD_FILTER_GROUPS) {
    const values = strings(search[group])
    if (values.length) filter[group] = values
  }
  const not = strings(search.not).filter((group): group is LeadFilterGroup => filter[group as LeadFilterGroup] !== undefined)
  if (not.length) filter.not = not
  if ((search.any === true || search.any === 'true') && activeGroups(filter).length > 1) filter.any = true
  return filter
}

/** Router search params → the Lead view's state: the tab (Tree by default), the open issue and the filter. */
export function parseLeadView(search: Record<string, unknown>): LeadView {
  return {
    ...(search.tab === 'team' && { tab: 'team' as const }),
    ...(typeof search.open === 'string' && /^[A-Z][A-Z0-9_]*-\d+$/.test(search.open) && { open: search.open }),
    ...parseLeadFilter(search),
  }
}

export const activeGroups = (filter: LeadFilter) => LEAD_FILTER_GROUPS.filter((group) => filter[group]?.length)

const valueOf: Record<LeadFilterGroup, (issue: LeadIssue) => string | undefined> = {
  status: (issue) => issue.status,
  who: (issue) => issue.assignee?.accountId ?? UNASSIGNED,
  prio: (issue) => issue.priority,
  type: (issue) => issue.type,
}

/** Whether an issue matches the filter; undefined when nothing is chosen, so everything shows. */
export function leadMatcher(filter: LeadFilter): ((issue: LeadIssue) => boolean) | undefined {
  const groups = activeGroups(filter)
  if (!groups.length) return undefined
  const test = (issue: LeadIssue, group: LeadFilterGroup) => {
    const value = valueOf[group](issue)
    return (value !== undefined && filter[group]!.includes(value)) !== Boolean(filter.not?.includes(group))
  }
  return (issue) => (filter.any ? groups.some((group) => test(issue, group)) : groups.every((group) => test(issue, group)))
}

// --- The tree ---------------------------------------------------------------------------------------------------

/** The two groups that are not Jira issues: Epics with no RMI, and work with no Epic. */
export const NO_RMI = 'no-rmi'
export const NO_EPIC = 'no-epic'

export type LeadNode = LeadIssue & { virtual?: true }

const group = (key: string, summary: string, level: number, parent?: string): LeadNode => ({
  key,
  summary,
  level,
  type: level === 2 ? 'RMI' : 'Epic',
  status: '',
  category: 'new',
  virtual: true,
  ...(parent && { parent }),
})

/** A row's place in a filtered list: shown, shown dimmed (only something under it matches), or hidden. */
export type Visibility = 'show' | 'dim' | 'hide'

export type LeadTree = {
  byKey: Map<string, LeadNode>
  roots: LeadNode[]
  children(key: string): LeadNode[]
  descendants(key: string): LeadNode[]
  /** From the root down to its parent. */
  ancestors(key: string): LeadNode[]
  /** Done / total of its direct children (the groups' Jira issues). */
  progress(key: string): { done: number; total: number }
  visible(node: LeadNode): Visibility
  match?: (issue: LeadIssue) => boolean
}

/** Board order; issues Jira gave no rank keep the order they came in. */
export const byRank = (a: { rank?: string }, b: { rank?: string }) =>
  a.rank === undefined || b.rank === undefined ? 0 : a.rank < b.rank ? -1 : a.rank > b.rank ? 1 : 0

/**
 * The tree: RMIs as roots, each issue under its Parent, children in board order. Open Epics with no RMI and open
 * work with no Epic go under a No RMI root at the bottom (the work in its No Epic group); done ones are left out.
 */
export function buildLeadTree(issues: LeadIssue[], match?: (issue: LeadIssue) => boolean): LeadTree {
  const keys = new Set(issues.map((issue) => issue.key))
  const placed = new Map<string, string | undefined>()
  for (const issue of issues) {
    if (issue.parent && keys.has(issue.parent)) placed.set(issue.key, issue.parent)
    else if (issue.level >= 2) placed.set(issue.key, undefined)
    else if (issue.category === 'done' || issue.level < 0) continue
    else placed.set(issue.key, issue.level === 1 ? NO_RMI : NO_EPIC)
  }
  const nodes: LeadNode[] = issues.filter((issue) => placed.has(issue.key))
  const used = new Set(placed.values())
  if (used.has(NO_EPIC)) {
    nodes.push(group(NO_EPIC, 'No Epic', 1, NO_RMI))
    placed.set(NO_EPIC, NO_RMI)
  }
  if (used.has(NO_RMI) || used.has(NO_EPIC)) {
    nodes.push(group(NO_RMI, 'No RMI', 2))
    placed.set(NO_RMI, undefined)
  }

  const byKey = new Map(nodes.map((node) => [node.key, node]))
  const kids = new Map<string, LeadNode[]>()
  const roots: LeadNode[] = []
  for (const node of nodes) {
    const parent = placed.get(node.key)
    if (parent === undefined) roots.push(node)
    else kids.set(parent, [...(kids.get(parent) ?? []), node])
  }
  // The virtual groups come last: No Epic after a parentless Epic's siblings, No RMI after every RMI.
  const sort = (list: LeadNode[]) => list.toSorted((a, b) => Number(Boolean(a.virtual)) - Number(Boolean(b.virtual)) || byRank(a, b))
  for (const [key, list] of kids) kids.set(key, sort(list))

  const children = (key: string) => kids.get(key) ?? []
  const descendants = (key: string): LeadNode[] => children(key).flatMap((child) => [child, ...descendants(child.key)])
  const matchesUnder = new Map<string, boolean>()
  const anyMatchUnder = (key: string): boolean => {
    let found = matchesUnder.get(key)
    if (found === undefined) {
      found = children(key).some((child) => (!child.virtual && match!(child)) || anyMatchUnder(child.key))
      matchesUnder.set(key, found)
    }
    return found
  }

  return {
    byKey,
    roots: sort(roots),
    children,
    descendants,
    ancestors(key) {
      const chain: LeadNode[] = []
      for (let parent = placed.get(key); parent !== undefined; parent = placed.get(parent)) {
        const node = byKey.get(parent)
        if (!node) break
        chain.unshift(node)
      }
      return chain
    },
    progress(key) {
      const list = children(key).filter((child) => !child.virtual)
      return { done: list.filter((child) => child.category === 'done').length, total: list.length }
    },
    match,
    visible(node) {
      if (!match) return 'show'
      if (!node.virtual && match(node)) return 'show'
      if (!anyMatchUnder(node.key)) return 'hide'
      return node.virtual ? 'show' : 'dim'
    },
  }
}

/** Every node with a match somewhere under it: what a new filter opens, so no match hides in a folded row. */
export function leadingToMatches(tree: LeadTree): string[] {
  if (!tree.match) return []
  return [...tree.byKey.values()]
    .filter((node) => tree.visible(node) !== 'hide' && tree.descendants(node.key).some((d) => tree.visible(d) === 'show' && !d.virtual))
    .map((node) => node.key)
}

// --- Fold levels ------------------------------------------------------------------------------------------------

export const LEVEL_NAMES: Record<number, string> = { 2: 'RMI', 1: 'Epic', 0: 'Story', [-1]: 'Sub-task' }
export const LEVELS = [2, 1, 0, -1] as const

/** The nodes to open so the whole tree shows down to `level`, folded below it. */
export function openToLevel(tree: LeadTree, level: number): string[] {
  return [...tree.byKey.values()].filter((node) => node.level > level && tree.children(node.key).length).map((node) => node.key)
}

/** The open set with one node's subtree shown down to `level`, the rest of the tree as it was. */
export function openSubtreeTo(tree: LeadTree, open: ReadonlySet<string>, key: string, level: number): Set<string> {
  const next = new Set(open)
  const node = tree.byKey.get(key)
  if (node && node.level > level) next.add(key)
  for (const below of tree.descendants(key)) {
    if (below.level > level && tree.children(below.key).length) next.add(below.key)
    else next.delete(below.key)
  }
  return next
}

/** The open set with one node and everything under it folded. */
export function foldSubtree(tree: LeadTree, open: ReadonlySet<string>, key: string): Set<string> {
  const next = new Set(open)
  next.delete(key)
  for (const below of tree.descendants(key)) next.delete(below.key)
  return next
}

/** The deepest level showing under an open node, for its level chips; undefined when it is folded. */
export function depthUnder(tree: LeadTree, open: ReadonlySet<string>, key: string): number | undefined {
  const node = tree.byKey.get(key)
  if (!node || !open.has(key)) return undefined
  let deepest = node.level
  const walk = (at: string) => {
    for (const child of tree.children(at)) {
      deepest = Math.min(deepest, child.level)
      if (open.has(child.key)) walk(child.key)
    }
  }
  walk(key)
  return deepest
}

// --- The Team tab -----------------------------------------------------------------------------------------------

export type Horizon = 'sprint' | 'upcoming'

/** The work workflow's statuses the sprint breakdown counts, in order; any other status present follows them. */
export const SPRINT_STATUSES = ['To Do', 'In Progress', 'Review', 'Blocked', 'Closed'] as const

/** The sprint the Team tab shows: the configured board's active one (the server puts it first). */
export const activeSprint = (data: Pick<LeadData, 'sprints'>) => data.sprints.find((sprint) => sprint.state === 'active')

/** The team's Stories, Tasks and Bugs (level 0) in the active sprint, counted by status, whoever has them. */
export function sprintBreakdown(data: Pick<LeadData, 'issues' | 'sprints'>): { status: string; count: number }[] {
  const sprint = activeSprint(data)
  const counts = new Map<string, number>(SPRINT_STATUSES.map((status) => [status, 0]))
  if (!sprint) return []
  for (const issue of data.issues) {
    if (issue.level === 0 && issue.sprint === sprint.id) counts.set(issue.status, (counts.get(issue.status) ?? 0) + 1)
  }
  return [...counts].map(([status, count]) => ({ status, count }))
}

const CATEGORY_ORDER: Record<StatusCategory, number> = { indeterminate: 0, new: 1, done: 2 }

export type MemberWork = {
  /** Their work in the active sprint: in progress first, then to do, then done, each in board order. */
  sprint: LeadIssue[]
  /** Their open work elsewhere: each other open sprint in order, then Backlog. */
  upcoming: { name: string; items: LeadIssue[] }[]
  /** How many Stories, Tasks and Bugs are upcoming, whatever the filter. */
  upcomingCount: number
}

/**
 * One member's work items and sub-tasks (`assignee` undefined: Unassigned), split by horizon. The lists follow the
 * filter; the count doesn't.
 */
export function memberWork(
  data: Pick<LeadData, 'issues' | 'sprints'>,
  assignee: string | undefined,
  match?: (issue: LeadIssue) => boolean,
): MemberWork {
  const sprint = activeSprint(data)
  const mine = data.issues.filter((issue) => issue.level <= 0 && issue.assignee?.accountId === assignee)
  const shown = (list: LeadIssue[]) => (match ? list.filter(match) : list)
  const inSprint = mine.filter((issue) => sprint !== undefined && issue.sprint === sprint.id)
  const later = mine.filter((issue) => issue.category !== 'done' && (sprint === undefined || issue.sprint !== sprint.id)).toSorted(byRank)
  const buckets = [
    ...data.sprints
      .filter((other) => other.id !== sprint?.id)
      .map((other) => ({ name: other.name, items: shown(later.filter((issue) => issue.sprint === other.id)) })),
    {
      name: 'Backlog',
      items: shown(later.filter((issue) => issue.sprint === undefined || !data.sprints.some((other) => other.id === issue.sprint))),
    },
  ]
  return {
    sprint: shown(inSprint.toSorted((a, b) => CATEGORY_ORDER[a.category] - CATEGORY_ORDER[b.category] || byRank(a, b))),
    upcoming: buckets.filter((bucket) => bucket.items.length),
    upcomingCount: later.filter((issue) => issue.level === 0).length,
  }
}

/** Items under their Epic (found through the tree's parents), Epics in board order, No Epic last; each with its RMI. */
export function groupByEpic(tree: LeadTree, items: LeadIssue[]): { epic?: LeadNode; rmi?: LeadNode; items: LeadIssue[] }[] {
  const groups = new Map<string, { epic?: LeadNode; rmi?: LeadNode; items: LeadIssue[] }>()
  for (const item of items) {
    const chain = tree.ancestors(item.key)
    const epic = chain.find((node) => node.level === 1 && !node.virtual)
    const rmi = chain.find((node) => node.level === 2 && !node.virtual)
    const key = epic?.key ?? NO_EPIC
    const entry = groups.get(key) ?? { ...(epic && { epic }), ...(rmi && { rmi }), items: [] }
    entry.items.push(item)
    groups.set(key, entry)
  }
  return [...groups.values()].toSorted((a, b) => (a.epic ? (b.epic ? byRank(a.epic, b.epic) : -1) : b.epic ? 1 : 0))
}

/**
 * Each sub-task right after its Story when the Story is in the list too; the others keep their place. Sub-tasks are
 * indented one step either way.
 */
export function subTasksUnderParents<T extends LeadIssue>(items: T[]): { issue: T; indent: boolean }[] {
  const listed = new Set(items.map((item) => item.key))
  const underParent = (item: T) => item.level < 0 && item.parent !== undefined && listed.has(item.parent)
  return items
    .filter((item) => !underParent(item))
    .flatMap((item) => [item, ...items.filter((sub) => underParent(sub) && sub.parent === item.key)])
    .map((issue) => ({ issue, indent: issue.level < 0 }))
}
