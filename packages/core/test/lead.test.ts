import { describe, expect, it } from 'vitest'
import {
  buildLeadTree,
  depthUnder,
  foldSubtree,
  groupByEpic,
  leadingToMatches,
  leadMatcher,
  memberWork,
  NO_EPIC,
  NO_RMI,
  openSubtreeTo,
  openToLevel,
  parseLeadView,
  sprintBreakdown,
  subTasksUnderParents,
  type LeadIssue,
  type LeadSprint,
} from '../src/lead.ts'

const ANA = { accountId: 'acc-ana', name: 'Ana Ruiz' }
const BEN = { accountId: 'acc-ben', name: 'Ben Okafor' }

let rank = 0
const issue = (key: string, level: number, fields: Partial<LeadIssue> = {}): LeadIssue => ({
  key,
  summary: `Summary of ${key}`,
  level,
  type: { 2: 'Roadmap Item', 1: 'Epic', 0: 'Story', [-1]: 'Sub-task' }[level]!,
  status: 'To Do',
  category: 'new',
  rank: `0|a${String(rank++).padStart(4, '0')}:`,
  ...fields,
})

const ACTIVE: LeadSprint = { id: 42, name: 'Team 42', state: 'active', board: true, endDate: '2026-12-18T17:00:00.000Z' }
const REFINEMENT: LeadSprint = { id: 50, name: 'Refinement', state: 'future', board: true }
const OTHER: LeadSprint = { id: 60, name: 'Grooming', state: 'future', board: false }

const ISSUES: LeadIssue[] = [
  issue('T-1', 2, { status: 'Execute', category: 'indeterminate' }),
  issue('T-2', 2, { status: 'Discovery' }),
  issue('T-10', 1, { parent: 'T-1', status: 'In Progress', category: 'indeterminate' }),
  issue('T-11', 1, { parent: 'T-1', status: 'Closed', category: 'done' }),
  issue('T-12', 1, { status: 'To Do' }),
  issue('T-13', 1, { status: 'Closed', category: 'done' }),
  issue('T-100', 0, { parent: 'T-10', status: 'In Progress', category: 'indeterminate', assignee: ANA, priority: 'High', sprint: 42 }),
  issue('T-101', 0, { parent: 'T-10', status: 'Closed', category: 'done', assignee: BEN, priority: 'Low', sprint: 42 }),
  issue('T-102', 0, { parent: 'T-12', status: 'Review', category: 'indeterminate', assignee: ANA, type: 'Bug', sprint: 42 }),
  issue('T-103', 0, { status: 'To Do', priority: 'Medium', sprint: 50, assignee: ANA }),
  issue('T-104', 0, { status: 'Closed', category: 'done' }),
  issue('T-105', 0, { parent: 'T-10', status: 'Backlog', assignee: ANA }),
  issue('T-106', 0, { parent: 'T-10', status: 'To Do', assignee: ANA, sprint: 60, type: 'Task' }),
  issue('T-1000', -1, { parent: 'T-100', status: 'Blocked', category: 'indeterminate', assignee: BEN, sprint: 42 }),
  issue('T-1001', -1, { parent: 'T-100', status: 'To Do', assignee: ANA, sprint: 42 }),
]

const keys = (list: { key: string }[]) => list.map((item) => item.key)

describe('parseLeadView', () => {
  it('keeps the tab, the open issue and the filter, leaving out defaults, unknown values and lone toggles', () => {
    expect(parseLeadView({})).toEqual({})
    expect(parseLeadView({ tab: 'tree', open: 'not a key', status: [], any: true, not: ['status'] })).toEqual({})
    expect(
      parseLeadView({ tab: 'team', open: 'ACME-12', status: 'Blocked', who: ['acc-ana', 'none', 'acc-ana'], not: ['who', 'prio'] }),
    ).toEqual({
      tab: 'team',
      open: 'ACME-12',
      status: ['Blocked'],
      who: ['acc-ana', 'none'],
      not: ['who'],
    })
    expect(parseLeadView({ status: ['Review'], prio: ['High'], any: 'true' })).toMatchObject({ any: true })
  })
})

/** The keys of the issues a filter in URL search params keeps. */
const match = (search: Record<string, unknown>) => {
  const test = leadMatcher(parseLeadView(search))
  return test ? keys(ISSUES.filter(test)) : 'everything'
}

describe('leadMatcher', () => {
  it('matches everything without a filter', () => {
    expect(match({})).toBe('everything')
  })

  it('keeps any value of a group, and none of them inverted', () => {
    expect(match({ status: ['Review', 'Blocked'] })).toEqual(['T-102', 'T-1000'])
    expect(match({ who: ['none'], not: [] })).toEqual(['T-1', 'T-2', 'T-10', 'T-11', 'T-12', 'T-13', 'T-104'])
    expect(match({ type: ['Roadmap Item', 'Epic', 'Story', 'Sub-task'], not: ['type'] })).toEqual(['T-102', 'T-106'])
  })

  it('combines groups with All (and), or Any (or)', () => {
    expect(match({ who: ['acc-ana'], prio: ['High', 'Medium'] })).toEqual(['T-100', 'T-103'])
    expect(match({ who: ['acc-ben'], prio: ['Medium'], any: true })).toEqual(['T-101', 'T-103', 'T-1000'])
  })
})

