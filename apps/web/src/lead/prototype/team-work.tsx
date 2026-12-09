// PROTOTYPE (#65), throwaway: each member's work, split into the active sprint and Upcoming (future sprints in
// order, then Backlog), plus the Epic / RMI label each item carries.
import { cn } from '@/lib/utils'
import { ACTIVE_SPRINT, FUTURE_SPRINTS, type Category, type Issue, type Tree } from './data'

/** Work items: below Epics and above Sub-tasks (Stories, Tasks, Bugs). */
const work = (items: Issue[]) => items.filter((i) => i.level === 0)

const ORDER: Record<Category, number> = { indeterminate: 0, new: 1, done: 2 }

export type MemberWork = {
  sprint: Issue[]
  upcoming: { name: string; items: Issue[] }[]
  counts: { todo: number; doing: number; done: number; upcoming: number; openSubtasks: number }
}

/** Counts are of work items only (Stories, Tasks, Bugs: level 0), whatever the filter; the lists follow the filter. */
export function memberWork(tree: Tree, assignee: string | undefined): MemberWork {
  const mine = [...tree.byKey.values()].filter((i) => !i.virtual && i.level <= 0 && i.assignee === assignee)
  const sprintAll = mine.filter((i) => i.sprint === ACTIVE_SPRINT).sort((a, b) => ORDER[a.category] - ORDER[b.category] || a.rank - b.rank)
  const sprint = tree.match ? sprintAll.filter(tree.match) : sprintAll
  const laterAll = mine.filter((i) => i.sprint !== ACTIVE_SPRINT && i.category !== 'done').sort((a, b) => a.rank - b.rank)
  const later = tree.match ? laterAll.filter(tree.match) : laterAll
  const upcoming = [...FUTURE_SPRINTS.map((name) => ({ name, items: later.filter((i) => i.sprint === name) })), { name: 'Backlog', items: later.filter((i) => !i.sprint) }].filter(
    (group) => group.items.length,
  )
  return {
    sprint,
    upcoming,
    counts: {
      todo: work(sprintAll).filter((i) => i.category === 'new').length,
      doing: work(sprintAll).filter((i) => i.category === 'indeterminate').length,
      done: work(sprintAll).filter((i) => i.category === 'done').length,
      upcoming: work(laterAll).length,
      openSubtasks: sprintAll.filter((i) => i.level === -1 && i.category !== 'done').length,
    },
  }
}

/** The Epic (and RMI) an item belongs to, as a small muted label; a Sub-task names its Story too. */
/** `compact`: the Epic alone (a Sub-task's Story after it), the full chain in the tooltip. */
export function Context({ tree, issue, className, compact }: { tree: Tree; issue: Issue; className?: string; compact?: boolean }) {
  const chain = tree.ancestors(issue.key).filter((a) => !a.virtual)
  const epic = chain.find((a) => a.level === 1)
  const rmi = chain.find((a) => a.level === 2)
  const story = issue.level === -1 ? chain.find((a) => a.level === 0) : undefined
  if (!epic && !story) return <span className={cn('text-muted-foreground truncate text-xs italic', className)}>No Epic</span>
  return (
    <span className={cn('text-muted-foreground min-w-0 truncate text-xs', className)} title={[rmi?.summary, epic?.summary, story?.summary].filter(Boolean).join(' › ')}>
      {rmi && !compact && <span className="text-tag-6">{rmi.summary.split(' ').slice(0, 3).join(' ')} › </span>}
      {epic?.summary}
      {story && ` › ${story.summary}`}
    </span>
  )
}
