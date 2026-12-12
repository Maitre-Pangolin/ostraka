import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { loadConfig } from '@ostraka/core'
import type { LeadStatus } from '@ostraka/core/lead'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createApp, leadService, readCredentials, type ContentEvents } from '../src/index.ts'
import { fakeClock, fakeFetch } from './fake-clock.ts'
import { CLOUD_ID, DESCRIPTION, EMAIL, fakeJira, GATEWAY, SITE, SPRINTS, TEAM_ID, type FakeIssue } from './fake-jira.ts'
import { fakeKeychain, TOKENS } from './fake-keychain.ts'

const SECOND = 1000
const MINUTE = 60 * SECOND
const HOST = { host: '127.0.0.1:4747' }
const WRITE = { ...HOST, origin: 'http://127.0.0.1:4747', 'content-type': 'application/json' }

const CONFIG = `jira:
  site: ${SITE}
  cloud_id: ${CLOUD_ID}
  email: ${EMAIL}
  board_id: 42
lead:
  team_id: ${TEAM_ID}
  jql: project = TEAM ORDER BY created
  rmi_jql: statusCategory != Done
`

const ANA = { accountId: '712020:aaaa-1111', displayName: 'Ana Ruiz' }
const BEN = { accountId: '712020:bbbb-2222', displayName: 'Ben Okafor' }

/** RMI → Epics → work → sub-tasks, plus orphans, one item outside the team and one Epic with no RMI that is done. */
const ISSUES: FakeIssue[] = [
  { key: 'TEAM-1', type: 'rmi', status: 'Execute', summary: 'Compensation foundation' },
  { key: 'TEAM-10', type: 'epic', parent: 'TEAM-1', status: 'In Progress', summary: 'Application foundations' },
  { key: 'TEAM-11', type: 'epic', parent: 'TEAM-1', status: 'Closed' },
  { key: 'TEAM-12', type: 'epic', status: 'To Do', summary: 'Tech debt' },
  { key: 'TEAM-13', type: 'epic', status: 'Closed' },
  {
    key: 'TEAM-100',
    type: 'story',
    parent: 'TEAM-10',
    status: 'Review',
    assignee: ANA,
    priority: 'High',
    sprints: [SPRINTS.closed, SPRINTS.active],
    mrs: { count: 2, state: 'OPEN', open: true },
  },
  { key: 'TEAM-101', type: 'task', parent: 'TEAM-10', status: 'Closed', assignee: BEN, sprints: [SPRINTS.closed] },
  { key: 'TEAM-102', type: 'bug', parent: 'TEAM-12', status: 'To Do', sprints: [SPRINTS.otherBoard, SPRINTS.refinement] },
  { key: 'TEAM-103', type: 'story', status: 'Blocked', assignee: BEN, priority: 'Escalation', sprints: [SPRINTS.active] },
  { key: 'TEAM-104', type: 'story', parent: 'TEAM-10', status: 'Backlog', team: false },
  { key: 'TEAM-1000', type: 'subtask', parent: 'TEAM-100', status: 'In Progress', assignee: ANA, sprints: [SPRINTS.active] },
  { key: 'OTHER-5', type: 'otherRmi', status: 'To Do' },
]

const noEvents: ContentEvents = { subscribe: async () => () => {} }

let home: string
let stops: (() => void)[]

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'ostraka-home-'))
  stops = []
  await writeConfig(CONFIG)
})

afterEach(async () => {
  for (const stop of stops) stop()
  await rm(home, { recursive: true, force: true })
})

async function writeConfig(text: string) {
  await mkdir(join(home, '.config', 'ostraka'), { recursive: true })
  await writeFile(join(home, '.config', 'ostraka', 'config.yml'), text)
}

