// The Lead section's Jira reads: the team's whole tree, one `search/jql` per level (`parent in (…)`, paged), every
// query filtered on the Team field and the `lead.jql` scope. Field ids are found by schema type and issue types by
// hierarchy level, never by name: other projects have types with the same names at other levels.
import type { DevSummary, LeadData, LeadIssue, LeadPriority, LeadSprint, StatusCategory } from '@ostraka/core/lead'
import { statusCategory } from '../activity/jira.ts'
import { jiraJson, type JiraApi } from './jira-http.ts'

/** The tree stops growing at this many issues, with a warning. */
export const MAX_ISSUES = 2000
const PAGE = 100
/** Keys per `parent in (…)`, so a query stays short. */
const PARENTS_PER_QUERY = 50

/** The custom fields the Lead section reads, by schema type (their ids differ per site). */
const FIELD_TYPES = {
  team: 'com.atlassian.jira.plugin.system.customfieldtypes:atlassian-team',
  sprint: 'com.pyxis.greenhopper.jira:gh-sprint',
  development: 'com.atlassian.jira.plugins.jira-development-integration-plugin:devsummarycf',
  rank: 'com.pyxis.greenhopper.jira:gh-lexo-rank',
} as const

export type LeadFields = { -readonly [Name in keyof typeof FIELD_TYPES]?: string }

/** What the tree fetch needs to know about the site, looked up once. */
export type Discovery = {
  fields: LeadFields
  /** Issue type ids by hierarchy level. */
  typesAt: Map<number, string[]>
  priorities: LeadPriority[]
}

type Field = { id: string; schema?: { custom?: string } }
type IssueType = { id: string; hierarchyLevel?: number }

export async function discover(api: JiraApi): Promise<Discovery> {
  const [fieldList, types, priorities] = await Promise.all([
    jiraJson<Field[]>(api, '/field'),
    jiraJson<IssueType[]>(api, '/issuetype'),
    jiraJson<{ id: string; name: string }[]>(api, '/priority'),
  ])
  const fields: LeadFields = {}
  for (const [name, type] of Object.entries(FIELD_TYPES) as [keyof LeadFields, string][]) {
    const found = fieldList.find((field) => field.schema?.custom === type)
    if (found) fields[name] = found.id
  }
  const typesAt = new Map<number, string[]>()
  for (const type of types) {
    if (type.hierarchyLevel === undefined) continue
    typesAt.set(type.hierarchyLevel, [...(typesAt.get(type.hierarchyLevel) ?? []), type.id])
  }
  return { fields, typesAt, priorities: priorities.map(({ id, name }) => ({ id, name })) }
}

/** An issue as `search/jql` and `GET issue` answer it, with the row fields. */
export type RawIssue = {
  key: string
  fields: {
    summary: string
    status: { name: string; statusCategory: { key: string } }
    issuetype: { id: string; name: string; hierarchyLevel?: number }
    assignee?: { accountId: string; displayName: string } | null
    priority?: { id: string; name: string } | null
    parent?: { key: string } | null
    [field: string]: unknown
  }
}

type SprintValue = { id: number; name: string; state: string; boardId?: number; endDate?: string }

/** The row fields: everything the tree and the Team tab show, nothing more. */
export const rowFields = ({ fields }: Discovery) => [
  'summary',
  'status',
  'issuetype',
  'assignee',
  'priority',
  'parent',
  ...[fields.team, fields.sprint, fields.development, fields.rank].filter((id): id is string => id !== undefined),
]

/**
 * The Development field's summary of MRs: a string whose `json=` part holds `cachedValue.summary.pullrequest.overall`.
 * Undefined when it reports none.
 */
