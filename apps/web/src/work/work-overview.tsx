// The top bar's work overview: GitLab and Jira counts that expand in place to the MRs and the sprint, and a chip for
// each failing source.
import { format, formatDistanceToNowStrict } from 'date-fns'
import {
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDashed,
  CircleSlash,
  CircleX,
  FolderGit2,
  GitPullRequest,
  GitPullRequestArrow,
  LoaderCircle,
  RefreshCw,
  Ticket,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAfter } from '@/lib/use-after'
import { cn } from '@/lib/utils'
import { CATEGORY_DOT } from '@/references/status'
import {
  SOURCE_LABEL,
  useActivity,
  useRefreshWork,
  useWorkSources,
  type GitLabOverview,
  type JiraOverview,
  type JiraTicket,
  type MergeRequest,
  type PipelineStatus,
  type SourceStatus,
} from './api'
import { groupByRepo, type RepoGroup, type WithIid } from './repos'

export const WORK_DETAILS_ID = 'work-details'

/** One count with its icon; below `@md` the label hides (the button's `aria-label` says every count in full). */
function Stat({ icon: Icon, value, label, alert }: { icon: LucideIcon; value: number; label: string; alert?: boolean }) {
  return (
    <span className={cn('flex items-center gap-1', alert ? 'text-destructive' : value === 0 && 'opacity-60')}>
      <Icon className="size-3.5" />
      <b className={cn('tabular-nums', !alert && 'text-foreground')}>{value}</b>
      <span className="hidden @md:inline">{label}</span>
    </span>
  )
}

/** A source's numbers in the bar. While it is failing they stay, marked stale (muted, and said so to screen readers). */
function Counts({ stale, children }: { stale: boolean; children: ReactNode }) {
  return (
    <span data-stale={stale || undefined} className={cn('flex items-center gap-3', stale && 'italic opacity-50')}>
      {children}
      {stale && <span className="sr-only">(stale)</span>}
    </span>
  )
}

/** What the bar shows for a source without numbers yet: not set up, loading, or just its name. */
function NoCounts({ source, label, showSkeleton }: { source: SourceStatus | undefined; label: string; showSkeleton: boolean }) {
  if (source?.state === 'off') return <span className="truncate">{label} not set up</span>
  if (!source || source.state === 'loading') return showSkeleton ? <Skeleton aria-label={`Loading ${label}`} className="h-3 w-16" /> : null
  return <span>{label}</span>
}