/** The server with the Lead section behind a fake Jira and a fake clock. */
async function setup(respond: Parameters<typeof fakeFetch>[0], { items = TOKENS }: { items?: Record<string, string> } = {}) {
  const time = fakeClock()
  const remote = fakeFetch(respond)
  const content = { env: { OSTRAKA_HOME: join(home, 'content') }, homeDir: home }
  const credentials = await readCredentials(fakeKeychain(items).keychain)
  const lead = leadService({
    fetch: remote.fetch,
    token: () => credentials.jira,
    gitlabToken: () => credentials.gitlab,
    team: async () => [ANA.accountId, BEN.accountId],
    config: () => loadConfig({ homeDir: home }),
    clock: time.clock,
  })
  stops.push(() => lead.stop())
  const app = createApp({ webDist: '/nonexistent', content, credentials, lead, events: noEvents })
  const status = async () => {
    const res = await app.request('/api/lead', { headers: HOST })
    expect(res.status).toBe(200)
    return (await res.json()) as LeadStatus
  }
  const openWindow = async (client: string) => {
    const stream = await app.request(`/api/events?client=${client}`, { headers: HOST })
    const reader = stream.body!.getReader()
    stops.push(() => void reader.cancel())
    await reader.read() // `ready`
    const report = async (visible: boolean) => {
      const res = await app.request('/api/lead/visibility', { method: 'POST', headers: WRITE, body: JSON.stringify({ client, visible }) })
      expect(res.status).toBe(204)
      await time.advance(0)
    }
    return {
      reader,
      show: () => report(true),
      hide: () => report(false),
      close: async () => (await reader.cancel(), await time.advance(0)),
    }
  }
  return { app, time, calls: remote.calls, status, openWindow }
}

const searchesIn = <Call extends { url: URL }>(calls: Call[]) => calls.filter((call) => call.url.pathname.endsWith('/search/jql'))

