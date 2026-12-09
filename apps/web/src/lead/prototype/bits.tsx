// PROTOTYPE (#65), throwaway: the small pieces every variant shares (type icon, status, priority, assignee) and their
// pickers, which edit the in-memory store.
import { GitMerge, GitPullRequestArrow, GitPullRequestClosed, GitPullRequestDraft, Bookmark, Bug, ChevronDown, ChevronUp, ChevronsUp, CircleDashed, CornerDownRight, Equal, Map as MapIcon, Minus, SquareCheck, UserRound, Zap, type LucideIcon } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { PRIORITIES, TEAM, person, transitions, useLeadStore, type Category, type Issue, type IssueType, type MergeRequest, type Priority } from './data'

const TYPE_ICON: Record<IssueType, { icon: LucideIcon; className: string }> = {
  RMI: { icon: MapIcon, className: 'text-tag-6' },
  Epic: { icon: Zap, className: 'text-tag-6' },
  Story: { icon: Bookmark, className: 'text-tag-3' },
  Task: { icon: SquareCheck, className: 'text-tag-5' },
  Bug: { icon: Bug, className: 'text-tag-8' },
  'Sub-task': { icon: CornerDownRight, className: 'text-tag-4' },
}

export function TypeIcon({ issue, className }: { issue: Issue; className?: string }) {
  if (issue.virtual) return <CircleDashed className={cn('text-muted-foreground size-3.5 shrink-0', className)} aria-label="Group" />
  const { icon: Icon, className: colour } = TYPE_ICON[issue.type]
  return <Icon className={cn('size-3.5 shrink-0', colour, className)} aria-label={issue.type} />
}

/** The work statuses, in workflow order. */
export const WORK_STATUSES = ['Backlog', 'To Do', 'In Progress', 'In Review', 'Blocked', 'Done'] as const
type WorkStatus = (typeof WORK_STATUSES)[number]

/** PROTOTYPE: status colour palettes to compare, picked with `?palette=` (the bar at the bottom). Each status its own
 *  colour; Backlog fainter than To Do, since it isn't planned yet. */
export const PALETTES = {
  a: {
    name: 'Cool',
    colours: { Backlog: 'bg-muted-foreground/35', 'To Do': 'bg-muted-foreground', 'In Progress': 'bg-tag-5', 'In Review': 'bg-tag-6', Blocked: 'bg-destructive', Done: 'bg-success' },
  },
  b: {
    name: 'Amber',
    colours: { Backlog: 'bg-muted-foreground/35', 'To Do': 'bg-muted-foreground', 'In Progress': 'bg-warning', 'In Review': 'bg-tag-5', Blocked: 'bg-destructive', Done: 'bg-success' },
  },
  c: {
    name: 'Current',
    colours: { Backlog: 'bg-muted-foreground/35', 'To Do': 'bg-muted-foreground', 'In Progress': 'bg-primary', 'In Review': 'bg-tag-5', Blocked: 'bg-destructive', Done: 'bg-success' },
  },
  d: {
    name: 'Quiet',
    colours: {
      Backlog: 'border-[1.5px] border-dashed border-muted-foreground bg-transparent',
      'To Do': 'border-[1.5px] border-muted-foreground bg-transparent',
      'In Progress': 'bg-foreground/70',
      'In Review': 'bg-tag-4',
      Blocked: 'bg-destructive',
      Done: 'bg-success',
    },
  },
} satisfies Record<string, { name: string; colours: Record<WorkStatus, string> }>
export type PaletteId = keyof typeof PALETTES
export const isPalette = (value: unknown): value is PaletteId => typeof value === 'string' && value in PALETTES

// The Lead view sets this on each render from the URL, before its children render; good enough for a prototype.
let palette: PaletteId = 'a'
export const setPalette = (id: PaletteId) => void (palette = id)