/** MRs to review · MRs opened · failed pipelines | open Jira tickets. Clicking expands the MRs and the sprint in place. */
export function WorkCounts({ expanded, onToggle }: { expanded: boolean; onToggle: () => void }) {
  const { gitlab, jira, isPending } = useWorkSources()
  const showSkeleton = useAfter(300, isPending)
  const mrs = gitlab?.data?.counts
  const tickets = jira?.data?.counts
  const label = [
    mrs && `GitLab: ${mrs.toReview} to review, ${mrs.opened} opened, ${mrs.failedPipelines} failed${gitlab?.stale ? ' (stale)' : ''}`,
    tickets && `Jira: ${tickets.open} open tickets${jira?.stale ? ' (stale)' : ''}`,
  ]
    .filter(Boolean)
    .join('; ')

  return (
    <button
      type="button"
      aria-expanded={expanded}
      aria-controls={WORK_DETAILS_ID}
      aria-label={label || undefined}
      onClick={onToggle}
      className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 -mx-1.5 flex h-7 min-w-0 shrink-0 items-center gap-2 rounded-md px-1.5 outline-none focus-visible:ring-3"
    >
      {mrs ? (
        <Counts stale={gitlab?.stale ?? false}>
          <Stat icon={GitPullRequest} value={mrs.toReview} label="to review" />
          <Stat icon={GitPullRequestArrow} value={mrs.opened} label="opened" />
          <Stat icon={CircleX} value={mrs.failedPipelines} label="failed" alert={mrs.failedPipelines > 0} />
        </Counts>
      ) : (
        <NoCounts source={gitlab} label="GitLab" showSkeleton={showSkeleton} />
      )}
      <span aria-hidden className="bg-border h-3.5 w-px shrink-0" />
      {tickets ? (
        <Counts stale={jira?.stale ?? false}>
          <Stat icon={Ticket} value={tickets.open} label="open tickets" />
        </Counts>
      ) : (
        <NoCounts source={jira} label="Jira" showSkeleton={showSkeleton} />
      )}
      <ChevronDown className={cn('size-3.5 shrink-0 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} />
    </button>
  )
}

/**
 * Refresh, after the counts: the server reads the tokens from the Keychain again (a macOS prompt per item) and polls
 * GitLab and Jira at once. Spins while it waits; a failure is one `destructive` line after it.
 */
export function RefreshWork() {
  const refresh = useRefreshWork()
  const label = 'Refresh GitLab and Jira'
  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={<button type="button" />}
          aria-label={label}
          disabled={refresh.isPending}
          onClick={() => refresh.mutate()}
          className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 -mx-1.5 flex size-7 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-3 disabled:pointer-events-none"
        >
          <RefreshCw className={cn('size-3.5', refresh.isPending && 'motion-safe:animate-spin')} />
        </TooltipTrigger>
        <TooltipContent className="max-w-72">{label}. Reads their tokens from the Keychain again: macOS asks once per item.</TooltipContent>
      </Tooltip>
      {refresh.error && <span className="text-destructive min-w-0 truncate">Refresh failed: {refresh.error.message}</span>}
    </>
  )
}

/** A chip per failing Activity source, with its reason; the Tooltip adds when its data was last fresh. */
export function SourceChips() {
  const { data, error } = useActivity()
  if (error) {
    return <span className="text-destructive min-w-0 truncate">Work overview unavailable: {error.message}</span>
  }
  return (data?.sources ?? [])
    .filter((source) => source.state === 'failing')
    .map((source) => <SourceChip key={source.source} source={source} />)
}

function SourceChip({ source }: { source: SourceStatus }) {
  const label = SOURCE_LABEL[source.source] ?? source.source
  return (
    <Tooltip>
      <TooltipTrigger
        render={<span role="status" tabIndex={0} />}
        className="border-destructive/40 text-destructive focus-visible:ring-ring/50 flex h-5.5 min-w-0 items-center gap-1 rounded-full border px-2 outline-none focus-visible:ring-3"
      >
        <CircleAlert className="size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{source.reason?.startsWith(label) ? source.reason : `${label}: ${source.reason}`}</span>
      </TooltipTrigger>
      <TooltipContent className="max-w-80">
        {source.reason}
        {source.updatedAt ? ` Numbers are from ${format(source.updatedAt, 'HH:mm')}.` : ''}
      </TooltipContent>
    </Tooltip>
  )
}

const PIPELINE: Record<string, { icon: LucideIcon; label: string; className: string }> = {
  success: { icon: CircleCheck, label: 'Pipeline passed', className: 'text-success' },
  failed: { icon: CircleX, label: 'Pipeline failed', className: 'text-destructive' },
  running: { icon: LoaderCircle, label: 'Pipeline running', className: 'text-primary motion-safe:animate-spin' },
  canceled: { icon: CircleSlash, label: 'Pipeline canceled', className: 'text-muted-foreground' },
  skipped: { icon: CircleSlash, label: 'Pipeline skipped', className: 'text-muted-foreground' },
}
/** A title in an MR or ticket row: one line that scrolls sideways (trackpad, ⇧ + wheel) rather than being cut short. */
const SCROLLING_TITLE = 'min-w-0 flex-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none]'

const WAITING = { icon: CircleDashed, label: 'Pipeline waiting', className: 'text-muted-foreground' }

function PipelineIcon({ status }: { status?: PipelineStatus }) {
  if (!status) return <span aria-label="No pipeline" className="size-3.5 shrink-0" />
  const { icon: Icon, label, className } = PIPELINE[status] ?? { ...WAITING, label: `Pipeline ${status.replaceAll('_', ' ')}` }
  return (
    <Tooltip>
      <TooltipTrigger render={<span />} aria-label={label} className="flex shrink-0">
        <Icon className={cn('size-3.5', className)} />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** One MR under its repo and role: head pipeline, `!iid`, title; author (when reviewing), my approval and age after. */
function MrRow({ mr, showAuthor }: { mr: WithIid<MergeRequest>; showAuthor?: boolean }) {
  return (
    <li>
      <a
        href={mr.url}
        target="_blank"
        rel="noreferrer"
        title={mr.reference}
        className={cn(
          'hover:bg-muted/70 focus-visible:ring-ring/50 flex min-h-8 min-w-0 items-center gap-2 rounded-md px-1.5 text-sm outline-none focus-visible:ring-3',
          mr.approvedByMe && 'opacity-60',
        )}
      >
        <PipelineIcon status={mr.pipeline?.status} />
        <span className="text-muted-foreground shrink-0 text-xs tabular-nums">!{mr.iid}</span>
        <span className={SCROLLING_TITLE}>
          {mr.draft && <span className="text-muted-foreground mr-1 text-xs">Draft:</span>}
          {mr.draft ? mr.title.replace(/^\[?draft\]?:?\s*/i, '') : mr.title}
        </span>
        {showAuthor && <span className="text-muted-foreground hidden max-w-[30%] shrink-0 truncate text-xs @md:inline">{mr.author}</span>}
        {mr.approvedByMe && <span className="text-success shrink-0 text-xs">approved</span>}
        <span className="text-muted-foreground hidden w-8 shrink-0 text-right text-xs @md:inline">
          {formatDistanceToNowStrict(mr.updatedAt).replace(/ (\w)\w*$/, '$1')}
        </span>
      </a>
    </li>
  )
}

/** A repo's MRs in one role (Reviewing or Authored), indented under the repo's name. Left out when it has none. */
function MrGroup({ title, items, showAuthor }: { title: string; items: WithIid<MergeRequest>[]; showAuthor?: boolean }) {
  if (!items.length) return null
  return (
    <div className="pl-5">
      <h4 className="text-muted-foreground px-1.5 pt-0.5 text-xs">
        {title} <span className="tabular-nums">{items.length}</span>
      </h4>
      <ul>
        {items.map((mr) => (
          <MrRow key={mr.reference} mr={mr} showAuthor={showAuthor} />
        ))}
      </ul>
    </div>
  )
}

/** A repo by its name (its full path as the title), then the MRs I review in it, then the ones I opened. */
function RepoMrs({ repo }: { repo: RepoGroup<MergeRequest> }) {
  return (
    <li className="pt-1">
      <h3 title={repo.path} className="flex min-w-0 items-center gap-1.5 px-1.5 text-sm font-medium">
        <FolderGit2 aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
        <span className="min-w-0 truncate">{repo.name}</span>
      </h3>
      <MrGroup title="Reviewing" items={repo.reviewing} showAuthor />
      <MrGroup title="Authored" items={repo.authored} />
    </li>
  )
}

/**
 * One source's panel in the expanded bar: its title and when its data is from stay put, its body scrolls on its own.
 * Stacked below `@3xl`, side by side from it.
 */
function SourceSection({
  id,
  title,
  source,
  children,
}: {
  id: string
  title: string
  source: SourceStatus | undefined
  children: ReactNode
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-1 px-1.5 py-2">
      <h2 id={id} className="flex items-baseline justify-between gap-2 px-1.5 text-xs font-semibold">
        <span className="min-w-0 truncate">{title}</span>
        {source?.updatedAt && (
          <span className={cn('text-muted-foreground shrink-0 font-normal', source.stale && 'text-destructive')}>
            {source.stale ? 'Stale, from' : 'Updated'} {format(source.updatedAt, 'HH:mm')}
          </span>
        )}
      </h2>
      <div className="max-h-[30vh] min-w-0 overflow-x-hidden overflow-y-auto p-0.5 @3xl:max-h-[55vh]">{children}</div>
    </section>
  )
}

/** The line under a source's title: its numbers, `·` between them. */
function Summary({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground px-1.5 pb-0.5 text-xs">{children}</p>
}

/** The body of a source without data: why it is off (and how to set it up) or failing, or skeleton rows while it loads. */
function NoData({ source, label, setUp }: { source: SourceStatus | undefined; label: string; setUp: string }) {
  if (source?.state === 'off') {
    return (
      <p className="text-muted-foreground px-1.5 text-sm">
        {source.reason} {setUp}
      </p>
    )
  }
  if (source?.state === 'failing') return <p className="text-destructive px-1.5 text-sm wrap-anywhere">{source.reason}</p>
  return (
    <div aria-label={`Loading ${label}`} className="flex flex-col gap-2 p-1.5">
      {[60, 45, 70].map((width) => (
        <Skeleton key={width} className="h-4" style={{ width: `${width}%` }} />
      ))}
    </div>
  )
}

/** The expanded GitLab section: per repo, the MRs I review, then the MRs I opened, each with its head pipeline. */
function GitLabDetails({ gitlab }: { gitlab: SourceStatus<GitLabOverview> | undefined }) {
  const data = gitlab?.data
  const repos = data ? groupByRepo(data) : []
  return (
    <SourceSection id="work-gitlab" title="GitLab · open MRs" source={gitlab}>
      {data ? (
        <>
          <Summary>
            <b className="text-foreground font-medium tabular-nums">{data.counts.toReview}</b> to review
            {' · '}
            <b className="text-foreground font-medium tabular-nums">{data.counts.opened}</b> opened
          </Summary>
          {repos.length ? (
            <ul>
              {repos.map((repo) => (
                <RepoMrs key={repo.path} repo={repo} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-1.5 text-sm">No MRs waiting for your review, and none of yours open.</p>
          )}
        </>
      ) : (
        <NoData
          source={gitlab}
          label="GitLab"
          setUp="Set gitlab.base_url in config.yml and add the ostraka-gitlab Keychain item (see the README)."
        />
      )}
    </SourceSection>
  )
}

function TicketRow({ ticket }: { ticket: JiraTicket }) {
  const className = cn(
    'flex min-h-8 min-w-0 items-center gap-2 rounded-md px-1.5 text-sm',
    ticket.url && 'hover:bg-muted/70 focus-visible:ring-ring/50 outline-none focus-visible:ring-3',
    ticket.category === 'done' && 'opacity-60',
  )
  const content = (
    <>
      <span aria-hidden className={cn('size-2 shrink-0 rounded-full', CATEGORY_DOT[ticket.category])} />
      <span className="text-muted-foreground hidden shrink-0 text-xs tabular-nums @md:inline">{ticket.key}</span>
      <span className={SCROLLING_TITLE}>{ticket.summary}</span>
      <span className="text-muted-foreground max-w-[40%] shrink-0 truncate text-xs">{ticket.status}</span>
    </>
  )
  return (
    <li>
      {ticket.url ? (
        <a href={ticket.url} target="_blank" rel="noreferrer" title={ticket.key} className={className}>
          {content}
        </a>
      ) : (
        <div title={ticket.key} className={className}>
          {content}
        </div>
      )}
    </li>
  )
}

/** Days left in the sprint, today included. */
function daysLeftText(daysLeft: number) {
  if (daysLeft === 0) return 'ended'
  return daysLeft === 1 ? 'last day' : `${daysLeft} days left`
}

/** The expanded sprint: open count and days left, then each of my tickets with a status dot and its real Jira status. */
function JiraDetails({ jira }: { jira: SourceStatus<JiraOverview> | undefined }) {
  const data = jira?.data
  const sprint = data?.sprint
  return (
    <SourceSection id="work-jira" title={sprint ? `Jira · ${sprint.name}` : 'Jira · sprint'} source={jira}>
      {data ? (
        <>
          <Summary>
            <b className="text-foreground font-medium tabular-nums">{data.counts.open}</b> open
            {sprint?.daysLeft !== undefined && (
              <span title={sprint.endDate && `Ends ${format(sprint.endDate, 'EEE d MMM, HH:mm')}`}>
                {' · '}
                {daysLeftText(sprint.daysLeft)}
              </span>
            )}
          </Summary>
          {data.tickets.length ? (
            <ul>
              {data.tickets.map((ticket) => (
                <TicketRow key={ticket.key} ticket={ticket} />
              ))}
            </ul>
          ) : (
            <p className="text-muted-foreground px-1.5 text-sm">No tickets of yours in an open sprint.</p>
          )}
        </>
      ) : (
        <NoData
          source={jira}
          label="Jira"
          setUp="Set jira.cloud_id and jira.email in config.yml and add the ostraka-jira Keychain item (see the README)."
        />
      )}
    </SourceSection>
  )
}

/** What the top bar expands to, in place: one panel per Activity source, divided by a rule, each scrolling on its own. */
export function WorkDetails() {
  const { gitlab, jira } = useWorkSources()
  return (
    <div id={WORK_DETAILS_ID} className="grid divide-y border-t @3xl:grid-cols-2 @3xl:divide-x @3xl:divide-y-0">
      <GitLabDetails gitlab={gitlab} />
      <JiraDetails jira={jira} />
    </div>
  )
}