describe('Lead: fetching the tree', () => {
  it('fetches nothing until a window shows the Lead section', async () => {
    const jira = fakeJira(ISSUES)
    const { time, calls, status } = await setup(jira.respond)
    await time.advance(30 * MINUTE)
    expect(calls).toEqual([])
    expect(await status()).toEqual({ state: 'loading', stale: false })
  })

  it('fetches the whole tree one search per level, every query on the Team field and the scope, RMIs by type id', async () => {
    const jira = fakeJira(ISSUES)
    const { time, calls, openWindow } = await setup(jira.respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)

    const base = `"Team[Team]" = "${TEAM_ID}" AND (project = TEAM)`
    expect(jira.searches.map((search) => search.jql)).toEqual([
      `${base} AND issuetype in (10900) AND (statusCategory != Done) ORDER BY Rank ASC`,
      `${base} AND parent in (TEAM-1) ORDER BY Rank ASC`,
      `${base} AND issuetype in (10000) AND parent is EMPTY AND statusCategory != Done ORDER BY Rank ASC`,
      `${base} AND parent in (TEAM-10, TEAM-11, TEAM-12) ORDER BY Rank ASC`,
      `${base} AND issuetype in (10001, 10002, 10004, 11900) AND parent is EMPTY AND statusCategory != Done ORDER BY Rank ASC`,
      `${base} AND parent in (TEAM-100, TEAM-101, TEAM-102, TEAM-103) ORDER BY Rank ASC`,
    ])
    expect(jira.searches[0]!.fields).toEqual([
      'summary',
      'status',
      'issuetype',
      'assignee',
      'priority',
      'parent',
      'customfield_10850',
      'customfield_10020',
      'customfield_10510',
      'customfield_10019',
    ])
    // Field ids, issue types and priorities are looked up once; every call goes through the gateway with the token.
    for (const { url, init } of calls) {
      expect(url.href.startsWith(GATEWAY)).toBe(true)
      expect(new Headers(init.headers).get('authorization')).toBe(
        `Basic ${Buffer.from(`${EMAIL}:${TOKENS['ostraka-jira']}`).toString('base64')}`,
      )
    }
  })

  it('answers each issue as a row, with the open sprints in order and the team, priorities and site', async () => {
    const { time, openWindow, status } = await setup(fakeJira(ISSUES).respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)

    const answer = await status()
    expect(answer).toMatchObject({ state: 'ok', stale: false, updatedAt: '2026-11-02T09:00:00.000Z' })
    const data = answer.data!
    expect(data.team).toEqual({ id: TEAM_ID, name: 'Team Pangolin' })
    expect(data.site).toBe(SITE)
    expect(data.capped).toBeUndefined()
    expect(data.priorities.map((priority) => priority.name)).toEqual(['Escalation', 'Highest', 'High', 'Medium', 'Low', 'Lowest', 'None'])
    // The board's active sprint, then its future one, then another board's; closed sprints are left out.
    expect(data.sprints).toEqual([
      { id: 900, name: 'Team 8', state: 'active', board: true, endDate: '2026-12-18T22:00:00.000Z' },
      { id: 880, name: 'Refinement', state: 'future', board: true },
      { id: 870, name: 'Grooming', state: 'future', board: false },
    ])
    expect(data.issues.map((issue) => issue.key)).toEqual([
      'TEAM-1',
      'TEAM-10',
      'TEAM-11',
      'TEAM-12',
      'TEAM-100',
      'TEAM-101',
      'TEAM-102',
      'TEAM-103',
      'TEAM-1000',
    ])
    const byKey = new Map(data.issues.map((issue) => [issue.key, issue]))
    expect(byKey.get('TEAM-1')).toEqual({
      key: 'TEAM-1',
      summary: 'Compensation foundation',
      level: 2,
      type: 'Roadmap Item',
      status: 'Execute',
      category: 'indeterminate',
      priority: 'None',
      rank: '0|i00000:',
    })
    expect(byKey.get('TEAM-100')).toEqual({
      key: 'TEAM-100',
      summary: 'Summary of TEAM-100',
      level: 0,
      type: 'Story',
      status: 'Review',
      category: 'indeterminate',
      assignee: { accountId: ANA.accountId, name: 'Ana Ruiz' },
      priority: 'High',
      parent: 'TEAM-10',
      sprint: 900,
      rank: '0|i00005:',
      mrs: { count: 2, state: 'OPEN', open: true },
    })
    expect(byKey.get('TEAM-101')).not.toHaveProperty('sprint')
    expect(byKey.get('TEAM-102')!.sprint).toBe(880)
    expect(byKey.get('TEAM-1000')).toMatchObject({ level: -1, parent: 'TEAM-100', type: 'Sub-task' })
  })

  it('follows the next pages of a long search', async () => {
    const jira = fakeJira(ISSUES, { page: 2 })
    const { time, openWindow, status } = await setup(jira.respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)
    expect(jira.searches.filter((search) => search.jql.includes('parent in (TEAM-1)')).map((search) => search.nextPageToken)).toEqual([
      undefined,
    ])
    expect(jira.searches.filter((search) => search.jql.includes('parent in (TEAM-10,')).map((search) => search.nextPageToken)).toEqual([
      undefined,
      '2',
    ])
    expect((await status()).data!.issues).toHaveLength(9)
  })

  it('stops at 2,000 issues and says so', async () => {
    const many: FakeIssue[] = [
      { key: 'TEAM-1', type: 'rmi' },
      { key: 'TEAM-2', type: 'epic', parent: 'TEAM-1' },
      ...Array.from({ length: 2100 }, (_, index): FakeIssue => ({ key: `TEAM-${1000 + index}`, type: 'story', parent: 'TEAM-2' })),
    ]
    const { time, openWindow, status } = await setup(fakeJira(many).respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)
    const data = (await status()).data!
    expect(data.issues).toHaveLength(2000)
    expect(data.capped).toBe(2000)
  })
})

