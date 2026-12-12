// The side panel both Lead tabs share (`?open=KEY`): the issue's parents, its editable fields (status by the
// workflow's transitions, assignee among the team, priority), sprint, description and comments, and a plain-text
// comment box. Edits go straight to Jira, shown at once and rolled back with an error line if refused. Beside the
// list from `@3xl` (the separator shares the width), over it below.
import { activeSprint, type LeadData, type LeadIssue, type LeadIssueDetails, type LeadTree } from '@ostraka/core/lead'
import { Check, ChevronRight, ExternalLink, X } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { CopyButton } from '@/people/contact-card'
import { AdfView } from './adf'
import { useCommentIssue, useEditIssue, useLeadIssue, useLeadMergeRequests, type IssueChange } from './api'
import { Avatar, PriorityIcon, StatusDot, StatusText, TypeIcon } from './bits'
import { clampPanelWidth, PANEL_WIDTH } from './lead-store'
import { MrList } from './mr-chips'
import type { Member } from './team-tab'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const OPTION = 'flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:bg-muted'

type PanelProps = {
  issueKey: string
  data: LeadData
  tree: LeadTree
  /** The team's members, then Unassigned. */
  members: Member[]
  onOpen: (key: string) => void
  onClose: () => void
}

export function SidePanel({ issueKey, data, tree, members, onOpen, onClose }: PanelProps) {
  const issue = data.issues.find((candidate) => candidate.key === issueKey)
  const details = useLeadIssue(issueKey)
  const edit = useEditIssue(issueKey)
  const url = data.site ? `${data.site}/browse/${issueKey}` : undefined
  const parents = tree.ancestors(issueKey).filter((node) => !node.virtual)
  const writable = details.data?.writable
  const unavailable = writable && !writable.ok ? writable.reason : undefined
  const save = (change: IssueChange) => edit.mutate(change)

  return (
    <aside aria-label={`${issueKey} details`} className="bg-background flex h-full min-w-0 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        <nav aria-label="Parents" className="@container/crumbs flex min-w-0 flex-1 items-center gap-1 text-xs whitespace-nowrap">
          {parents.map((parent) => (
            <span key={parent.key} className="flex min-w-0 shrink items-center gap-1">
              <button
                type="button"
                title={`${parent.key} · ${parent.summary}`}
                aria-label={`Open ${parent.key}`}
                onClick={() => onOpen(parent.key)}
                className={cn(
                  'text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1 rounded px-0.5 hover:underline',
                  focusRing,
                )}
              >
                <TypeIcon issue={parent} />
                {/* A narrow panel shows parents as icons only, their key and title in the tooltip. */}
                <span className="hidden truncate @[18rem]/crumbs:inline">{parent.key}</span>
              </button>
              <ChevronRight className="text-muted-foreground size-3 shrink-0" />
            </span>
          ))}
          <span className="flex shrink-0 items-center gap-1 font-medium">
            {issue && <TypeIcon issue={issue} />}
            {issueKey}
          </span>
        </nav>
        {url && <CopyButton value={url} label="Link" className="p-1.5" />}
        {url && (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Open in Jira"
            title="Open in Jira"
            nativeButton={false}
            render={<a href={url} target="_blank" rel="noreferrer" />}
          >
            <ExternalLink />
          </Button>
        )}
        <Button variant="ghost" size="icon-xs" aria-label="Close (Esc)" title="Close (Esc)" onClick={onClose}>
          <X />
        </Button>
      </header>
      {!issue ? (
        <p className="text-muted-foreground p-3 text-sm">{issueKey} isn’t in the team’s tree. Open it in Jira instead.</p>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
          <h2
            className={cn(
              'text-base leading-snug font-semibold wrap-anywhere',
              issue.category === 'done' && 'text-muted-foreground line-through',
            )}
          >
            {issue.summary}
          </h2>
          {unavailable && <p className="text-muted-foreground text-xs">Edits unavailable: {unavailable}</p>}
          {edit.error && (
            <p role="alert" className="text-destructive text-xs wrap-anywhere">
              Couldn’t save: {edit.error.message}
            </p>
          )}
          <dl className="grid grid-cols-[6.5rem_1fr] items-center gap-x-2 gap-y-0.5 text-sm">
            <Field label="Status">
              <StatusPicker issue={issue} details={details.data} data={data} unavailable={unavailable} onPick={save} />
            </Field>
            <Field label="Assignee">
              <AssigneePicker issue={issue} members={members} unavailable={unavailable} onPick={save} />
            </Field>
            <Field label="Priority">
              <PriorityPicker issue={issue} data={data} unavailable={unavailable} onPick={save} />
            </Field>
            <Field label="Merge requests">
              <MergeRequests issue={issue} />
            </Field>
            <Field label="Sprint">
              <span className={cn('px-1', issue.sprint === undefined && 'text-muted-foreground')}>
                {data.sprints.find((sprint) => sprint.id === issue.sprint)?.name ?? 'Backlog'}
              </span>
            </Field>
          </dl>
          <IssueText details={details.data} error={details.error} pending={details.isPending} />
          <Comments issueKey={issueKey} details={details.data} unavailable={unavailable} />
        </div>
      )}
    </aside>
  )
}

