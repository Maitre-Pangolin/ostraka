// A fake Jira for the Lead section, shaped like real Jira Cloud answers (REST API v3 through the gateway): field ids
// found by schema type, issue types with hierarchy levels, `search/jql` with `nextPageToken` paging. Every key, id,
// name and value here is made up.
import type { FakeResponse } from './fake-clock.ts'

export const CLOUD_ID = '0b6e4f0a-3c1d-4e7b-9a8f-2d5c6b7a8e9f'
export const GATEWAY = `https://api.atlassian.com/ex/jira/${CLOUD_ID}/rest/api/3`
export const TEAM_ID = '7d3c2b1a-0f9e-4d8c-b7a6-5e4d3c2b1a09'
export const SITE = 'https://acme.atlassian.test'
export const EMAIL = 'me@acme.test'

export const FIELD_IDS = {
  team: 'customfield_10850',
  sprint: 'customfield_10020',
  development: 'customfield_10510',
  rank: 'customfield_10019',
}

/** `GET field`: the four custom fields among others, their ids differing per site. */
export const FIELDS = [
  { id: 'summary', name: 'Summary', custom: false, schema: { type: 'string', system: 'summary' } },
  {
    id: FIELD_IDS.development,
    name: 'Development',
    schema: { type: 'any', custom: 'com.atlassian.jira.plugins.jira-development-integration-plugin:devsummarycf', customId: 10510 },
  },
  {
    id: FIELD_IDS.team,
    name: 'Team',
    schema: { type: 'team', custom: 'com.atlassian.jira.plugin.system.customfieldtypes:atlassian-team', customId: 10850 },
  },
  { id: FIELD_IDS.rank, name: 'Rank', schema: { type: 'any', custom: 'com.pyxis.greenhopper.jira:gh-lexo-rank', customId: 10019 } },
  {
    id: FIELD_IDS.sprint,
    name: 'Sprint',
    schema: { type: 'array', items: 'json', custom: 'com.pyxis.greenhopper.jira:gh-sprint', customId: 10020 },
  },
]

/** `GET issuetype`: the RMI type is level 2; another project's level-0 type shares its name. */
export const TYPES = {
  rmi: { id: '10900', name: 'Roadmap Item', subtask: false, hierarchyLevel: 2 },
  epic: { id: '10000', name: 'Epic', subtask: false, hierarchyLevel: 1 },
  story: { id: '10001', name: 'Story', subtask: false, hierarchyLevel: 0 },
  task: { id: '10002', name: 'Task', subtask: false, hierarchyLevel: 0 },
  bug: { id: '10004', name: 'Bug', subtask: false, hierarchyLevel: 0 },
  otherRmi: { id: '11900', name: 'Roadmap Item', subtask: false, hierarchyLevel: 0 },
  subtask: { id: '10003', name: 'Sub-task', subtask: true, hierarchyLevel: -1 },
}

/** `GET priority`, in Jira's order. */
export const PRIORITIES = ['Escalation', 'Highest', 'High', 'Medium', 'Low', 'Lowest', 'None'].map((name, index) => ({
  id: name === 'Escalation' ? '10000' : name === 'None' ? '10001' : String(index),
  name,
  iconUrl: `${SITE}/images/icons/priorities/${name.toLowerCase()}.svg`,
}))

const STATUSES: Record<string, { id: string; category: 'new' | 'indeterminate' | 'done' }> = {
  Backlog: { id: '10100', category: 'new' },
  'To Do': { id: '10101', category: 'new' },
  'In Progress': { id: '10210', category: 'indeterminate' },
  Review: { id: '10004', category: 'indeterminate' },
  Blocked: { id: '10005', category: 'indeterminate' },
  Closed: { id: '6', category: 'done' },
  Execute: { id: '10220', category: 'indeterminate' },
}

export const SPRINTS = {
  active: {
    id: 900,
    name: 'Team 8',
    state: 'active',
    boardId: 42,
    goal: 'Ship it',
    startDate: '2026-11-23T19:57:52.646Z',
    endDate: '2026-12-18T22:00:00.000Z',
  },
  closed: {
    id: 899,
    name: 'Team 7',
    state: 'closed',
    boardId: 42,
    startDate: '2026-11-10T19:43:25.507Z',
    endDate: '2026-11-20T05:00:00.000Z',
    completeDate: '2026-11-23T19:41:45.367Z',
  },
  refinement: { id: 880, name: 'Refinement', state: 'future', boardId: 42, goal: '' },
  otherBoard: { id: 870, name: 'Grooming', state: 'future', boardId: 22, goal: '' },
}

export type FakeIssue = {
  key: string
  type: keyof typeof TYPES
  summary?: string
  status?: string
  parent?: string
  assignee?: { accountId: string; displayName: string }
  priority?: string
  sprints?: object[]
  /** The Development field's MR summary, as Jira caches it. */
  mrs?: { count: number; state: string; open: boolean }
  /** Set on every issue by default; false leaves the Team field empty. */
  team?: boolean
}

