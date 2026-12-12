// The small pieces both Lead tabs show: status ("Quiet" colours), type and priority icons, an assignee's avatar.
import type { LeadIssue, LeadNode, StatusCategory } from '@ostraka/core/lead'
import {
  Bookmark,
  Bug,
  ChevronDown,
  ChevronsDown,
  ChevronsUp,
  ChevronUp,
  CircleDashed,
  CornerDownRight,
  Equal,
  Flame,
  Map as MapIcon,
  Minus,
  Search,
  Square,
  SquareCheck,
  UserRound,
  Zap,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { statusClass } from './status'

export function StatusDot({ status, category, className }: { status: string; category: StatusCategory; className?: string }) {
  return <span aria-hidden className={cn('size-2 shrink-0 rounded-full', statusClass(status, category), className)} />
}

/** The status's dot and Jira's own name for it; `compact` keeps the dot, its name as the title. */
export function StatusText({ issue, compact }: { issue: Pick<LeadIssue, 'status' | 'category'>; compact?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5" title={compact ? issue.status : undefined}>
      <StatusDot status={issue.status} category={issue.category} />
      {compact ? (
        <span className="sr-only">{issue.status}</span>
      ) : (
        <span className={cn('truncate', issue.category === 'done' && 'text-muted-foreground')}>{issue.status}</span>
      )}
    </span>
  )
}

const TYPE_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  Story: { icon: Bookmark, className: 'text-tag-3' },
  Task: { icon: SquareCheck, className: 'text-tag-5' },
  Bug: { icon: Bug, className: 'text-tag-8' },
  Investigation: { icon: Search, className: 'text-tag-2' },
}

/** An issue's type: by hierarchy level, then (for level 0) its name. A No RMI / No Epic group is a dashed circle. */
export function TypeIcon({ issue, className }: { issue: Pick<LeadNode, 'level' | 'type' | 'virtual'>; className?: string }) {
  const box = cn('size-3.5 shrink-0', className)
  if (issue.virtual) return <CircleDashed className={cn(box, 'text-muted-foreground')} aria-label="Group" />
  const { icon: Icon, className: colour } =
    issue.level >= 2
      ? { icon: MapIcon, className: 'text-tag-6' }
      : issue.level === 1
        ? { icon: Zap, className: 'text-tag-6' }
        : issue.level < 0
          ? { icon: CornerDownRight, className: 'text-tag-4' }
          : (TYPE_ICON[issue.type] ?? { icon: Square, className: 'text-muted-foreground' })
  return <Icon className={cn(box, colour)} aria-label={issue.type} />
}

const PRIORITY_ICON: Record<string, { icon: LucideIcon; className: string }> = {
  Escalation: { icon: Flame, className: 'text-destructive' },
  Highest: { icon: ChevronsUp, className: 'text-prio-high' },
  High: { icon: ChevronUp, className: 'text-prio-high' },
  Medium: { icon: Equal, className: 'text-prio-med' },
  Low: { icon: ChevronDown, className: 'text-prio-low' },
  Lowest: { icon: ChevronsDown, className: 'text-prio-low' },
}

export function PriorityIcon({ priority, className }: { priority: string | undefined; className?: string }) {
  const { icon: Icon, className: colour } = PRIORITY_ICON[priority ?? ''] ?? { icon: Minus, className: 'text-muted-foreground' }
  return <Icon className={cn('size-3.5 shrink-0', colour, className)} aria-label={`Priority ${priority ?? 'None'}`} />
}

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]!.toUpperCase())
    .join('')

/** An assignee's initials: tinted for a team member, muted with a dashed ring for anyone else; a dashed icon when unassigned. */
export function Avatar({
  name,
  team,
  size = 'sm',
  className,
}: {
  name: string | undefined
  team?: boolean
  size?: 'sm' | 'md'
  className?: string
}) {
  const box = size === 'sm' ? 'size-5 text-[0.6rem]' : 'size-7 text-xs'
  if (name === undefined) {
    return (
      <UserRound
        aria-label="Unassigned"
        className={cn('text-muted-foreground shrink-0 rounded-full border border-dashed p-0.5', box, className)}
      />
    )
  }
  return (
    <span
      title={name}
      aria-hidden
      className={cn(
        'grid shrink-0 place-items-center rounded-full font-medium',
        box,
        team ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground border border-dashed',
        className,
      )}
    >
      {initials(name)}
    </span>
  )
}
