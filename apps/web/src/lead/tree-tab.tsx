// The Tree tab: one dense tree-table of the team's work, RMIs → Epics → Stories, Tasks and Bugs → sub-tasks, with a
// No RMI root at the bottom. Collapse all and "Expand to" fold the whole tree; on a row's hover, level chips open its
// subtree to a level or fold it all; ⌥-click a chevron opens the whole subtree. The fold is kept per browser.
import { depthUnder, LEVEL_NAMES, type LeadMergeRequest, type LeadNode, type LeadTree } from '@ostraka/core/lead'
import { ChevronRight, ChevronsDownUp } from 'lucide-react'
import type { ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Avatar, PriorityIcon, StatusText, TypeIcon } from './bits'
import { MrChips } from './mr-chips'

/** What the Tree's rows need from the view: the fold, the team, and what a title or key opens. */
export type TreeProps = {
  tree: LeadTree
  open: ReadonlySet<string>
  onToggle: (key: string) => void
  onOpenSubtree: (key: string, level: number) => void
  onFoldSubtree: (key: string) => void
  onCollapseAll: () => void
  onExpandAllTo: (level: number) => void
  /** Jira account ids of the team's members. */
  team: ReadonlySet<string>
  /** The issue's page in Jira; undefined without `jira.site`. */
  issueUrl: (key: string) => string | undefined
  /** The issue open in the side panel, and what opens one. */
  openKey?: string
  onOpenIssue: (key: string) => void
  /** The shown rows' MRs from GitLab, by key; why not, when GitLab failed. */
  mrs?: Record<string, LeadMergeRequest[]>
  mrError?: string
}

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/**
 * Columns: the item, done/total, status, MR, assignee, priority. Status shrinks to its dot below `@md`, the assignee to
 * its avatar below `@2xl`.
 */
const COLUMNS =
  'grid grid-cols-[1fr_auto] items-center gap-2 px-3 @md:grid-cols-[1fr_3rem_7rem_4.5rem_1.5rem_1.25rem] @2xl:grid-cols-[1fr_3.5rem_7rem_5.5rem_8.5rem_1.25rem]'

