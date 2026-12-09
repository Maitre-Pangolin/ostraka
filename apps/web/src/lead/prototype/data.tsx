// PROTOTYPE (#65), throwaway: made-up Jira data shaped like the team's (RMI → Epic → Story/Task/Bug → Sub-task),
// held in memory. Edits only change this in-memory copy; a reload resets it.
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'

export type Category = 'new' | 'indeterminate' | 'done'
export type Level = 2 | 1 | 0 | -1
export type IssueType = 'RMI' | 'Epic' | 'Story' | 'Task' | 'Bug' | 'Sub-task'
export type Priority = 'Highest' | 'High' | 'Medium' | 'Low' | 'None'
export const PRIORITIES: Priority[] = ['Highest', 'High', 'Medium', 'Low', 'None']

export type Comment = { author: string; at: string; body: string }

/** A GitLab merge request linked to the ticket (Jira's Development panel): its Reference, state and page. */
export type MergeRequest = { ref: string; title: string; state: 'opened' | 'merged' | 'closed'; draft?: true; url: string }

export type Issue = {
  key: string
  summary: string
  level: Level
  type: IssueType
  status: string
  category: Category
  assignee?: string
  priority: Priority
  parent?: string
  sprint?: string
  rank: number
  description: string
  comments: Comment[]
  mrs: MergeRequest[]
  /** A virtual group (No RMI, No Epic): not a Jira issue. */
  virtual?: true
}

export type Person = { id: string; name: string; initials: string; team: boolean }

export const PEOPLE: Person[] = [
  { id: 'me', name: 'You', initials: 'ME', team: true },
  { id: 'ana', name: 'Ana Ruiz', initials: 'AR', team: true },
  { id: 'ben', name: 'Ben Okafor', initials: 'BO', team: true },
  { id: 'chloe', name: 'Chloé Martin', initials: 'CM', team: true },
  { id: 'dev', name: 'Dev Patel', initials: 'DP', team: true },
  { id: 'eva', name: 'Eva Nowak', initials: 'EN', team: true },
  { id: 'sam', name: 'Sam Lee (Platform)', initials: 'SL', team: false },
]
export const TEAM = PEOPLE.filter((person) => person.team)
export const person = (id: string | undefined) => PEOPLE.find((p) => p.id === id)

export const ACTIVE_SPRINT = 'SNG Sprint 42'
export const FUTURE_SPRINTS = ['SNG Sprint 43', 'SNG Sprint 44']
export const SPRINT_DAYS_LEFT = 6

/** Each level's workflow: its statuses in order, with their category. */
const WORKFLOWS: Record<'rmi' | 'epic' | 'work', [string, Category][]> = {
  rmi: [
    ['Discovery', 'new'],
    ['Execute', 'indeterminate'],
    ['Done', 'done'],
  ],
  epic: [
    ['To Do', 'new'],
    ['In Progress', 'indeterminate'],
    ['Done', 'done'],
  ],
  // Backlog: not planned yet, so never in the active sprint. Blocked can be entered from, and left to, any status.
  work: [
    ['Backlog', 'new'],
    ['To Do', 'new'],
    ['In Progress', 'indeterminate'],
    ['In Review', 'indeterminate'],
    ['Blocked', 'indeterminate'],
    ['Done', 'done'],
  ],
}
const workflowOf = (issue: Issue) => (issue.level === 2 ? WORKFLOWS.rmi : issue.level === 1 ? WORKFLOWS.epic : WORKFLOWS.work)

/** The transitions Jira would offer from an issue's status: RMIs and Epics back one, forward one and Done; work items
 *  any other status (Backlog only outside the active sprint). */
export function transitions(issue: Issue): { name: string; to: string; category: Category }[] {
  const flow = workflowOf(issue)
  const at = flow.findIndex(([status]) => status === issue.status)
  const steps = issue.level > 0 ? [at - 1, at + 1, flow.length - 1] : flow.map((_, i) => i).filter((i) => !(flow[i][0] === 'Backlog' && issue.sprint === ACTIVE_SPRINT))
  const targets = new Set<number>(steps.filter((i) => i >= 0 && i < flow.length && i !== at))
  return [...targets].map((i) => ({ name: i < at ? `Back to ${flow[i][0]}` : `Move to ${flow[i][0]}`, to: flow[i][0], category: flow[i][1] }))
}

// A tiny seeded random, so the data is the same on every load.
let seed = 7
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
const pick = <T,>(list: T[]) => list[Math.floor(rand() * list.length)]

