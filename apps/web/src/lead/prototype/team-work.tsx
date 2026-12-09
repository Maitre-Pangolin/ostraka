// PROTOTYPE (#65), throwaway: each member's work, split into the active sprint and Upcoming (future sprints in
// order, then Backlog), with their sprint counts per status.
import { ACTIVE_SPRINT, FUTURE_SPRINTS, type Category, type Issue, type Tree } from './data'

/** Work items: below Epics and above Sub-tasks (Stories, Tasks, Bugs). */
const work = (items: Issue[]) => items.filter((i) => i.level === 0)

/** The work workflow, nearest to done first: the order of bar segments, counts and legend. */
export const SPRINT_STATUSES = ['Done', 'QA', 'In Review', 'In Progress', 'To Do'] as const

const ORDER: Record<Category, number> = { indeterminate: 0, new: 1, done: 2 }

export type MemberWork = {
  sprint: Issue[]
  upcoming: { name: string; items: Issue[] }[]
  counts: { byStatus: Record<string, number>; total: number; remaining: number; upcoming: number; openSubtasks: number }
}

/** Counts are of work items only (Stories, Tasks, Bugs: level 0), whatever the filter; the lists follow the filter. */
export function memberWork(tree: Tree, assignee: string | undefined): MemberWork {
  const mine = [...tree.byKey.values()].filter((i) => !i.virtual && i.level <= 0 && i.assignee === assignee)
  const sprintAll = mine.filter((i) => i.sprint === ACTIVE_SPRINT).toSorted((a, b) => ORDER[a.category] - ORDER[b.category] || a.rank - b.rank)
  const sprint = tree.match ? sprintAll.filter(tree.match) : sprintAll
  const laterAll = mine.filter((i) => i.sprint !== ACTIVE_SPRINT && i.category !== 'done').toSorted((a, b) => a.rank - b.rank)
  const later = tree.match ? laterAll.filter(tree.match) : laterAll
  const upcoming = [...FUTURE_SPRINTS.map((name) => ({ name, items: later.filter((i) => i.sprint === name) })), { name: 'Backlog', items: later.filter((i) => !i.sprint) }].filter(
    (group) => group.items.length,
  )
  const sprintWork = work(sprintAll)
  const byStatus: Record<string, number> = {}
  for (const item of sprintWork) byStatus[item.status] = (byStatus[item.status] ?? 0) + 1
  return {
    sprint,
    upcoming,
    counts: {
      byStatus,
      total: sprintWork.length,
      remaining: sprintWork.filter((i) => i.category !== 'done').length,
      upcoming: work(laterAll).length,
      openSubtasks: sprintAll.filter((i) => i.level === -1 && i.category !== 'done').length,
    },
  }
}