describe('buildLeadTree', () => {
  it('nests by Parent in board order, with open orphans under No RMI and No Epic at the bottom', () => {
    const tree = buildLeadTree(ISSUES)
    expect(keys(tree.roots)).toEqual(['T-1', 'T-2', NO_RMI])
    expect(keys(tree.children('T-1'))).toEqual(['T-10', 'T-11'])
    expect(keys(tree.children('T-10'))).toEqual(['T-100', 'T-101', 'T-105', 'T-106'])
    expect(keys(tree.children('T-100'))).toEqual(['T-1000', 'T-1001'])
    // Done orphans (T-13, T-104) are left out.
    expect(keys(tree.children(NO_RMI))).toEqual(['T-12', NO_EPIC])
    expect(keys(tree.children(NO_EPIC))).toEqual(['T-103'])
    expect(keys(tree.ancestors('T-1001'))).toEqual(['T-1', 'T-10', 'T-100'])
    expect(keys(tree.ancestors('T-103'))).toEqual([NO_RMI, NO_EPIC])
    expect(tree.progress('T-10')).toEqual({ done: 1, total: 4 })
    expect(tree.progress(NO_RMI)).toEqual({ done: 0, total: 1 })
  })

  it('has no No RMI root when nothing is orphaned', () => {
    expect(keys(buildLeadTree(ISSUES.filter((i) => !['T-12', 'T-103', 'T-102'].includes(i.key))).roots)).toEqual(['T-1', 'T-2'])
  })

  it('dims a parent matching only through its children, and hides what leads to no match', () => {
    const tree = buildLeadTree(ISSUES, leadMatcher({ status: ['Blocked'] }))
    expect(['T-1', 'T-10', 'T-100', 'T-1000', 'T-1001', 'T-2', NO_RMI].map((key) => tree.visible(tree.byKey.get(key)!))).toEqual([
      'dim',
      'dim',
      'dim',
      'show',
      'hide',
      'hide',
      'hide',
    ])
    expect(leadingToMatches(tree).toSorted()).toEqual(['T-1', 'T-10', 'T-100'])
  })
})

describe('folding', () => {
  const tree = buildLeadTree(ISSUES)

  it('opens the whole tree down to a level', () => {
    expect(openToLevel(tree, 1).toSorted()).toEqual(['T-1', NO_RMI].toSorted())
    expect(openToLevel(tree, 0).toSorted()).toEqual(['T-1', 'T-10', 'T-12', NO_EPIC, NO_RMI].toSorted())
  })

  it("opens one row's subtree to a level, folds it, and tells how deep it shows", () => {
    const open = openSubtreeTo(tree, new Set([NO_RMI]), 'T-1', 0)
    expect([...open].toSorted()).toEqual(['T-1', 'T-10', NO_RMI].toSorted())
    expect(depthUnder(tree, open, 'T-1')).toBe(0)
    expect(depthUnder(tree, openSubtreeTo(tree, open, 'T-1', -1), 'T-1')).toBe(-1)
    expect([...foldSubtree(tree, open, 'T-1')]).toEqual([NO_RMI])
    expect(depthUnder(tree, new Set(), 'T-1')).toBeUndefined()
  })
})

describe('the Team tab', () => {
  const data = { issues: ISSUES, sprints: [ACTIVE, REFINEMENT, OTHER] }

  it("counts the team's Stories, Tasks and Bugs in the active sprint by status, in workflow order", () => {
    expect(sprintBreakdown(data)).toEqual([
      { status: 'To Do', count: 0 },
      { status: 'In Progress', count: 1 },
      { status: 'Review', count: 1 },
      { status: 'Blocked', count: 0 },
      { status: 'Closed', count: 1 },
    ])
    expect(sprintBreakdown({ issues: ISSUES, sprints: [REFINEMENT] })).toEqual([])
  })

  it("splits a member's work into the active sprint and Upcoming: other sprints in order, then Backlog", () => {
    const ana = memberWork(data, ANA.accountId)
    expect(keys(ana.sprint)).toEqual(['T-100', 'T-102', 'T-1001'])
    expect(ana.upcoming.map((bucket) => [bucket.name, keys(bucket.items)])).toEqual([
      ['Refinement', ['T-103']],
      ['Grooming', ['T-106']],
      ['Backlog', ['T-105']],
    ])
    expect(ana.upcomingCount).toBe(3)
    expect(keys(memberWork(data, undefined).sprint)).toEqual([])
  })

  it('narrows the lists with the filter but not the count', () => {
    const ana = memberWork(data, ANA.accountId, leadMatcher({ type: ['Task'] }))
    expect(ana.upcoming.map((bucket) => bucket.name)).toEqual(['Grooming'])
    expect(ana.upcomingCount).toBe(3)
  })

  it('groups items by Epic in board order, No Epic last, each with its RMI', () => {
    const tree = buildLeadTree(ISSUES)
    const groups = groupByEpic(
      tree,
      ISSUES.filter((i) => ['T-103', 'T-102', 'T-100', 'T-1000'].includes(i.key)),
    )
    expect(groups.map((g) => [g.epic?.key, g.rmi?.key, keys(g.items)])).toEqual([
      ['T-10', 'T-1', ['T-100', 'T-1000']],
      ['T-12', undefined, ['T-102']],
      [undefined, undefined, ['T-103']],
    ])
  })

  it('puts sub-tasks right after their Story when it is listed, indented either way', () => {
    const items = ISSUES.filter((i) => ['T-1001', 'T-102', 'T-100', 'T-1000'].includes(i.key))
    expect(subTasksUnderParents([items[3]!, items[1]!, items[0]!, items[2]!]).map((row) => [row.issue.key, row.indent])).toEqual([
      ['T-102', false],
      ['T-100', false],
      ['T-1001', true],
      ['T-1000', true],
    ])
    expect(subTasksUnderParents([items[2]!, items[1]!]).map((row) => [row.issue.key, row.indent])).toEqual([
      ['T-1000', true],
      ['T-102', false],
    ])
  })
})