function MergeRequests({ issue }: { issue: LeadIssue }) {
  const mrs = useLeadMergeRequests(issue.mrs ? [issue.key] : [])
  return <MrList mrs={mrs.data?.[issue.key]} summary={issue.mrs} error={mrs.error?.message} />
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground py-1 text-xs">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

const TRIGGER = cn(
  'inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-md px-1 py-0.5 text-left hover:bg-muted aria-expanded:bg-muted',
  focusRing,
)

/** A field's Popover of choices, closed once one is picked; shown as plain text, with the reason, when edits are unavailable. */
function Picker({
  label,
  face,
  unavailable,
  children,
}: {
  label: string
  face: ReactNode
  unavailable?: string
  children: (close: () => void) => ReactNode
}) {
  const [open, setOpen] = useState(false)
  if (unavailable) {
    return (
      <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 px-1 py-0.5" title={`Edits unavailable: ${unavailable}`}>
        {face}
      </span>
    )
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label} className={TRIGGER}>
        {face}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-60 gap-0.5 p-1">
        {children(() => setOpen(false))}
      </PopoverContent>
    </Popover>
  )
}

/** The workflow's transitions from the issue's status; Backlog is not offered for an item in the active sprint. */
function StatusPicker({
  issue,
  details,
  data,
  unavailable,
  onPick,
}: {
  issue: LeadIssue
  details: LeadIssueDetails | undefined
  data: LeadData
  unavailable?: string
  onPick: (change: IssueChange) => void
}) {
  const inSprint = issue.sprint !== undefined && issue.sprint === activeSprint(data)?.id
  const transitions = (details?.transitions ?? []).filter(
    (transition) => transition.to !== issue.status && !(inSprint && transition.to === 'Backlog'),
  )
  return (
    <Picker label={`Status: ${issue.status}`} face={<StatusText issue={issue} />} unavailable={unavailable}>
      {(close) =>
        !details ? (
          <p className="text-muted-foreground px-2 py-1 text-xs">Loading the workflow…</p>
        ) : !transitions.length ? (
          <p className="text-muted-foreground px-2 py-1 text-xs">No transition from {issue.status}.</p>
        ) : (
          transitions.map((transition) => (
            <button
              key={transition.id}
              type="button"
              className={OPTION}
              onClick={() => {
                onPick({ field: 'transition', id: transition.id, status: transition.to, category: transition.category })
                close()
              }}
            >
              <StatusDot status={transition.to} category={transition.category} />
              {transition.name}
            </button>
          ))
        )
      }
    </Picker>
  )
}

/** Team members and Unassigned only; someone outside the team is shown, not offered. */
function AssigneePicker({
  issue,
  members,
  unavailable,
  onPick,
}: {
  issue: LeadIssue
  members: Member[]
  unavailable?: string
  onPick: (change: IssueChange) => void
}) {
  const current = issue.assignee
  const inTeam = current !== undefined && members.some((member) => member.accountId === current.accountId)
  const face = (
    <>
      <Avatar name={current?.name} team={inTeam} />
      <span className={cn('truncate', !current && 'text-muted-foreground')}>{current?.name ?? 'Unassigned'}</span>
    </>
  )
  return (
    <Picker label={`Assignee: ${current?.name ?? 'Unassigned'}`} face={face} unavailable={unavailable}>
      {(close) => (
        <>
          {current && !inTeam && <p className="text-muted-foreground px-2 py-1 text-xs">{current.name} is outside the team.</p>}
          {members.map((member) => {
            const chosen = member.accountId === current?.accountId || (!member.accountId && !current)
            return (
              <button
                key={member.accountId ?? 'none'}
                type="button"
                aria-pressed={chosen}
                className={cn(OPTION, chosen && 'bg-muted')}
                onClick={() => {
                  if (!chosen) onPick({ field: 'assignee', accountId: member.accountId ?? null, name: member.name })
                  close()
                }}
              >
                <Avatar name={member.accountId ? member.name : undefined} team />
                <span className="min-w-0 flex-1 truncate">{member.name}</span>
                {chosen && <Check className="size-3.5" />}
              </button>
            )
          })}
        </>
      )}
    </Picker>
  )
}