export function devSummary(value: unknown): DevSummary | undefined {
  if (typeof value !== 'string') return undefined
  const start = value.indexOf('{', value.indexOf('json='))
  if (value.indexOf('json=') < 0 || start < 0) return undefined
  // The JSON object ends where its braces balance; the string's own `}` follows it.
  let depth = 0
  let inString = false
  let end = -1
  for (let at = start; at < value.length && end < 0; at++) {
    const char = value[at]
    if (inString) {
      if (char === '\\') at++
      else if (char === '"') inString = false
    } else if (char === '"') inString = true
    else if (char === '{') depth++
    else if (char === '}' && --depth === 0) end = at
  }
  if (end < 0) return undefined
  try {
    const overall = JSON.parse(value.slice(start, end + 1))?.cachedValue?.summary?.pullrequest?.overall
    const count = Number(overall?.count)
    if (!count) return undefined
    return { count, state: String(overall.state ?? ''), open: overall.open === true }
  } catch {
    return undefined
  }
}

/** The open sprints the issues are in: the configured board's active one first, then its future ones, then others'. */
export function openSprints(values: SprintValue[], boardId: number | undefined): LeadSprint[] {
  const byId = new Map<number, SprintValue>()
  for (const value of values) if (value.state === 'active' || value.state === 'future') byId.set(value.id, value)
  const all = [...byId.values()]
  const actives = all.filter((sprint) => sprint.state === 'active')
  const byEnd = (a: SprintValue, b: SprintValue) => Date.parse(a.endDate ?? '') - Date.parse(b.endDate ?? '')
  const current = actives.find((sprint) => sprint.boardId === boardId) ?? actives.toSorted(byEnd)[0]
  const rest = all.filter((sprint) => sprint !== current)
  const ours = (sprint: SprintValue) => boardId !== undefined && sprint.boardId === boardId
  const ordered = [
    ...(current ? [current] : []),
    ...rest.filter((sprint) => ours(sprint) && sprint.state === 'future').toSorted((a, b) => a.id - b.id),
    ...rest.filter((sprint) => !ours(sprint) || sprint.state !== 'future').toSorted((a, b) => a.id - b.id),
  ]
  return ordered.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    state: sprint.state as LeadSprint['state'],
    board: ours(sprint) || sprint === current,
    ...(sprint.endDate && { endDate: sprint.endDate }),
  }))
}

const sprintValues = (raw: RawIssue, field: string | undefined): SprintValue[] =>
  field && Array.isArray(raw.fields[field]) ? (raw.fields[field] as SprintValue[]) : []

/** An issue as a row, its sprint the first of `sprints` (in their order) that it is in. */
export function toRow(raw: RawIssue, discovery: Discovery, sprints: LeadSprint[]): LeadIssue {
  const { fields } = raw
  const { fields: ids, typesAt } = discovery
  const level = fields.issuetype.hierarchyLevel ?? [...typesAt].find(([, typeIds]) => typeIds.includes(fields.issuetype.id))?.[0] ?? 0
  const inSprints = new Set(sprintValues(raw, ids.sprint).map((sprint) => sprint.id))
  const sprint = sprints.find((open) => inSprints.has(open.id))?.id
  const rank = ids.rank ? fields[ids.rank] : undefined
  const mrs = devSummary(ids.development ? fields[ids.development] : undefined)
  return {
    key: raw.key,
    summary: fields.summary,
    level,
    type: fields.issuetype.name,
    status: fields.status.name,
    category: statusCategory(fields.status.statusCategory.key) satisfies StatusCategory,
    ...(fields.assignee && { assignee: { accountId: fields.assignee.accountId, name: fields.assignee.displayName } }),
    ...(fields.priority && { priority: fields.priority.name }),
    ...(fields.parent && { parent: fields.parent.key }),
    ...(sprint !== undefined && { sprint }),
    ...(typeof rank === 'string' && { rank }),
    ...(mrs && { mrs }),
  }
}

type SearchAnswer = { issues: RawIssue[]; isLast?: boolean; nextPageToken?: string }

/** Drops a trailing ORDER BY, so the JQL can be combined with others. */
const whereOnly = (jql: string) => jql.replace(/\border\s+by\b[\s\S]*$/i, '').trim()

export type TreeSettings = { teamId: string; jql: string; rmiJql?: string; boardId?: number; site?: string }

