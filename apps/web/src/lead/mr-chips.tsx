// MR chips: a ticket's merge requests from GitLab, as an icon and `!iid` linking to the MR (new tab). The state shows
// by icon and colour (open `tag-3`, draft dashed and muted, merged `tag-6`, closed muted and struck); in words, with
// the full Reference and title, in the tooltip. Several MRs: the most telling one, then `+n`.
import type { DevSummary, LeadMergeRequest } from '@ostraka/core/lead'
import { GitMerge, GitPullRequest, GitPullRequestArrow, GitPullRequestClosed, GitPullRequestDraft } from 'lucide-react'
import { cn } from '@/lib/utils'

type Shown = 'opened' | 'draft' | 'merged' | 'closed'

const LOOK: Record<Shown, { icon: typeof GitMerge; label: string; className: string }> = {
  opened: { icon: GitPullRequestArrow, label: 'Open', className: 'text-tag-3 border-tag-3/40 bg-tag-3/8' },
  draft: { icon: GitPullRequestDraft, label: 'Draft', className: 'text-muted-foreground border-dashed' },
  merged: { icon: GitMerge, label: 'Merged', className: 'text-tag-6 border-tag-6/40 bg-tag-6/8' },
  closed: { icon: GitPullRequestClosed, label: 'Closed', className: 'text-muted-foreground line-through' },
}
/** Open MRs first, then drafts, merged, closed. */
const ORDER: Record<Shown, number> = { opened: 0, draft: 1, merged: 2, closed: 3 }

const shown = (mr: LeadMergeRequest): Shown => (mr.state === 'opened' && mr.draft ? 'draft' : mr.state)
const iid = (reference: string) => reference.slice(reference.lastIndexOf('!'))

export function MrChip({ mr }: { mr: LeadMergeRequest }) {
  const look = LOOK[shown(mr)]
  const Icon = look.icon
  return (
    <a
      href={mr.url}
      target="_blank"
      rel="noreferrer"
      title={`${look.label} MR ${mr.reference}\n${mr.title}`}
      className={cn(
        'focus-visible:ring-ring/50 inline-flex shrink-0 items-center gap-0.5 rounded border px-1 font-mono text-[0.7rem] leading-4 outline-none hover:underline focus-visible:ring-3',
        look.className,
      )}
    >
      <Icon className="size-3" />
      {iid(mr.reference)}
    </a>
  )
}

/**
 * A row's MRs: the first in order, then `+n` carrying the rest in its title. Until GitLab answers (or when it can't),
 * Jira's own count shows, muted, with the reason in its title.
 */
export function MrChips({ mrs, summary, error }: { mrs: LeadMergeRequest[] | undefined; summary: DevSummary | undefined; error?: string }) {
  if (!summary) return null
  if (!mrs) {
    return (
      <span
        title={error ? `GitLab: ${error}` : `${summary.count} MR${summary.count === 1 ? '' : 's'} in Jira`}
        className="text-muted-foreground inline-flex shrink-0 items-center gap-0.5 text-[0.7rem]"
      >
        <GitPullRequest className="size-3" />
        {summary.count}
      </span>
    )
  }
  if (!mrs.length) return null
  const [first, ...rest] = mrs.toSorted((a, b) => ORDER[shown(a)] - ORDER[shown(b)])
  return (
    <span className="inline-flex shrink-0 items-center gap-1">
      <MrChip mr={first!} />
      {rest.length > 0 && (
        <span
          className="text-muted-foreground text-[0.7rem]"
          title={rest.map((mr) => `${LOOK[shown(mr)].label} ${mr.reference}`).join('\n')}
        >
          +{rest.length}
        </span>
      )}
    </span>
  )
}

/** The side panel's list: each MR's chip and its repository. */
export function MrList({ mrs, summary, error }: { mrs: LeadMergeRequest[] | undefined; summary: DevSummary | undefined; error?: string }) {
  if (!summary) return <span className="text-muted-foreground px-1">None linked</span>
  if (!mrs) return <MrChips mrs={undefined} summary={summary} error={error} />
  if (!mrs.length) return <span className="text-muted-foreground px-1">None found in GitLab</span>
  return (
    <ul className="flex flex-col gap-1 px-1 py-0.5">
      {mrs
        .toSorted((a, b) => ORDER[shown(a)] - ORDER[shown(b)])
        .map((mr) => (
          <li key={mr.reference} className="flex min-w-0 items-center gap-1.5">
            <MrChip mr={mr} />
            <span className="text-muted-foreground truncate text-xs" title={mr.title}>
              {mr.reference.slice(0, mr.reference.lastIndexOf('!'))}
            </span>
          </li>
        ))}
    </ul>
  )
}