const RMIS = [
  'Shift-Based Compensation Management Foundation',
  'Self-Scheduling for Residents',
  'Schedule Publishing Overhaul',
]
const EPICS = [
  ['Application Foundations', 'Compensation Periods', 'Eligibility Rules Engine', 'Payment Exports'],
  ['Resident Availability Capture', 'Swap Requests', 'Approval Workflow'],
  ['Publishing Pipeline', 'Notifications 2.0', 'Calendar Sync'],
]
const WORK = [
  'Model compensation period entity',
  'API: list eligible shifts for a period',
  'Admin screen for rule sets',
  'Import physician activity from scheduler',
  'Lock a period once approved',
  'CSV export for payroll',
  'Audit trail for manual adjustments',
  'Permission checks for administrators',
  'Rounding rules for partial shifts',
  'Preview totals before approval',
  'Handle overlapping shifts',
  'Backfill historical periods',
  'Empty state for new organisations',
  'Feature flag and rollout plan',
  'Load test the calculation job',
  'Timezone handling across sites',
  'Error when a rule references a deleted shift type',
  'Duplicate rows in export after re-run',
]
const SUBTASKS = ['Backend', 'Frontend', 'Tests', 'Docs', 'Migration', 'Design review']

const DESCRIPTION = (summary: string) =>
  `## TL;DR\nDeliver **${summary}** as part of the current RMI.\n\n## Context\nToday administrators do this by hand in spreadsheets. This item replaces one step of that with a structured, reproducible flow.\n\n## Acceptance criteria\n- Works for every site in the pilot\n- Covered by integration tests\n- Documented in the admin guide`

function statusFor(issue: Pick<Issue, 'level'>, weights: [number, number, number]): [string, Category] {
  const flow = issue.level === 2 ? WORKFLOWS.rmi : issue.level === 1 ? WORKFLOWS.epic : WORKFLOWS.work
  const r = rand()
  if (r < weights[0]) return flow[flow.length - 1]
  // In flight: mostly In Progress, some In Review, a few Blocked.
  if (r < weights[0] + weights[1]) return issue.level > 0 ? pick(flow.filter(([, c]) => c === 'indeterminate')) : pick([flow[2], flow[2], flow[2], flow[3], flow[3], flow[4]])
  return issue.level > 0 ? flow[0] : flow[1]
}