export function TreeTab(props: TreeProps) {
  const { tree, onCollapseAll, onExpandAllTo } = props
  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 flex items-center gap-2 border-b px-3 py-1 text-xs">
        <Button variant="ghost" size="xs" onClick={onCollapseAll}>
          <ChevronsDownUp /> Collapse all
        </Button>
        <span className="text-muted-foreground whitespace-nowrap">Expand to</span>
        <div role="group" aria-label="Expand every row to" className="bg-muted flex rounded-md p-0.5">
          {[1, 0, -1].map((level) => (
            <button
              key={level}
              type="button"
              className={cn('hover:bg-background rounded px-1.5 leading-5 whitespace-nowrap', focusRing)}
              onClick={() => onExpandAllTo(level)}
            >
              {LEVEL_NAMES[level]}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <span className="text-muted-foreground hidden truncate @3xl:inline">⌥-click a chevron to open all under it</span>
      </div>
      <div aria-label="The team's work" className="text-sm">
        <div className={cn(COLUMNS, 'text-muted-foreground border-b py-1 text-xs')}>
          <span>Item</span>
          <span className="hidden text-right @md:block">Done</span>
          <span className="hidden @md:block">Status</span>
          <span className="hidden @md:block">MR</span>
          <span className="hidden @md:block">
            <span className="@2xl:hidden" title="Assignee">
              Who
            </span>
            <span className="hidden @2xl:inline">Assignee</span>
          </span>
          <span className="sr-only">Priority</span>
        </div>
        {tree.roots.map((root) => (
          <Rows key={root.key} node={root} depth={0} {...props} />
        ))}
      </div>
    </div>
  )
}

function Rows({ node, depth, ...props }: TreeProps & { node: LeadNode; depth: number }) {
  const { tree, open, onToggle, onOpenSubtree, team, issueUrl } = props
  const shown = tree.visible(node)
  if (shown === 'hide') return null
  const kids = tree.children(node.key).filter((child) => tree.visible(child) !== 'hide')
  const isOpen = open.has(node.key) && kids.length > 0
  const { done, total } = tree.progress(node.key)
  const finished = node.category === 'done' && !node.virtual
  const assignee = node.virtual ? null : (
    <Avatar name={node.assignee?.name} team={node.assignee !== undefined && team.has(node.assignee.accountId)} />
  )
  const url = node.virtual ? undefined : issueUrl(node.key)
  return (
    <>
      <div
        data-issue={node.key}
        className={cn(
          COLUMNS,
          'group/row hover:bg-muted/60 py-0.5',
          node.level >= 2 && 'bg-muted/30 border-t font-medium',
          shown === 'dim' && 'opacity-55',
          props.openKey === node.key && 'bg-primary/8',
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${depth * 1.25}rem` }}>
          <button
            type="button"
            aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${node.virtual ? node.summary : node.key}`}
            aria-expanded={kids.length ? isOpen : undefined}
            title="⌥-click opens all under it"
            className={cn(
              'text-muted-foreground hover:text-foreground grid size-5 shrink-0 place-items-center rounded',
              focusRing,
              !kids.length && 'invisible',
            )}
            onClick={(event) => (event.altKey ? onOpenSubtree(node.key, -1) : onToggle(node.key))}
          >
            <ChevronRight className={cn('size-3.5 transition-transform', isOpen && 'rotate-90')} />
          </button>
          <TypeIcon issue={node} />
          {!node.virtual && <IssueKey issueKey={node.key} url={url} />}
          {node.virtual ? (
            <button
              type="button"
              className={cn('text-muted-foreground min-w-0 truncate pr-0.5 text-left italic', focusRing)}
              onClick={() => onToggle(node.key)}
            >
              {node.summary}
            </button>
          ) : (
            <button
              type="button"
              title={node.summary}
              onClick={() => props.onOpenIssue(node.key)}
              className={cn(
                'min-w-0 truncate rounded text-left hover:underline',
                focusRing,
                finished && 'text-muted-foreground line-through',
              )}
            >
              {node.summary}
            </button>
          )}
          {kids.length > 0 && <LevelChips node={node} {...props} onOpenSubtree={onOpenSubtree} />}
        </div>
        <span className="text-muted-foreground hidden text-right text-xs tabular-nums @md:block">
          {total && !node.virtual ? `${done}/${total}` : ''}
        </span>
        <span className="hidden min-w-0 text-xs @md:block">{!node.virtual && <StatusText issue={node} />}</span>
        <span className="hidden min-w-0 @md:block">
          <MrChips mrs={props.mrs?.[node.key]} summary={node.mrs} error={props.mrError} />
        </span>
        <span className="hidden min-w-0 items-center gap-1.5 text-xs @md:flex">
          {assignee}
          {!node.virtual && (
            <span className={cn('hidden truncate @2xl:inline', !node.assignee && 'text-muted-foreground')}>
              {node.assignee?.name ?? 'Unassigned'}
            </span>
          )}
        </span>
        <span className="flex items-center justify-end gap-1">
          {!node.virtual && (
            <>
              <span className="@md:hidden">
                <StatusText issue={node} compact />
              </span>
              <span className="flex @md:hidden">
                <MrChips mrs={props.mrs?.[node.key]} summary={node.mrs} error={props.mrError} />
              </span>
              <span className="@md:hidden">{assignee}</span>
              <PriorityIcon priority={node.priority} />
            </>
          )}
        </span>
      </div>
      {isOpen && kids.map((kid) => <Rows key={kid.key} node={kid} depth={depth + 1} {...props} />)}
    </>
  )
}

/** The key, linking to the issue's page in Jira (new tab); from `@md` up. */
export function IssueKey({ issueKey, url, className }: { issueKey: string; url: string | undefined; className?: string }): ReactNode {
  const look = cn('text-muted-foreground hidden shrink-0 font-mono text-xs @md:inline', className)
  if (!url) return <span className={look}>{issueKey}</span>
  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      title="Open in Jira"
      className={cn(look, 'hover:text-foreground rounded hover:underline', focusRing)}
    >
      {issueKey}
    </a>
  )
}

/** On hover or focus: open this row's subtree down to a level below it, or fold all under it. */
function LevelChips({ node, tree, open, onOpenSubtree, onFoldSubtree }: TreeProps & { node: LeadNode }) {
  const below = [1, 0, -1].filter((level) => level < node.level)
  if (below.length < 2) return null
  const current = depthUnder(tree, open, node.key)
  const name = node.virtual ? node.summary : node.key
  return (
    <span className="ml-1 hidden shrink-0 items-center gap-0.5 font-normal group-focus-within/row:flex group-hover/row:flex">
      {below.map((level) => (
        <button
          key={level}
          type="button"
          title={`Open ${name} down to ${LEVEL_NAMES[level]}`}
          aria-pressed={current === level}
          className={cn(
            'rounded border px-1 text-[0.65rem] leading-4',
            focusRing,
            current === level ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => onOpenSubtree(node.key, level)}
        >
          {LEVEL_NAMES[level]}
        </button>
      ))}
      <button
        type="button"
        title={`Fold all under ${name}`}
        aria-label={`Fold all under ${name}`}
        className={cn('text-muted-foreground hover:text-foreground rounded p-0.5', focusRing)}
        onClick={() => onFoldSubtree(node.key)}
      >
        <ChevronsDownUp className="size-3" />
      </button>
    </span>
  )
}