function PriorityPicker({
  issue,
  data,
  unavailable,
  onPick,
}: {
  issue: LeadIssue
  data: LeadData
  unavailable?: string
  onPick: (change: IssueChange) => void
}) {
  const face = (
    <>
      <PriorityIcon priority={issue.priority} />
      <span className="truncate">{issue.priority ?? 'None'}</span>
    </>
  )
  return (
    <Picker label={`Priority: ${issue.priority ?? 'None'}`} face={face} unavailable={unavailable}>
      {(close) =>
        data.priorities.map((priority) => {
          const chosen = priority.name === issue.priority
          return (
            <button
              key={priority.id}
              type="button"
              aria-pressed={chosen}
              className={cn(OPTION, chosen && 'bg-muted')}
              onClick={() => {
                if (!chosen) onPick({ field: 'priority', id: priority.id, name: priority.name })
                close()
              }}
            >
              <PriorityIcon priority={priority.name} />
              <span className="flex-1">{priority.name}</span>
              {chosen && <Check className="size-3.5" />}
            </button>
          )
        })
      }
    </Picker>
  )
}

function IssueText({ details, error, pending }: { details: LeadIssueDetails | undefined; error: Error | null; pending: boolean }) {
  return (
    <section className="flex flex-col gap-1">
      <h3 className="text-muted-foreground text-xs font-medium">Description</h3>
      {error ? (
        <p role="alert" className="text-destructive text-xs wrap-anywhere">
          Couldn’t load it from Jira: {error.message}
        </p>
      ) : pending ? (
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-4 w-3/5" />
        </div>
      ) : details?.description ? (
        <AdfView doc={details.description} />
      ) : (
        <p className="text-muted-foreground text-sm">No description.</p>
      )}
    </section>
  )
}

const dateTime = (iso: string) => new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

function Comments({ issueKey, details, unavailable }: { issueKey: string; details: LeadIssueDetails | undefined; unavailable?: string }) {
  const comment = useCommentIssue(issueKey)
  const [draft, setDraft] = useState('')
  const post = () => {
    const text = draft.trim()
    if (!text || unavailable) return
    comment.mutate(text, { onError: () => setDraft(text) })
    setDraft('')
  }
  const comments = details?.comments ?? []
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-muted-foreground text-xs font-medium">Comments{details && ` · ${comments.length}`}</h3>
      {comments.map((item) => (
        <div key={item.id} className={cn('bg-muted/50 rounded-lg px-2.5 py-1.5', item.id === 'pending' && 'opacity-60')}>
          <p className="text-muted-foreground text-xs">
            {item.author} · {dateTime(item.created)}
          </p>
          <AdfView doc={item.body} />
        </div>
      ))}
      {comment.error && (
        <p role="alert" className="text-destructive text-xs wrap-anywhere">
          Couldn’t post the comment: {comment.error.message}
        </p>
      )}
      <Textarea
        value={draft}
        disabled={Boolean(unavailable)}
        aria-label="New comment"
        placeholder={unavailable ? 'Comments can’t be posted with this token.' : 'Add a comment… (⌘↵ posts)'}
        className="min-h-16 text-sm"
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault()
            post()
          }
        }}
      />
      <Button size="sm" className="self-end" disabled={!draft.trim() || Boolean(unavailable)} onClick={post}>
        Comment
      </Button>
    </section>
  )
}

const STEP = 16
/** The Lead view's split row, the separator's parent: the width the list and the panel share. */
const rowOf = (handle: Element) => handle.parentElement!.getBoundingClientRect()

/**
 * The line between the list and the panel, from `@3xl`. Dragging it shows the new width straight away and saves it on
 * release; ← and → move it by 16px; a double-click puts the default width back.
 */
export function PanelSeparator({
  width,
  onPreview,
  onResize,
}: {
  width: number
  onPreview: (width: number) => void
  onResize: (width: number | undefined) => void
}) {
  const drag = useRef<{ right: number; rowWidth: number } | null>(null)
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const row = rowOf(event.currentTarget)
    drag.current = { right: row.right, rowWidth: row.width }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (drag.current) onPreview(clampPanelWidth(drag.current.right - event.clientX, drag.current.rowWidth))
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    onResize(width)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = event.key === 'ArrowLeft' ? STEP : event.key === 'ArrowRight' ? -STEP : 0
    if (!by) return
    event.preventDefault()
    onResize(clampPanelWidth(width + by, rowOf(event.currentTarget).width))
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the details panel"
      aria-valuenow={width}
      aria-valuemin={PANEL_WIDTH.min}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onResize(undefined)}
      className={cn(
        'relative z-10 -mr-1.5 hidden w-1.5 shrink-0 cursor-col-resize touch-none @3xl:block',
        'hover:bg-ring/40 focus-visible:bg-ring/50 active:bg-ring/50 outline-none transition-colors',
      )}
    />
  )
}