/** The Development field as `search/jql` gives it: a Java-ish map string whose `json=` part holds the summary. */
export function developmentValue(mrs: FakeIssue['mrs']): string {
  const summary = {
    repository: { overall: { count: 3, lastUpdated: '2026-11-02T10:51:39.000-0500', dataType: 'repository' }, byInstanceType: {} },
    ...(mrs && {
      pullrequest: {
        overall: {
          count: mrs.count,
          lastUpdated: '2026-12-10T13:03:14.428-0500',
          stateCount: mrs.count,
          state: mrs.state,
          dataType: 'pullrequest',
          open: mrs.open,
        },
        byInstanceType: { 'oAuth-gitlab-jira-connect-gitlab.com': { count: mrs.count, name: 'GitLab' } },
      },
    }),
  }
  const head = mrs ? `pullrequest={dataType=pullrequest, state=${mrs.state}, stateCount=${mrs.count}}, ` : ''
  return `{${head}repository={count=3, dataType=repository}, json=${JSON.stringify({ cachedValue: { errors: [], summary }, isStale: true })}}`
}

/** An issue as Jira answers it, with the fields asked for. */
export function rawIssue(issue: FakeIssue, index: number, byKey: Map<string, FakeIssue>) {
  const type = TYPES[issue.type]
  const status = issue.status ?? 'To Do'
  const parent = issue.parent ? byKey.get(issue.parent) : undefined
  return {
    expand: 'renderedFields,names,schema,operations,editmeta,changelog,versionedRepresentations',
    id: String(200_000 + index),
    self: `${GATEWAY}/issue/${200_000 + index}`,
    key: issue.key,
    fields: {
      summary: issue.summary ?? `Summary of ${issue.key}`,
      status: {
        name: status,
        id: STATUSES[status]!.id,
        statusCategory: { id: 4, key: STATUSES[status]!.category, colorName: 'yellow', name: status },
      },
      issuetype: { ...type, self: `${GATEWAY}/issuetype/${type.id}`, iconUrl: `${SITE}/icon/${type.id}.svg` },
      assignee: issue.assignee
        ? {
            ...issue.assignee,
            emailAddress: `${issue.assignee.accountId}@acme.test`,
            avatarUrls: {},
            active: true,
            timeZone: 'America/Toronto',
          }
        : null,
      priority: PRIORITIES.find((priority) => priority.name === (issue.priority ?? 'None')),
      ...(parent && {
        parent: {
          id: '1',
          key: parent.key,
          fields: { summary: parent.summary ?? `Summary of ${parent.key}`, issuetype: TYPES[parent.type] },
        },
      }),
      [FIELD_IDS.team]:
        issue.team === false
          ? null
          : {
              id: TEAM_ID,
              name: 'Team Pangolin',
              avatarUrl: `${SITE}/team.svg`,
              isVisible: true,
              isVerified: false,
              title: 'Team Pangolin',
              isShared: true,
            },
      [FIELD_IDS.sprint]: issue.sprints ?? null,
      [FIELD_IDS.development]: developmentValue(issue.mrs),
      [FIELD_IDS.rank]: `0|i0${String(index).padStart(4, '0')}:`,
    },
  }
}

const listIn = (jql: string, clause: string) => {
  const match = new RegExp(`${clause} in \\(([^)]*)\\)`).exec(jql)
  return match ? match[1]!.split(',').map((part) => part.trim()) : undefined
}

/** Answers `search/jql` for the issues given, as Jira would: the Team filter, `issuetype in`, `parent in`, `parent is EMPTY`. */
/** The work items' global transitions, each named after its target, as Jira lists them. */
export const WORK_TRANSITIONS = ['Backlog', 'To Do', 'In Progress', 'Review', 'Blocked', 'Closed'].map((name, index) => ({
  id: String(11 + index * 10),
  name,
  to: { self: `${GATEWAY}/status/${STATUSES[name]!.id}`, name, id: STATUSES[name]!.id, statusCategory: { key: STATUSES[name]!.category } },
  hasScreen: false,
  isGlobal: true,
  isInitial: false,
  isAvailable: true,
  isConditional: false,
  isLooped: false,
}))

export const DESCRIPTION = {
  type: 'doc',
  version: 1,
  content: [
    { type: 'heading', attrs: { level: 2 }, content: [{ type: 'text', text: 'Why' }] },
    { type: 'paragraph', content: [{ type: 'text', text: 'Payroll needs it.', marks: [{ type: 'strong' }] }] },
  ],
}

type Comment = { id: string; author: { accountId: string; displayName: string }; body: unknown; created: string; updated: string }

/**
 * Answers like Jira for the issues given, changing them on edits. `scope: 'read'` is a token without
 * `write:jira-work`: the gateway refuses every write.
 */