/** RMI statuses borrow the work ones' colours; an unknown status takes its category's. */
const ALIAS: Record<string, WorkStatus> = { Discovery: 'To Do', Execute: 'In Progress' }
const BY_CATEGORY: Record<Category, WorkStatus> = { new: 'To Do', indeterminate: 'In Progress', done: 'Done' }
export function statusColour(status: string, category: Category = 'new', id: PaletteId = palette) {
  const colours: Record<string, string> = PALETTES[id].colours
  return colours[status] ?? colours[ALIAS[status] ?? BY_CATEGORY[category]]
}

export function StatusText({ issue, compact }: { issue: Issue; compact?: boolean }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5">
      <span className={cn('size-2 shrink-0 rounded-full', statusColour(issue.status, issue.category))} />
      {!compact && <span className={cn('truncate', issue.category === 'done' && 'text-muted-foreground')}>{issue.status}</span>}
    </span>
  )
}

const PRIORITY_ICON: Record<Priority, { icon: LucideIcon; className: string }> = {
  Highest: { icon: ChevronsUp, className: 'text-prio-high' },
  High: { icon: ChevronUp, className: 'text-prio-high' },
  Medium: { icon: Equal, className: 'text-prio-med' },
  Low: { icon: ChevronDown, className: 'text-prio-low' },
  None: { icon: Minus, className: 'text-muted-foreground' },
}

export function PriorityIcon({ priority }: { priority: Priority }) {
  const { icon: Icon, className } = PRIORITY_ICON[priority]
  return <Icon className={cn('size-3.5 shrink-0', className)} aria-label={`Priority ${priority}`} />
}

export function Avatar({ id, size = 'sm' }: { id: string | undefined; size?: 'sm' | 'md' }) {
  const who = person(id)
  const box = size === 'sm' ? 'size-5 text-[0.6rem]' : 'size-7 text-xs'
  if (!who) return <UserRound className={cn('text-muted-foreground shrink-0 rounded-full border border-dashed p-0.5', box)} aria-label="Unassigned" />
  return (
    <span
      title={who.name}
      className={cn('grid shrink-0 place-items-center rounded-full font-medium', box, who.team ? 'bg-primary/12 text-primary' : 'bg-muted text-muted-foreground ring-1 ring-border ring-dashed')}
    >
      {who.initials}
    </span>
  )
}

const TRIGGER = 'inline-flex min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50'
const OPTION = 'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted'

