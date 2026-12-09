// PROTOTYPE (#65), throwaway. Tree B, "Roadmap cards": each RMI is a card led by its progress (work done / in
// progress / to do), with its own depth stepper (Epics · Stories · Sub-tasks). Epics are rows with their own bar;
// Stories are compact lines; Sub-tasks open inline from a count chip. Keys 1–4 set every card's depth; Focus shows
// one card alone.
import { ChevronRight, Crosshair, ListTree } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { AssigneePicker, PriorityPicker, StatusPicker, TypeIcon } from './bits'
import type { Issue, Level, Tree } from './data'
import { LEVEL_NAME, useExpansion, type Expansion } from './expansion'

export const TREE_B_NAME = 'Roadmap cards'

type Props = { tree: Tree; openKey?: string; onOpen: (key: string) => void }

const DEPTHS: Level[] = [1, 0, -1]

export function TreeB({ tree, openKey, onOpen }: Props) {
  const ex = useExpansion(tree)
  const [focus, setFocus] = useState<string>()
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]') || event.metaKey || event.ctrlKey) return
      const depth = ({ '1': 2, '2': 1, '3': 0, '4': -1 } as Record<string, Level>)[event.key]
      if (depth !== undefined) ex.expandAllTo(depth)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const roots = tree.roots.filter((r) => tree.visible(r) !== 'hide' && (!focus || r.key === focus))
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span>
          Depth for all: <kbd className="bg-muted rounded px-1">1</kbd> RMI · <kbd className="bg-muted rounded px-1">2</kbd> Epic · <kbd className="bg-muted rounded px-1">3</kbd> Story · <kbd className="bg-muted rounded px-1">4</kbd> Sub-task
        </span>
        {focus && (
          <Button variant="outline" size="xs" onClick={() => setFocus(undefined)}>
            Show all RMIs
          </Button>
        )}
      </div>
      {roots.map((rmi) => (
        <RmiCard key={rmi.key} rmi={rmi} tree={tree} ex={ex} openKey={openKey} onOpen={onOpen} focused={focus === rmi.key} onFocus={() => (setFocus(focus === rmi.key ? undefined : rmi.key), ex.expandSubtreeTo(rmi.key, 0))} />
      ))}
    </div>
  )
}

function MixBar({ tree, issueKey, className }: { tree: Tree; issueKey: string; className?: string }) {
  const { done, doing, todo } = tree.workMix(issueKey)
  const total = done + doing + todo
  if (!total) return <div className={cn('bg-muted h-1.5 rounded-full', className)} />
  return (
    <div className={cn('bg-muted flex h-1.5 overflow-hidden rounded-full', className)} title={`${done} done · ${doing} in progress · ${todo} to do`}>
      <div className="bg-success" style={{ width: `${(done / total) * 100}%` }} />
      <div className="bg-primary" style={{ width: `${(doing / total) * 100}%` }} />
    </div>
  )
}

function Title({ issue, onOpen, className }: { issue: Issue; onOpen: (key: string) => void; className?: string }) {
  if (issue.virtual) return <span className={cn('text-muted-foreground min-w-0 truncate italic', className)}>{issue.summary}</span>
  return (
    <button type="button" className={cn('min-w-0 truncate text-left outline-none hover:underline focus-visible:underline', issue.category === 'done' && 'text-muted-foreground line-through', className)} onClick={() => onOpen(issue.key)}>
      {issue.summary}
    </button>
  )
}