function generate(): Issue[] {
  const issues: Issue[] = []
  let next = 10400
  let rank = 0
  const key = () => `SCHED-${next++}`
  const assignees = ['me', 'ana', 'ben', 'chloe', 'dev', 'eva', 'ana', 'ben', 'sam', undefined]
  const add = (partial: Omit<Issue, 'key' | 'rank' | 'description' | 'comments' | 'mrs' | 'status' | 'category'>, weights: [number, number, number]) => {
    const [status, category] = statusFor(partial, weights)
    const issue: Issue = {
      ...partial,
      key: key(),
      rank: rank++,
      status,
      category,
      description: DESCRIPTION(partial.summary),
      mrs: [],
      comments:
        rand() < 0.4
          ? [{ author: pick(['ana', 'ben', 'chloe']), at: '2026-12-03T10:12:00Z', body: 'Blocked on the rule-set API, should land tomorrow.' }]
          : [],
    }
    issues.push(issue)
    return issue
  }
  // Work in flight is in the active sprint; unstarted work is there, in a future sprint, or in the backlog.
  const sprintFor = (category: Category) =>
    category === 'done'
      ? rand() < 0.6
        ? ACTIVE_SPRINT
        : undefined
      : category === 'indeterminate' || rand() < 0.4
        ? ACTIVE_SPRINT
        : rand() < 0.6
          ? pick(FUTURE_SPRINTS)
          : undefined

  const addWork = (parent: string | undefined, weights: [number, number, number]) => {
    const type: IssueType = pick(['Story', 'Story', 'Story', 'Task', 'Bug'])
    const work = add({ summary: pick(WORK), level: 0, type, assignee: pick(assignees), priority: pick(PRIORITIES), parent }, weights)
    work.sprint = sprintFor(work.category)
    // Not planned yet: most unstarted work outside a sprint is still in Backlog.
    if (!work.sprint && work.status === 'To Do' && rand() < 0.7) work.status = 'Backlog'
    const subs = rand() < 0.4 ? 1 + Math.floor(rand() * 3) : 0
    for (let s = 0; s < subs; s++) {
      const sub = add(
        { summary: `${pick(SUBTASKS)}: ${work.summary.toLowerCase()}`, level: -1, type: 'Sub-task', assignee: work.assignee ?? pick(assignees), priority: work.priority, parent: work.key },
        work.category === 'done' ? [1, 0, 0] : [0.35, 0.3, 0.35],
      )
      sub.sprint = work.sprint
      // Outside the active sprint nothing has started: an open sub-task waits like its Story.
      if (work.sprint !== ACTIVE_SPRINT && sub.category !== 'done') Object.assign(sub, { status: work.status === 'Backlog' ? 'Backlog' : 'To Do', category: 'new' })
    }
  }

  RMIS.forEach((summary, r) => {
    const rmi = add({ summary, level: 2, type: 'RMI', priority: 'None' }, r === 2 ? [0, 0, 1] : [0, 1, 0])
    EPICS[r].forEach((epicSummary, e) => {
      const epicWeights: [number, number, number] = r === 0 && e === 0 ? [1, 0, 0] : r === 2 ? [0, 0.3, 0.7] : [0, 0.8, 0.2]
      const epic = add({ summary: epicSummary, level: 1, type: 'Epic', assignee: pick(['ana', 'ben', 'chloe', undefined]), priority: pick(PRIORITIES), parent: rmi.key }, epicWeights)
      const count = 3 + Math.floor(rand() * 5)
      for (let w = 0; w < count; w++)
        addWork(epic.key, epic.category === 'done' ? [0.85, 0.15, 0] : epic.category === 'new' ? [0, 0.1, 0.9] : [0.35, 0.35, 0.3])
    })
  })
  // Orphan work: Epics with no RMI, and work with no Epic.
  for (const summary of ['Tech debt Q4', 'On-call improvements']) {
    const epic = add({ summary, level: 1, type: 'Epic', assignee: 'dev', priority: 'Low' }, [0, 1, 0])
    for (let w = 0; w < 3; w++) addWork(epic.key, [0.2, 0.4, 0.4])
  }
  for (let w = 0; w < 5; w++) addWork(undefined, [0, 0.5, 0.5])
  // Merge requests, after everything else so the issues above stay the same.
  let iid = 780
  const repos = ['sched/scheduler-api', 'sched/scheduler-web', 'sched/compensation-engine']
  const mr = (issue: Issue, state: MergeRequest['state'], draft?: true): MergeRequest => {
    const repo = pick(repos)
    const n = iid++
    return { ref: `${repo}!${n}`, title: `${issue.key}: ${issue.summary}`, state, ...(draft && { draft }), url: `https://gitlab.example.com/${repo}/-/merge_requests/${n}` }
  }
  for (const issue of issues) {
    if (issue.level > 0) continue
    const r = rand()
    if (issue.status === 'In Review') issue.mrs = r < 0.2 ? [mr(issue, 'merged'), mr(issue, 'opened')] : [mr(issue, 'opened')]
    else if (issue.status === 'Blocked') issue.mrs = r < 0.35 ? [mr(issue, 'opened')] : []
    else if (issue.status === 'In Progress') issue.mrs = r < 0.45 ? [mr(issue, 'opened', true)] : []
    else if (issue.status === 'Done') issue.mrs = r < 0.7 ? [mr(issue, 'merged')] : []
    else if (r < 0.06) issue.mrs = [mr(issue, 'closed')]
  }
  return issues
}

export const NO_RMI = '__no-rmi'
export const NO_EPIC = '__no-epic'

const virtual = (key: string, summary: string, level: Level, parent?: string): Issue => ({
  key,
  summary,
  level,
  type: level === 2 ? 'RMI' : 'Epic',
  status: '',
  category: 'new',
  priority: 'None',
  rank: Number.MAX_SAFE_INTEGER,
  description: '',
  comments: [],
  mrs: [],
  virtual: true,
  ...(parent && { parent }),
})

/** The tree's parent of each issue: orphans go under No RMI / No Epic. */
function treeParent(issue: Issue): string | undefined {
  if (issue.virtual) return issue.parent
  if (issue.parent) return issue.parent
  if (issue.level === 1) return NO_RMI
  if (issue.level === 0) return NO_EPIC
  return undefined
}

