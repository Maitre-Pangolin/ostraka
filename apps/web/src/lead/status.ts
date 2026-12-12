// How the Lead section shows Jira statuses: their look ("Quiet" colours) and their workflow order.
import type { StatusCategory } from '@ostraka/core/lead'

/** The six looks a status takes, whatever its name. */
type Look = 'backlog' | 'todo' | 'progress' | 'review' | 'blocked' | 'done'

/**
 * "Quiet": colour only where it needs attention. Backlog (not planned) a dashed hollow ring, To Do a hollow ring,
 * In Progress a dark dot, Review `tag-4`, Blocked `destructive`, Closed `success`.
 */
const LOOK_CLASS: Record<Look, string> = {
  backlog: 'border-[1.5px] border-dashed border-muted-foreground',
  todo: 'border-[1.5px] border-muted-foreground',
  progress: 'bg-foreground/70',
  review: 'bg-tag-4',
  blocked: 'bg-destructive',
  done: 'bg-success',
}

/** Jira's names for the team's statuses; RMI statuses borrow a work status's look. */
const BY_NAME: Record<string, Look> = {
  Backlog: 'backlog',
  'To Do': 'todo',
  'In Progress': 'progress',
  Review: 'review',
  Blocked: 'blocked',
  Closed: 'done',
  Discovery: 'todo',
  Execute: 'progress',
}
/** An unknown status takes its category's look. */
const BY_CATEGORY: Record<StatusCategory, Look> = { new: 'todo', indeterminate: 'progress', done: 'done' }

export const statusClass = (status: string, category: StatusCategory) => LOOK_CLASS[BY_NAME[status] ?? BY_CATEGORY[category]]

/** Workflow order for lists of statuses (the filter, the breakdown); unknown ones after, by name. */
const STATUS_ORDER = ['Discovery', 'Backlog', 'To Do', 'Execute', 'In Progress', 'Review', 'Blocked', 'Closed']
const statusRank = (status: string) => (STATUS_ORDER.includes(status) ? STATUS_ORDER.indexOf(status) : STATUS_ORDER.length)
export const byStatusOrder = (a: string, b: string) => statusRank(a) - statusRank(b) || a.localeCompare(b)