describe('Lead: when it fetches', () => {
  it('fetches again every 3 minutes while a window shows it, and stops once none does', async () => {
    const { time, calls, openWindow } = await setup(fakeJira(ISSUES).respond)
    const window = await openWindow('tab-1')
    await window.show()
    const rmiSearches = () => searchesIn(calls).filter((call) => String(call.init.body).includes('issuetype in (10900)')).length
    expect(rmiSearches()).toBe(1)
    await time.advance(3 * MINUTE - SECOND)
    expect(rmiSearches()).toBe(1)
    await time.advance(SECOND)
    expect(rmiSearches()).toBe(2)

    await window.hide()
    await time.advance(30 * MINUTE)
    expect(rmiSearches()).toBe(2)

    // Shown again: a fresh tree at once, then every 3 minutes.
    await window.show()
    expect(rmiSearches()).toBe(3)
    await time.advance(3 * MINUTE)
    expect(rmiSearches()).toBe(4)

    // The window closes: its stream ends, and nothing more is fetched.
    await window.close()
    await time.advance(30 * MINUTE)
    expect(rmiSearches()).toBe(4)
  })

  it('keeps the tree just fetched when the section opens again within seconds', async () => {
    const { time, calls, openWindow } = await setup(fakeJira(ISSUES).respond)
    const window = await openWindow('tab-1')
    await window.show()
    await window.hide()
    await time.advance(10 * SECOND)
    await window.show()
    expect(searchesIn(calls).filter((call) => String(call.init.body).includes('issuetype in (10900)'))).toHaveLength(1)
  })

  it('fetches at once on Refresh, answers with the tree and tells every window over live updates', async () => {
    const { app, time, calls, openWindow } = await setup(fakeJira(ISSUES).respond)
    const window = await openWindow('tab-1')
    const res = await app.request('/api/lead/refresh', { method: 'POST', headers: WRITE })
    expect(res.status).toBe(200)
    expect(((await res.json()) as LeadStatus).data!.issues).toHaveLength(9)
    expect(searchesIn(calls).length).toBeGreaterThan(0)
    const { value } = await window.reader.read()
    expect(new TextDecoder().decode(value)).toContain('"kind":"lead"')
    // Refreshing changes no content, so it schedules no Snapshot (it went through the API's write path).
    await time.advance(0)
  })
})

describe('Lead: not set up, or failing', () => {
  it.each([
    ['lead.team_id', CONFIG.replace(/  team_id: .*\n/, '')],
    ['lead.jql', CONFIG.replace(/  jql: .*\n/, '')],
    ['jira.cloud_id', CONFIG.replace(/  cloud_id: .*\n/, '')],
  ])('is off without %s, and calls nothing', async (key, config) => {
    await writeConfig(config)
    const { time, calls, openWindow, status } = await setup(fakeJira(ISSUES).respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)
    expect(calls).toEqual([])
    expect(await status()).toMatchObject({ state: 'off', reason: expect.stringContaining(key) })
  })

  it('is off without the ostraka-jira Keychain item', async () => {
    const { time, calls, openWindow, status } = await setup(fakeJira(ISSUES).respond, { items: {} })
    await (await openWindow('tab-1')).show()
    await time.advance(0)
    expect(calls).toEqual([])
    expect(await status()).toMatchObject({ state: 'off', reason: expect.stringContaining('ostraka-jira') })
  })

  it("keeps the last tree, marked stale, with Jira's reason while it fails", async () => {
    let failing = false
    const jira = fakeJira(ISSUES)
    const { time, openWindow, status } = await setup((url, init) =>
      failing && url.pathname.endsWith('/search/jql')
        ? { status: 400, body: { errorMessages: ["Field 'Team[Team]' does not exist."] } }
        : jira.respond(url, init),
    )
    await (await openWindow('tab-1')).show()
    failing = true
    await time.advance(3 * MINUTE)
    expect(await status()).toMatchObject({
      state: 'failing',
      stale: true,
      reason: "Jira answered 400. Field 'Team[Team]' does not exist.",
      updatedAt: '2026-11-02T09:00:00.000Z',
    })
    expect((await status()).data!.issues).toHaveLength(9)
  })

  it('refuses a visibility report that is not one', async () => {
    const { app } = await setup(fakeJira(ISSUES).respond)
    const res = await app.request('/api/lead/visibility', { method: 'POST', headers: WRITE, body: JSON.stringify({ visible: 'yes' }) })
    expect(res.status).toBe(400)
  })
})