/**
 * The whole tree at once, done items included: the RMIs (issue types at level 2), their Epics plus open Epics with no
 * parent, those Epics' work plus open work with no parent, then sub-tasks. Stops at `MAX_ISSUES`.
 */
export async function fetchTree(api: JiraApi, discovery: Discovery, settings: TreeSettings): Promise<LeadData> {
  const fields = rowFields(discovery)
  const base = `"Team[Team]" = "${settings.teamId}" AND (${whereOnly(settings.jql)})`
  const order = 'ORDER BY Rank ASC'
  const raws: RawIssue[] = []
  let capped = false

  const search = async (jql: string) => {
    const found: RawIssue[] = []
    let nextPageToken: string | undefined
    for (;;) {
      const room = MAX_ISSUES - raws.length - found.length
      if (room <= 0) {
        capped = true
        break
      }
      const answer = await jiraJson<SearchAnswer>(api, '/search/jql', {
        method: 'POST',
        body: { jql, fields, maxResults: Math.min(PAGE, room), ...(nextPageToken && { nextPageToken }) },
      })
      found.push(...answer.issues.slice(0, room))
      if (answer.issues.length > room) capped = true
      nextPageToken = answer.nextPageToken
      if (answer.isLast !== false || !nextPageToken) break
    }
    return found
  }
  const types = (level: number) => discovery.typesAt.get(level) ?? []
  const childrenOf = async (parents: RawIssue[]) => {
    const found: RawIssue[] = []
    for (let at = 0; at < parents.length; at += PARENTS_PER_QUERY) {
      const keys = parents.slice(at, at + PARENTS_PER_QUERY).map((parent) => parent.key)
      found.push(...(await search(`${base} AND parent in (${keys.join(', ')}) ${order}`)))
    }
    return found
  }
  const orphans = async (level: number) =>
    types(level).length
      ? search(`${base} AND issuetype in (${types(level).join(', ')}) AND parent is EMPTY AND statusCategory != Done ${order}`)
      : []
  const level = async (...parts: Promise<RawIssue[]>[]) => {
    const found = (await Promise.all(parts)).flat()
    // Keyed once: an issue found twice (an orphan that is also someone's child) counts once.
    const fresh = found.filter((raw, index) => found.findIndex((other) => other.key === raw.key) === index)
    const kept = fresh.slice(0, Math.max(0, MAX_ISSUES - raws.length))
    if (kept.length < fresh.length) capped = true
    raws.push(...kept)
    return kept
  }

  const rmiFilter = settings.rmiJql ? ` AND (${whereOnly(settings.rmiJql)})` : ''
  const rmis = types(2).length ? await level(search(`${base} AND issuetype in (${types(2).join(', ')})${rmiFilter} ${order}`)) : []
  const epics = await level(childrenOf(rmis), orphans(1))
  const work = await level(childrenOf(epics), orphans(0))
  await level(childrenOf(work))

  const sprints = openSprints(
    raws.flatMap((raw) => sprintValues(raw, discovery.fields.sprint)),
    settings.boardId,
  )
  const team = discovery.fields.team
    ? (raws.find((raw) => raw.fields[discovery.fields.team!])?.fields[discovery.fields.team] as { name?: string } | undefined)
    : undefined
  return {
    team: { id: settings.teamId, ...(team?.name && { name: team.name }) },
    issues: raws.map((raw) => toRow(raw, discovery, sprints)),
    sprints,
    priorities: discovery.priorities,
    // Set inside `search`, which TypeScript doesn't follow: read it as a boolean.
    ...((capped as boolean) ? { capped: raws.length } : {}),
    ...(settings.site && { site: settings.site }),
  }
}

/** One issue's row fields again, after an edit. */
export async function fetchRow(api: JiraApi, discovery: Discovery, key: string, sprints: LeadSprint[]): Promise<LeadIssue> {
  const raw = await jiraJson<RawIssue>(
    api,
    `/issue/${encodeURIComponent(key)}?${new URLSearchParams({ fields: rowFields(discovery).join(',') })}`,
  )
  return toRow(raw, discovery, sprints)
}
