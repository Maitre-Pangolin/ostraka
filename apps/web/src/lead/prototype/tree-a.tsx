// PROTOTYPE (#65), throwaway. Tree A, "Grid": one dense tree-table with columns. A global "Expand to" segmented
// control over it; on each row's hover, level chips expand that subtree down to a level (⌥-click a chevron does the
// whole subtree).
import { ChevronRight, ChevronsDownUp } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AssigneePicker, MrChips, PriorityPicker, StatusPicker, TypeIcon } from './bits'
import type { Issue, Level, Tree } from './data'
import { LEVELS, LEVEL_NAME, useExpansion, type Expansion } from './expansion'

export const TREE_A_NAME = 'Grid'

type Props = { tree: Tree; openKey?: string; onOpen: (key: string) => void }

export function TreeA({ tree, openKey, onOpen }: Props) {
  const ex = useExpansion(tree)
  // A new filter opens whatever leads to a match, so matches never hide in folded rows.
  useEffect(() => {
    if (tree.match) ex.revealMatches()
  }, [tree.match])
  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
        <Button variant="outline" size="xs" onClick={() => ex.collapseAll()}>
          <ChevronsDownUp /> Collapse all
        </Button>
        <span className="text-muted-foreground whitespace-nowrap">Expand to</span>
        <div role="group" aria-label="Expand every row to" className="bg-muted flex rounded-lg p-0.5">
          {LEVELS.filter((level) => level < 2).map((level) => (
            <button key={level} type="button" className="hover:bg-background rounded-md px-2 py-0.5 whitespace-nowrap focus-visible:ring-3 focus-visible:ring-ring/50 outline-none" onClick={() => ex.expandAllTo(level)}>
              {LEVEL_NAME[level]}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <span className="text-muted-foreground hidden truncate @3xl:inline">Hover a row for its own levels · ⌥-click a chevron to open all under it</span>
      </div>
      <div role="treegrid" aria-label="RMIs" className="text-sm">
        <div className="text-muted-foreground grid grid-cols-[1fr_auto] items-center gap-2 border-b px-3 py-1 text-xs @md:grid-cols-[1fr_3rem_7rem_4.5rem_1.75rem_1.5rem] @2xl:grid-cols-[1fr_3.5rem_7rem_5.5rem_8.5rem_1.5rem]">
          <span>Item</span>
          <span className="hidden text-right @md:block">Done</span>
          <span className="hidden @md:block">Status</span>
          <span className="hidden @md:block">MR</span>
          <span className="hidden @md:block"><span className="@2xl:hidden" title="Assignee">Who</span><span className="hidden @2xl:inline">Assignee</span></span>
          <span className="sr-only @md:not-sr-only">Prio</span>
        </div>
        {tree.roots.map((root) => (
          <Rows key={root.key} issue={root} depth={0} tree={tree} ex={ex} openKey={openKey} onOpen={onOpen} />
        ))}
      </div>
    </div>
  )
}

function Rows({ issue, depth, tree, ex, openKey, onOpen }: Props & { issue: Issue; depth: number; ex: Expansion }) {
  const shown = tree.visible(issue)
  if (shown === 'hide') return null
  const kids = tree.children(issue.key).filter((c) => tree.visible(c) !== 'hide')
  const open = ex.isOpen(issue.key)
  const { done, total } = tree.progress(issue.key)
  return (
    <>
      <div
        role="row"
        aria-expanded={kids.length ? open : undefined}
        className={cn(
          'group/row hover:bg-muted/60 grid grid-cols-[1fr_auto] items-center gap-2 px-3 py-0.5 @md:grid-cols-[1fr_3rem_7rem_4.5rem_1.75rem_1.5rem] @2xl:grid-cols-[1fr_3.5rem_7rem_5.5rem_8.5rem_1.5rem]',
          issue.level === 2 && 'bg-muted/30 border-t font-medium',
          shown === 'dim' && 'opacity-55',
          openKey === issue.key && 'bg-primary/8',
        )}
      >
        <div className="flex min-w-0 items-center gap-1.5" style={{ paddingLeft: `${depth * 1.25}rem` }}>
          <button
            type="button"
            aria-label={open ? 'Collapse' : 'Expand'}
            className={cn('text-muted-foreground hover:text-foreground grid size-5 shrink-0 place-items-center rounded outline-none focus-visible:ring-3 focus-visible:ring-ring/50', !kids.length && 'invisible')}
            onClick={(event) => (event.altKey ? ex.expandSubtreeTo(issue.key, -1) : ex.toggle(issue.key))}
          >
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
          </button>
          <TypeIcon issue={issue} />
          {!issue.virtual && <span className="text-muted-foreground hidden shrink-0 font-mono text-xs @md:inline">{issue.key}</span>}
          <button
            type="button"
            className={cn('min-w-0 truncate text-left outline-none hover:underline focus-visible:underline', issue.virtual && 'text-muted-foreground italic', issue.category === 'done' && !issue.virtual && 'text-muted-foreground line-through')}
            onClick={() => (issue.virtual ? ex.toggle(issue.key) : onOpen(issue.key))}
          >
            {issue.summary}
          </button>
          <LevelChips issue={issue} tree={tree} ex={ex} />
        </div>
        <span className="text-muted-foreground hidden text-right text-xs tabular-nums @md:block">{total ? `${done}/${total}` : ''}</span>
        <span className="hidden min-w-0 text-xs @md:block">
          <StatusPicker issue={issue} />
        </span>
        <span className="hidden min-w-0 @md:block">
          <MrChips mrs={issue.mrs} compact />
        </span>
        <span className="hidden min-w-0 text-xs @md:block">
          <AssigneePicker issue={issue} showName="wide" />
        </span>
        <span className="flex items-center gap-1">
          <span className="@md:hidden">
            <StatusPicker issue={issue} compact />
          </span>
          <span className="@md:hidden">
            <AssigneePicker issue={issue} />
          </span>
          <PriorityPicker issue={issue} />
        </span>
      </div>
      {open && kids.map((kid) => <Rows key={kid.key} issue={kid} depth={depth + 1} tree={tree} ex={ex} openKey={openKey} onOpen={onOpen} />)}
    </>
  )
}

/** On hover: expand this subtree to a level below it, or fold it all. */
function LevelChips({ issue, tree, ex }: { issue: Issue; tree: Tree; ex: Expansion }) {
  const below = LEVELS.filter((level) => level < issue.level)
  if (!tree.children(issue.key).length || below.length < 2) return null
  const current = ex.depthUnder(issue.key)
  return (
    <span className="ml-1 hidden shrink-0 items-center gap-0.5 group-focus-within/row:flex group-hover/row:flex">
      {below.map((level: Level) => (
        <button
          key={level}
          type="button"
          title={`Open ${issue.key} down to ${LEVEL_NAME[level]}`}
          className={cn(
            'rounded border px-1 text-[0.65rem] leading-4 font-normal outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
            current === level ? 'border-primary bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground',
          )}
          onClick={() => ex.expandSubtreeTo(issue.key, level)}
        >
          {LEVEL_NAME[level]}
        </button>
      ))}
      <button type="button" title="Fold all under it" className="text-muted-foreground hover:text-foreground rounded p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50" onClick={() => ex.collapseSubtree(issue.key)}>
        <ChevronsDownUp className="size-3" />
      </button>
    </span>
  )
}
