// The Team tab: who is working on what. One horizon at a time, the active sprint (with the team's breakdown by status)
// or Upcoming; each team member, then Unassigned, is a foldable section with their items grouped by Epic. The horizon
// and the folded members are kept per browser.
import {
  activeSprint,
  groupByEpic,
  memberWork,
  sprintBreakdown,
  subTasksUnderParents,
  type Horizon,
  type LeadData,
  type LeadIssue,
  type LeadMergeRequest,
  type LeadTree,
} from '@ostraka/core/lead'
import { ChevronRight, Zap } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Avatar, PriorityIcon, StatusDot, StatusText, TypeIcon } from './bits'
import { MrChips } from './mr-chips'
import { memberKey } from './shown'
import { IssueKey } from './tree-tab'

/** A member's section: their Jira account id (undefined for Unassigned) and the name it shows. */
export type Member = { accountId: string | undefined; name: string }

export type TeamProps = {
  data: LeadData
  tree: LeadTree
  members: Member[]
  horizon: Horizon
  onHorizon: (horizon: Horizon) => void
  folded: ReadonlySet<string>
  onFolded: (folded: string[]) => void
  issueUrl: (key: string) => string | undefined
  /** The issue open in the side panel, and what opens one. */
  openKey?: string
  onOpenIssue: (key: string) => void
  /** The shown rows' MRs from GitLab, by key; why not, when GitLab failed. */
  mrs?: Record<string, LeadMergeRequest[]>
  mrError?: string
  /** Rows to show after the members: a hint when nobody is on the team yet. */
  footer?: ReactNode
}

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const DAY = 24 * 60 * 60 * 1000

/** "6d left", today included; an ended sprint has 0. */
function daysLeft(endDate: string | undefined) {
  const end = endDate === undefined ? Number.NaN : Date.parse(endDate)
  return Number.isNaN(end) ? undefined : Math.max(0, Math.ceil((end - Date.now()) / DAY))
}