function RmiCard({ rmi, tree, ex, openKey, onOpen, focused, onFocus }: Props & { rmi: Issue; ex: Expansion; focused: boolean; onFocus: () => void }) {
  const depth = ex.depthUnder(rmi.key)
  const epics = tree.children(rmi.key).filter((e) => tree.visible(e) !== 'hide')
  const { done, doing, todo } = tree.workMix(rmi.key)
  return (
    <section className={cn('bg-card rounded-xl border', tree.visible(rmi) === 'dim' && 'opacity-60', openKey === rmi.key && 'ring-primary/40 ring-2')}>
      <header className="flex flex-col gap-2 p-3">
        <div className="flex min-w-0 items-center gap-2">
          <TypeIcon issue={rmi} className="size-4" />
          {!rmi.virtual && <span className="text-muted-foreground font-mono text-xs">{rmi.key}</span>}
          <Title issue={rmi} onOpen={onOpen} className="text-base font-semibold" />
          <span className="flex-1" />
          <span className="text-xs">
            <StatusPicker issue={rmi} />
          </span>
        </div>
        <div className="flex items-center gap-3">
          <MixBar tree={tree} issueKey={rmi.key} className="flex-1" />
          <span className="text-muted-foreground shrink-0 text-xs tabular-nums">
            {done} done · {doing} doing · {todo} to do
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1 text-xs">
          <span className="text-muted-foreground mr-1">Show</span>
          <button type="button" className={cn('rounded-md px-2 py-0.5', depth === undefined ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')} onClick={() => ex.collapseSubtree(rmi.key)}>
            {epics.length} Epics, folded
          </button>
          {DEPTHS.map((level) => (
            <button key={level} type="button" className={cn('rounded-md px-2 py-0.5', depth === level ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/70')} onClick={() => ex.expandSubtreeTo(rmi.key, level)}>
              to {LEVEL_NAME[level]}
            </button>
          ))}
          <span className="flex-1" />
          {!rmi.virtual && (
            <Button variant="ghost" size="xs" onClick={onFocus}>
              <Crosshair /> {focused ? 'Unfocus' : 'Focus'}
            </Button>
          )}
        </div>
      </header>
      {ex.isOpen(rmi.key) && (
        <div className="border-t">
          {epics.map((epic) => (
            <EpicRow key={epic.key} epic={epic} tree={tree} ex={ex} openKey={openKey} onOpen={onOpen} />
          ))}
        </div>
      )}
    </section>
  )
}

function EpicRow({ epic, tree, ex, openKey, onOpen }: Props & { epic: Issue; ex: Expansion }) {
  const work = tree.children(epic.key).filter((w) => tree.visible(w) !== 'hide')
  const open = ex.isOpen(epic.key)
  const { done, total } = tree.progress(epic.key)
  return (
    <div className={cn('border-b last:border-b-0', tree.visible(epic) === 'dim' && 'opacity-60')}>
      <div className={cn('hover:bg-muted/50 grid grid-cols-[1fr_auto] items-center gap-3 px-3 py-1.5 text-sm @md:grid-cols-[1fr_8rem_auto]', openKey === epic.key && 'bg-primary/8')}>
        <div className="flex min-w-0 items-center gap-1.5">
          <button type="button" aria-label={open ? 'Collapse' : 'Expand'} className={cn('text-muted-foreground grid size-5 place-items-center rounded', !work.length && 'invisible')} onClick={() => ex.toggle(epic.key)}>
            <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
          </button>
          <TypeIcon issue={epic} />
          {!epic.virtual && <span className="text-muted-foreground hidden font-mono text-xs @md:inline">{epic.key}</span>}
          <Title issue={epic} onOpen={onOpen} className="font-medium" />
        </div>
        <div className="hidden items-center gap-2 @md:flex">
          <MixBar tree={tree} issueKey={epic.key} className="flex-1" />
          <span className="text-muted-foreground text-xs tabular-nums">
            {done}/{total}
          </span>
        </div>
        <div className="flex items-center gap-1 text-xs">
          <StatusPicker issue={epic} compact />
          <AssigneePicker issue={epic} />
        </div>
      </div>
      {open && (
        <ul className="pb-1.5 pl-10">
          {work.map((item) => (
            <WorkLine key={item.key} item={item} tree={tree} ex={ex} openKey={openKey} onOpen={onOpen} />
          ))}
        </ul>
      )}
    </div>
  )
}

function WorkLine({ item, tree, ex, openKey, onOpen }: Props & { item: Issue; ex: Expansion }) {
  const subs = tree.children(item.key).filter((s) => tree.visible(s) !== 'hide')
  const open = ex.isOpen(item.key)
  const { done, total } = tree.progress(item.key)
  return (
    <li className={cn(tree.visible(item) === 'dim' && 'opacity-60')}>
      <div className={cn('hover:bg-muted/50 flex min-w-0 items-center gap-2 rounded-md py-0.5 pr-3 pl-1 text-sm', openKey === item.key && 'bg-primary/8')}>
        <StatusPicker issue={item} compact />
        <TypeIcon issue={item} />
        <span className="text-muted-foreground hidden font-mono text-xs @md:inline">{item.key}</span>
        <Title issue={item} onOpen={onOpen} />
        {total > 0 && (
          <button type="button" aria-expanded={open} className={cn('text-muted-foreground flex shrink-0 items-center gap-0.5 rounded border px-1 text-xs', open && 'border-primary text-primary')} onClick={() => ex.toggle(item.key)}>
            <ListTree className="size-3" />
            {done}/{total}
          </button>
        )}
        <span className="flex-1" />
        <span className="text-muted-foreground hidden truncate text-xs @3xl:inline">{item.status}</span>
        <AssigneePicker issue={item} />
        <PriorityPicker issue={item} />
      </div>
      {open && (
        <ul className="border-border ml-3 border-l pl-3">
          {subs.map((sub) => (
            <li key={sub.key} className={cn('hover:bg-muted/50 flex min-w-0 items-center gap-2 rounded-md py-0.5 pr-3 pl-1 text-xs', openKey === sub.key && 'bg-primary/8')}>
              <StatusPicker issue={sub} compact />
              <Title issue={sub} onOpen={onOpen} />
              <span className="flex-1" />
              <AssigneePicker issue={sub} />
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}