/** The server with the tree loaded, and a call to the API. */
async function loaded(options: Parameters<typeof fakeJira>[1] = {}) {
  const jira = fakeJira(structuredClone(ISSUES), options)
  const server = await setup(jira.respond)
  const window = await server.openWindow('tab-1')
  await window.show()
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await server.app.request(`/api/lead${path}`, {
      method,
      headers: body === undefined ? HOST : WRITE,
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
    return { status: res.status, body: (await res.json()) as any }
  }
  return { ...server, jira, window, call }
}

describe('Lead: the side panel and its edits', () => {
  it("loads an issue's description, comments and transitions, and finds the token may edit without changing anything", async () => {
    const { call, jira } = await loaded()
    const { status, body } = await call('GET', '/issues/TEAM-100')
    expect(status).toBe(200)
    expect(body).toMatchObject({ key: 'TEAM-100', description: DESCRIPTION, comments: [], writable: { ok: true } })
    expect(body.transitions.map((transition: { to: string }) => transition.to)).toEqual([
      'Backlog',
      'To Do',
      'In Progress',
      'Review',
      'Blocked',
      'Closed',
    ])
    expect(body.transitions[5]).toEqual({ id: '61', name: 'Closed', to: 'Closed', category: 'done' })
    // The probe is a comment with no body, which Jira refuses: nothing was written.
    expect(jira.writes).toEqual([{ method: 'POST', path: '/issue/TEAM-100/comment', body: {} }])
    await call('GET', '/issues/TEAM-103')
    expect(jira.writes).toHaveLength(1)
  })

  it('says edits are unavailable, and why, when the token has no write:jira-work', async () => {
    const { call } = await loaded({ scope: 'read' })
    const { body } = await call('GET', '/issues/TEAM-100')
    expect(body.writable).toEqual({ ok: false, reason: expect.stringContaining('write:jira-work') })
    const refused = await call('POST', '/issues/TEAM-100/transition', { id: '61' })
    expect(refused).toEqual({ status: 403, body: { error: expect.stringContaining('write:jira-work') } })
  })

  it('transitions an issue, then puts its row read again in the tree and tells every window', async () => {
    const { call, window, jira } = await loaded()
    const { status, body } = await call('POST', '/issues/TEAM-100/transition', { id: '61' })
    expect(status).toBe(200)
    expect(body).toMatchObject({ key: 'TEAM-100', status: 'Closed', category: 'done', sprint: 900 })
    expect(jira.writes.at(-1)).toEqual({ method: 'POST', path: '/issue/TEAM-100/transitions', body: { transition: { id: '61' } } })
    const tree = await call('GET', '')
    expect(tree.body.data.issues.find((issue: { key: string }) => issue.key === 'TEAM-100').status).toBe('Closed')
    const { value } = await window.reader.read()
    expect(new TextDecoder().decode(value)).toContain('"kind":"lead"')
  })

  it('assigns a team member or nobody, and refuses anyone else', async () => {
    const { call, jira } = await loaded()
    expect((await call('PUT', '/issues/TEAM-102/assignee', { accountId: BEN.accountId })).body.assignee).toEqual({
      accountId: BEN.accountId,
      name: `Name of ${BEN.accountId}`,
    })
    expect((await call('PUT', '/issues/TEAM-102/assignee', { accountId: null })).body).not.toHaveProperty('assignee')
    const writes = jira.writes.length
    expect(await call('PUT', '/issues/TEAM-102/assignee', { accountId: '712020:someone-else' })).toEqual({
      status: 400,
      body: { error: expect.stringContaining('member of the team') },
    })
    expect(jira.writes).toHaveLength(writes)
  })

  it("sets the priority, with Jira's reason when it refuses", async () => {
    const { call } = await loaded()
    expect((await call('PUT', '/issues/TEAM-102/priority', { id: '10000' })).body.priority).toBe('Escalation')
    expect(await call('PUT', '/issues/TEAM-102/priority', { id: '99' })).toEqual({
      status: 502,
      body: { error: 'Jira answered 400. Specify a valid priority.' },
    })
  })

  it('posts a plain-text comment as ADF, and lists it after', async () => {
    const { call, jira } = await loaded()
    const posted = await call('POST', '/issues/TEAM-100/comments', { text: 'Blocked on the API.\nShould land tomorrow.\n\nThanks' })
    expect(posted.status).toBe(201)
    expect(jira.writes.at(-1)!.body).toEqual({
      body: {
        type: 'doc',
        version: 1,
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Blocked on the API.' },
              { type: 'hardBreak' },
              { type: 'text', text: 'Should land tomorrow.' },
            ],
          },
          { type: 'paragraph', content: [{ type: 'text', text: 'Thanks' }] },
        ],
      },
    })
    expect(posted.body).toMatchObject({ author: 'Me Myself', created: '2026-11-02T10:00:00.000+0000' })
    expect((await call('GET', '/issues/TEAM-100')).body.comments).toEqual([posted.body])
  })

  it('refuses an edit that is not one', async () => {
    const { call } = await loaded()
    expect((await call('POST', '/issues/TEAM-100/comments', { text: '  ' })).status).toBe(400)
    expect((await call('POST', '/issues/TEAM-100/transition', { id: 61 })).status).toBe(400)
    expect((await call('POST', '/issues/not-a-key/transition', { id: '61' })).status).toBe(404)
    expect((await call('POST', '/issues/TEAM-100/labels', { id: '61' })).status).toBe(404)
  })
})