/** A Popover picker that closes once something is picked. Clicks inside never reach the row (which opens the panel). */
function Picker({ label, face, width = 'w-56', children }: { label: string; face: ReactNode; width?: string; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} className={TRIGGER} onClick={(event) => event.stopPropagation()}>
        {face}
      </PopoverTrigger>
      <PopoverContent align="start" className={cn(width, 'gap-0.5 p-1')} onClick={(event) => event.stopPropagation()}>
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

export function StatusPicker({ issue, compact }: { issue: Issue; compact?: boolean }) {
  const { update } = useLeadStore()
  if (issue.virtual) return null
  return (
    <Picker label={`Status: ${issue.status}`} face={<StatusText issue={issue} compact={compact} />}>
      {(close) => (
        <>
          <p className="text-muted-foreground px-2 py-1 text-xs">Transitions from {issue.status}</p>
          {transitions(issue).map((t) => (
            <button key={t.to} type="button" className={OPTION} onClick={() => (update(issue.key, { status: t.to, category: t.category }), close())}>
              <span className={cn('size-2 rounded-full', statusColour(t.to, t.category))} />
              {t.name}
            </button>
          ))}
        </>
      )}
    </Picker>
  )
}

/** `showName: 'wide'` shows the name only once the list is wide (`@2xl`), the avatar always. */
export function AssigneePicker({ issue, showName }: { issue: Issue; showName?: boolean | 'wide' }) {
  const { update } = useLeadStore()
  if (issue.virtual) return null
  const current = person(issue.assignee)
  const face = (
    <>
      <Avatar id={issue.assignee} />
      {showName && <span className={cn('truncate', !current && 'text-muted-foreground', showName === 'wide' && 'hidden @2xl:inline')}>{current?.name ?? 'Unassigned'}</span>}
    </>
  )
  return (
    <Picker label={`Assignee: ${current?.name ?? 'Unassigned'}`} face={face}>
      {(close) => (
        <>
          {current && !current.team && <p className="text-muted-foreground px-2 py-1 text-xs">{current.name} is outside the team</p>}
          {TEAM.map((member) => (
            <button key={member.id} type="button" className={cn(OPTION, member.id === issue.assignee && 'bg-muted')} onClick={() => (update(issue.key, { assignee: member.id }), close())}>
              <Avatar id={member.id} />
              {member.name}
            </button>
          ))}
          <button type="button" className={cn(OPTION, !issue.assignee && 'bg-muted')} onClick={() => (update(issue.key, { assignee: undefined }), close())}>
            <Avatar id={undefined} />
            Unassigned
          </button>
        </>
      )}
    </Picker>
  )
}

export function PriorityPicker({ issue, showName }: { issue: Issue; showName?: boolean }) {
  const { update } = useLeadStore()
  if (issue.virtual) return null
  const face = (
    <>
      <PriorityIcon priority={issue.priority} />
      {showName && <span className="truncate">{issue.priority}</span>}
    </>
  )
  return (
    <Picker label={`Priority: ${issue.priority}`} face={face} width="w-40">
      {(close) =>
        PRIORITIES.map((priority) => (
          <button key={priority} type="button" className={cn(OPTION, priority === issue.priority && 'bg-muted')} onClick={() => (update(issue.key, { priority }), close())}>
            <PriorityIcon priority={priority} />
            {priority}
          </button>
        ))
      }
    </Picker>
  )
}

/** An MR's state as GitLab shows it: open (green), draft (muted), merged (violet), closed (muted, struck). */
const MR_STATE = {
  opened: { icon: GitPullRequestArrow, label: 'open', className: 'text-tag-3 border-tag-3/40 bg-tag-3/8' },
  draft: { icon: GitPullRequestDraft, label: 'draft', className: 'text-muted-foreground border-border border-dashed' },
  merged: { icon: GitMerge, label: 'merged', className: 'text-tag-6 border-tag-6/40 bg-tag-6/8' },
  closed: { icon: GitPullRequestClosed, label: 'closed', className: 'text-muted-foreground border-border line-through' },
} as const
const mrState = (mr: MergeRequest) => (mr.state === 'opened' && mr.draft ? 'draft' : mr.state)
/** Open MRs first, then drafts, merged, closed. */
const MR_ORDER = { opened: 0, draft: 1, merged: 2, closed: 3 }

/** One MR as a link to its page: its state's icon and colour, and `!iid`; the state in words is in the tooltip. */
export function MrChip({ mr }: { mr: MergeRequest }) {
  const state = MR_STATE[mrState(mr)]
  const Icon = state.icon
  const iid = mr.ref.slice(mr.ref.indexOf('!'))
  return (
    <a
      href={mr.url}
      target="_blank"
      rel="noreferrer"
      title={`${state.label} MR ${mr.ref} · ${mr.title}`}
      onClick={(event) => event.stopPropagation()}
      className={cn('inline-flex shrink-0 items-center gap-0.5 rounded border px-1 font-mono text-[0.7rem] leading-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50', state.className)}
    >
      <Icon className="size-3" />
      {iid}
    </a>
  )
}

/** An item's MRs in a row: the most telling one (open before merged), then `+n` carrying the rest. */
export function MrChips({ mrs }: { mrs: MergeRequest[] }) {
  if (!mrs.length) return null
  const sorted = mrs.toSorted((a, b) => MR_ORDER[mrState(a)] - MR_ORDER[mrState(b)])
  const [first, ...rest] = sorted
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <MrChip mr={first} />
      {rest.length > 0 && (
        <span className="text-muted-foreground text-[0.7rem]" title={rest.map((mr) => `${mrState(mr)} ${mr.ref}`).join('\n')}>
          +{rest.length}
        </span>
      )}
    </span>
  )
}