export function TeamTab({ data, tree, members, horizon, onHorizon, folded, onFolded, footer, ...rows }: TeamProps) {
  const sprint = activeSprint(data)
  const works = members.map((member) => ({ member, work: memberWork(data, member.accountId, tree.match) }))
  const upcoming = works.reduce((sum, { work }) => sum + work.upcomingCount, 0)
  const left = daysLeft(sprint?.endDate)
  const toggle = (key: string) => onFolded(folded.has(key) ? [...folded].filter((other) => other !== key) : [...folded, key])

  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-1 text-xs">
        <div role="group" aria-label="Horizon" className="bg-muted flex min-w-0 rounded-md p-0.5">
          {(['sprint', 'upcoming'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={horizon === option}
              onClick={() => onHorizon(option)}
              className={cn(
                'min-w-0 truncate rounded px-1.5 leading-5',
                focusRing,
                horizon === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              {option === 'sprint'
                ? sprint
                  ? `${sprint.name}${left === undefined ? '' : ` · ${left}d left`}`
                  : 'No active sprint'
                : `Upcoming · ${upcoming}`}
            </button>
          ))}
        </div>
        {horizon === 'sprint' && sprint && (
          // The team's Stories, Tasks and Bugs in the sprint, by status in workflow order.
          <span aria-label="The sprint by status" className="flex flex-wrap items-center gap-x-2.5 whitespace-nowrap">
            {sprintBreakdown(data).map(({ status, count }) => (
              <span key={status} className="inline-flex items-center gap-1">
                <StatusDot status={status} category={status === 'Closed' ? 'done' : status === 'To Do' ? 'new' : 'indeterminate'} />
                <span className="text-muted-foreground">{status}</span>
                <strong className="font-semibold tabular-nums">{count}</strong>
              </span>
            ))}
          </span>
        )}
        <span className="flex-1" />
        <Button variant="ghost" size="xs" onClick={() => onFolded(folded.size ? [] : members.map(memberKey))}>
          {folded.size ? 'Expand all' : 'Collapse all'}
        </Button>
      </div>
      {works.map(({ member, work }) => {
        const key = memberKey(member)
        const open = !folded.has(key)
        const empty = horizon === 'sprint' ? !work.sprint.length : !work.upcoming.length
        return (
          <section key={key} aria-label={member.name} className="border-b">
            <button
              type="button"
              aria-expanded={open}
              onClick={() => toggle(key)}
              className={cn('hover:bg-muted/50 flex w-full min-w-0 items-center gap-2 px-3 py-1.5 text-left', focusRing)}
            >
              <ChevronRight className={cn('text-muted-foreground size-3.5 shrink-0 transition-transform', open && 'rotate-90')} />
              <Avatar name={member.accountId ? member.name : undefined} team size="md" />
              <span className="truncate text-sm font-medium">{member.name}</span>
            </button>
            {open && (
              <div className="pb-2">
                {empty ? (
                  <p className="text-muted-foreground px-10 text-xs">
                    {tree.match
                      ? 'Nothing matches the filter here.'
                      : horizon === 'sprint'
                        ? 'Nothing in this sprint.'
                        : 'Nothing upcoming.'}
                  </p>
                ) : horizon === 'sprint' ? (
                  <ByEpic items={work.sprint} tree={tree} {...rows} />
                ) : (
                  work.upcoming.map((bucket) => (
                    <div key={bucket.name}>
                      <p className="text-muted-foreground px-10 pt-1 text-xs font-medium">
                        {bucket.name} · {bucket.items.length}
                      </p>
                      <ByEpic items={bucket.items} tree={tree} {...rows} />
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        )
      })}
      {footer}
    </div>
  )
}

/** A member's items under their Epic, Epics in board order, No Epic last: an Epic line (its RMI muted), then the rows along a guide line. */
type RowProps = Pick<TeamProps, 'issueUrl' | 'openKey' | 'onOpenIssue' | 'mrs' | 'mrError'>

function ByEpic({ items, tree, ...rows }: RowProps & { items: LeadIssue[]; tree: LeadTree }) {
  return groupByEpic(tree, items).map(({ epic, rmi, items: inEpic }) => {
    return (
      <div key={epic?.key ?? 'no-epic'} className="mt-1 first:mt-0">
        <div className="flex min-w-0 items-center gap-1.5 py-0.5 pr-3 pl-10 text-xs">
          <Zap className={cn('size-3 shrink-0', epic ? 'text-tag-6' : 'text-muted-foreground')} />
          {epic ? (
            <button
              type="button"
              title={`${epic.key} · ${epic.summary}`}
              onClick={() => rows.onOpenIssue(epic.key)}
              className={cn('min-w-0 truncate rounded text-left font-medium hover:underline', focusRing)}
            >
              {epic.summary}
            </button>
          ) : (
            <span className="text-muted-foreground italic">No Epic</span>
          )}
          {rmi && <span className="text-muted-foreground hidden min-w-0 truncate @2xl:inline">· {rmi.summary}</span>}
        </div>
        <div className="ml-11 border-l">
          {subTasksUnderParents(inEpic).map(({ issue, indent }) => (
            <Row key={issue.key} issue={issue} indent={indent} {...rows} />
          ))}
        </div>
      </div>
    )
  })
}

/** Status and priority lead the row, so what matters scans down one edge; sub-tasks sit one step in. */
function Row({ issue, indent, issueUrl, openKey, onOpenIssue, mrs, mrError }: RowProps & { issue: LeadIssue; indent: boolean }) {
  const finished = issue.category === 'done'
  return (
    <div
      data-issue={issue.key}
      className={cn(
        'hover:bg-muted/50 grid grid-cols-[auto_auto_1fr] items-center gap-2 py-0.5 pr-3 pl-3 text-sm @3xl:grid-cols-[7rem_auto_auto_1fr]',
        indent && 'pl-8',
        finished && 'opacity-60',
        openKey === issue.key && 'bg-primary/8',
      )}
    >
      <span className="hidden min-w-0 text-xs @3xl:block">
        <StatusText issue={issue} />
      </span>
      <span className="flex items-center gap-1">
        <span className="flex @3xl:hidden">
          <StatusText issue={issue} compact />
        </span>
        <PriorityIcon priority={issue.priority} />
      </span>
      <span className="flex items-center gap-1.5">
        <TypeIcon issue={issue} />
        <IssueKey issueKey={issue.key} url={issueUrl(issue.key)} />
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          title={issue.summary}
          onClick={() => onOpenIssue(issue.key)}
          className={cn('min-w-0 truncate rounded text-left hover:underline', focusRing, finished && 'line-through')}
        >
          {issue.summary}
        </button>
        <MrChips mrs={mrs?.[issue.key]} summary={issue.mrs} error={mrError} />
      </span>
    </div>
  )
}