describe('Lead: MR chips from GitLab', () => {
  const GITLAB = 'https://gitlab.example.test'
  const mr = (iid: number, title: string, fields: Record<string, unknown> = {}) => ({
    iid,
    title,
    web_url: `${GITLAB}/acme/api/-/merge_requests/${iid}`,
    state: 'opened',
    draft: false,
    source_branch: `feature/${iid}`,
    references: { short: `!${iid}`, full: `acme/api!${iid}` },
    ...fields,
  })

  it("finds the MRs naming a ticket, only for rows whose Development field reports some, and keeps them until the tree's next fetch", async () => {
    await writeConfig(`gitlab:\n  base_url: ${GITLAB}\n${CONFIG}`)
    const jira = fakeJira(structuredClone(ISSUES))
    const { app, time, calls, openWindow } = await setup((url, init) => {
      if (url.hostname !== 'gitlab.example.test') return jira.respond(url, init)
      expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${TOKENS['ostraka-gitlab']}`)
      return {
        body: [
          mr(809, 'TEAM-100: retry webhooks'),
          mr(810, 'Draft: more retries', { draft: true, source_branch: 'team-100-retries' }),
          mr(700, 'Older work', { state: 'merged', source_branch: 'feature/TEAM-100' }),
          mr(811, 'TEAM-1000 is a different ticket'),
        ],
      }
    })
    await (await openWindow('tab-1')).show()
    const ask = async () => (await app.request('/api/lead/mrs?keys=TEAM-100,TEAM-101,nonsense', { headers: HOST })).json()
    const gitlabCalls = () => calls.filter((call) => call.url.hostname === 'gitlab.example.test')

    expect(await ask()).toEqual({
      'TEAM-100': [
        {
          reference: 'acme/api!809',
          title: 'TEAM-100: retry webhooks',
          url: `${GITLAB}/acme/api/-/merge_requests/809`,
          state: 'opened',
          draft: false,
        },
        {
          reference: 'acme/api!810',
          title: 'Draft: more retries',
          url: `${GITLAB}/acme/api/-/merge_requests/810`,
          state: 'opened',
          draft: true,
        },
        { reference: 'acme/api!700', title: 'Older work', url: `${GITLAB}/acme/api/-/merge_requests/700`, state: 'merged', draft: false },
      ],
    })
    // TEAM-101's Development field reports no MR: GitLab isn't asked about it.
    expect(gitlabCalls().map((call) => Object.fromEntries(call.url.searchParams))).toEqual([
      { scope: 'all', search: 'TEAM-100', in: 'title', per_page: '20', order_by: 'updated_at' },
    ])
    await ask()
    expect(gitlabCalls()).toHaveLength(1)
    await time.advance(3 * MINUTE)
    await ask()
    expect(gitlabCalls()).toHaveLength(2)
  })

  it('says why when GitLab is not set up', async () => {
    const { app, time, openWindow } = await setup(fakeJira(structuredClone(ISSUES)).respond)
    await (await openWindow('tab-1')).show()
    await time.advance(0)
    const res = await app.request('/api/lead/mrs?keys=TEAM-100', { headers: HOST })
    expect(res.status).toBe(409)
    expect(await res.json()).toEqual({ error: 'No gitlab.base_url in config.yml.' })
  })
})