export function fakeJira(issues: FakeIssue[], { page = 100, scope = 'write' }: { page?: number; scope?: 'read' | 'write' } = {}) {
  const byKey = new Map(issues.map((issue) => [issue.key, issue]))
  const searches: { jql: string; fields: string[]; maxResults: number; nextPageToken?: string }[] = []
  const comments = new Map<string, Comment[]>()
  const writes: { method: string; path: string; body: unknown }[] = []
  const respond = (url: URL, init: RequestInit): FakeResponse => {
    const path = url.pathname.replace(new URL(GATEWAY).pathname, '')
    const method = init.method ?? 'GET'
    const edited = /^\/issue\/([A-Z]+-\d+)(\/comment|\/transitions|\/assignee)?$/.exec(path)
    if (edited && method !== 'GET') {
      const body = init.body === undefined ? undefined : JSON.parse(String(init.body))
      writes.push({ method, path, body })
      if (scope === 'read') return { status: 401, body: { code: 401, message: 'Unauthorized; scope does not match' } }
      const issue = byKey.get(edited[1]!)
      if (!issue)
        return { status: 404, body: { errorMessages: ['Issue does not exist or you do not have permission to see it.'], errors: {} } }
      if (edited[2] === '/comment') {
        if (!body?.body) return { status: 400, body: { errorMessages: [], errors: { comment: 'Comment body can not be empty!' } } }
        const comment = {
          id: String(90_000 + writes.length),
          author: { accountId: '712020:me', displayName: 'Me Myself' },
          body: body.body,
          created: '2026-11-02T10:00:00.000+0000',
          updated: '2026-11-02T10:00:00.000+0000',
        }
        comments.set(issue.key, [...(comments.get(issue.key) ?? []), comment])
        return { status: 201, body: comment }
      }
      if (edited[2] === '/transitions') {
        const transition = WORK_TRANSITIONS.find((candidate) => candidate.id === body?.transition?.id)
        if (!transition)
          return {
            status: 400,
            body: { errorMessages: [`Transition id '${body?.transition?.id}' is not valid for this issue.`], errors: {} },
          }
        issue.status = transition.name
        return { status: 204 }
      }
      if (edited[2] === '/assignee') {
        issue.assignee = body.accountId ? { accountId: body.accountId, displayName: `Name of ${body.accountId}` } : undefined
        return { status: 204 }
      }
      const priority = PRIORITIES.find((candidate) => candidate.id === body?.fields?.priority?.id)
      if (!priority) return { status: 400, body: { errorMessages: [], errors: { priority: 'Specify a valid priority.' } } }
      issue.priority = priority.name
      return { status: 204 }
    }
    if (edited?.[2] === '/comment') return { body: { startAt: 0, maxResults: 100, total: 0, comments: comments.get(edited[1]!) ?? [] } }
    if (edited?.[2] === '/transitions') return { body: { expand: 'transitions', transitions: WORK_TRANSITIONS } }
    if (path === '/field') return { body: FIELDS }
    if (path === '/issuetype') return { body: Object.values(TYPES) }
    if (path === '/priority') return { body: PRIORITIES }
    if (path === '/search/jql') {
      const body = JSON.parse(String(init.body)) as (typeof searches)[number]
      searches.push(body)
      const { jql } = body
      const types = listIn(jql, 'issuetype')
      const parents = listIn(jql, 'parent')
      const found = issues
        .map((issue, index) => ({ issue, index }))
        .filter(({ issue }) => {
          const project = /project = (\w+)/.exec(jql)?.[1]
          if (project && !issue.key.startsWith(`${project}-`)) return false
          if (jql.includes(`"Team[Team]" = "${TEAM_ID}"`) && issue.team === false) return false
          if (types && !types.includes(TYPES[issue.type].id)) return false
          if (parents && !parents.includes(issue.parent ?? '')) return false
          if (jql.includes('parent is EMPTY') && issue.parent) return false
          if (jql.includes('statusCategory != Done') && STATUSES[issue.status ?? 'To Do']!.category === 'done') return false
          return true
        })
      const start = Number(body.nextPageToken ?? 0)
      const size = Math.min(body.maxResults, page)
      const slice = found.slice(start, start + size)
      const isLast = start + size >= found.length
      return {
        body: {
          issues: slice.map(({ issue, index }) => rawIssue(issue, index, byKey)),
          isLast,
          ...(!isLast && { nextPageToken: String(start + size) }),
        },
      }
    }
    const issueMatch = /^\/issue\/([A-Z]+-\d+)$/.exec(path)
    if (issueMatch && (init.method ?? 'GET') === 'GET') {
      const index = issues.findIndex((issue) => issue.key === issueMatch[1])
      return index < 0
        ? { status: 404, body: { errorMessages: ['Issue does not exist or you do not have permission to see it.'], errors: {} } }
        : {
            body: {
              ...rawIssue(issues[index]!, index, byKey),
              fields: { ...rawIssue(issues[index]!, index, byKey).fields, description: DESCRIPTION },
            },
          }
    }
    return { status: 404, body: { errorMessages: [`No fake for ${init.method ?? 'GET'} ${path}`] } }
  }
  return { respond, searches, writes }
}