export type Tree = {
  byKey: Map<string, Issue>
  roots: Issue[]
  children: (key: string) => Issue[]
  /** Leaf-ish progress: done / total of direct children. */
  progress: (key: string) => { done: number; total: number }
  /** Done / in progress / to do among all level-0 work under a node. */
  workMix: (key: string) => { done: number; doing: number; todo: number }
  ancestors: (key: string) => Issue[]
  /** Whether a node shows: it matches the filter (or there is none), or only something under it does (then dimmed). */
  visible: (issue: Issue) => 'show' | 'dim' | 'hide'
  /** The filter's match, if one is set. */
  match?: (issue: Issue) => boolean
  descendants: (key: string) => Issue[]
}

export function buildTree(issues: Issue[], match?: (issue: Issue) => boolean): Tree {
  const all = [...issues]
  const orphanEpics = issues.some((i) => i.level === 1 && !i.parent && i.category !== 'done')
  const orphanWork = issues.some((i) => i.level === 0 && !i.parent && i.category !== 'done')
  if (orphanEpics || orphanWork) all.push(virtual(NO_RMI, 'No RMI', 2))
  if (orphanWork) all.push(virtual(NO_EPIC, 'No Epic', 1, NO_RMI))
  const byKey = new Map(all.map((issue) => [issue.key, issue]))
  const kids = new Map<string, Issue[]>()
  const roots: Issue[] = []
  for (const issue of all) {
    // Orphan work is open items only.
    if (!issue.virtual && !issue.parent && issue.level < 2 && issue.category === 'done') continue
    const parent = treeParent(issue)
    if (parent === undefined) roots.push(issue)
    else kids.set(parent, [...(kids.get(parent) ?? []), issue])
  }
  for (const list of kids.values()) list.sort((a, b) => a.rank - b.rank)
  roots.sort((a, b) => a.rank - b.rank)
  const children = (key: string) => kids.get(key) ?? []
  const descendants = (key: string): Issue[] => children(key).flatMap((child) => [child, ...descendants(child.key)])
  return {
    byKey,
    roots,
    children,
    descendants,
    progress: (key) => {
      const list = children(key).filter((c) => !c.virtual)
      return { done: list.filter((c) => c.category === 'done').length, total: list.length }
    },
    workMix: (key) => {
      const work = descendants(key).filter((d) => d.level === 0)
      return {
        done: work.filter((w) => w.category === 'done').length,
        doing: work.filter((w) => w.category === 'indeterminate').length,
        todo: work.filter((w) => w.category === 'new').length,
      }
    },
    ancestors: (key) => {
      const chain: Issue[] = []
      let at = byKey.get(key)
      while (at && treeParent(at)) {
        const up = byKey.get(treeParent(at)!)
        if (!up) break
        chain.unshift(up)
        at = up
      }
      return chain
    },
    match,
    visible: (issue) => {
      if (!match) return 'show'
      if (!issue.virtual && match(issue)) return 'show'
      if (!descendants(issue.key).some((d) => !d.virtual && match(d))) return 'hide'
      return issue.virtual ? 'show' : 'dim'
    },
  }
}

type Store = {
  issues: Issue[]
  update: (key: string, patch: Partial<Issue>) => void
  comment: (key: string, body: string) => void
  /** The last edit, shown in the state strip. */
  lastChange?: string
}

const StoreContext = createContext<Store | null>(null)

export function LeadStore({ children }: { children: ReactNode }) {
  const [issues, setIssues] = useState(generate)
  const [lastChange, setLastChange] = useState<string>()
  const store = useMemo<Store>(
    () => ({
      issues,
      lastChange,
      update: (key, patch) => {
        setIssues((list) => list.map((issue) => (issue.key === key ? { ...issue, ...patch } : issue)))
        setLastChange(`${key}: ${Object.entries(patch).map(([field, value]) => `${field} → ${value ?? 'Unassigned'}`).join(', ')}`)
      },
      comment: (key, body) => {
        setIssues((list) =>
          list.map((issue) => (issue.key === key ? { ...issue, comments: [...issue.comments, { author: 'me', at: new Date().toISOString(), body }] } : issue)),
        )
        setLastChange(`${key}: comment posted`)
      },
    }),
    [issues, lastChange],
  )
  return <StoreContext.Provider value={store}>{children}</StoreContext.Provider>
}

export function useLeadStore() {
  const store = useContext(StoreContext)
  if (!store) throw new Error('useLeadStore outside LeadStore')
  return store
}

export const jiraUrl = (key: string) => `https://example.atlassian.net/browse/${key}`
