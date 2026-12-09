// PROTOTYPE (#65), throwaway. Team A, "Columns": one column per member (then Unassigned), side by side and scrolling
// sideways as a board. Each column: the active sprint's work as cards, in progress first; Upcoming folded under it,
// one group per future sprint then Backlog.
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'
import { Avatar, PriorityPicker, StatusPicker, TypeIcon } from './bits'
import { ACTIVE_SPRINT, SPRINT_DAYS_LEFT, TEAM, type Issue, type Tree } from './data'
import { Context, memberWork } from './team-work'

export const TEAM_A_NAME = 'Columns'

type Props = { tree: Tree; showClosed: boolean; openKey?: string; onOpen: (key: string) => void }

export function TeamA({ tree, showClosed, openKey, onOpen }: Props) {
  const columns = [...TEAM.map((m) => ({ id: m.id as string | undefined, name: m.name })), { id: undefined, name: 'Unassigned' }]
  return (
    <div className="flex h-full flex-col">
      <p className="text-muted-foreground px-3 pt-2 text-xs">
        {ACTIVE_SPRINT} · {SPRINT_DAYS_LEFT} days left
      </p>
      <div className="flex min-h-0 flex-1 gap-2 overflow-x-auto p-3">
        {columns.map((column) => (
          <Column key={column.name} id={column.id} name={column.name} tree={tree} showClosed={showClosed} openKey={openKey} onOpen={onOpen} />
        ))}
      </div>
    </div>
  )
}

function Column({ id, name, tree, showClosed, openKey, onOpen }: Props & { id: string | undefined; name: string }) {
  const work = memberWork(tree, id, showClosed)
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set())
  return (
    <section aria-label={name} className="bg-muted/40 flex w-72 shrink-0 flex-col rounded-xl border">
      <header className="flex items-center gap-2 border-b p-2">
        <Avatar id={id} size="md" />
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{name}</p>
          <p className="text-muted-foreground text-xs tabular-nums">
            {work.counts.doing} doing · {work.counts.todo} to do · {work.counts.done} done
          </p>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto p-2">
        {work.sprint.length === 0 && <p className="text-muted-foreground p-1 text-xs">Nothing in this sprint.</p>}
        {work.sprint.map((item) => (
          <Card key={item.key} item={item} tree={tree} open={openKey === item.key} onOpen={onOpen} />
        ))}
        {work.upcoming.length > 0 && <p className="text-muted-foreground mt-2 px-1 text-xs font-medium">Upcoming · {work.counts.upcoming}</p>}
        {work.upcoming.map((group) => {
          const expanded = openGroups.has(group.name)
          return (
            <div key={group.name}>
              <button
                type="button"
                aria-expanded={expanded}
                className="text-muted-foreground hover:text-foreground flex w-full items-center gap-1 rounded px-1 py-0.5 text-xs"
                onClick={() => setOpenGroups((set) => (set.has(group.name) ? new Set([...set].filter((g) => g !== group.name)) : new Set([...set, group.name])))}
              >
                <ChevronRight className={cn('size-3 transition-transform', expanded && 'rotate-90')} />
                {group.name}
                <span className="ml-auto tabular-nums">{group.items.length}</span>
              </button>
              {expanded && (
                <div className="mt-1 flex flex-col gap-1.5">
                  {group.items.map((item) => (
                    <Card key={item.key} item={item} tree={tree} open={openKey === item.key} onOpen={onOpen} />
                  ))}
                </div>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function Card({ item, tree, open, onOpen }: { item: Issue; tree: Tree; open: boolean; onOpen: (key: string) => void }) {
  return (
    <div className={cn('bg-card flex flex-col gap-1 rounded-lg border p-2 text-sm shadow-xs', item.category === 'done' && 'opacity-60', open && 'ring-primary/50 ring-2')}>
      <Context tree={tree} issue={item} />
      <button type="button" className={cn('line-clamp-2 text-left outline-none hover:underline focus-visible:underline', item.category === 'done' && 'line-through')} onClick={() => onOpen(item.key)}>
        {item.summary}
      </button>
      <div className="flex items-center gap-1.5 text-xs">
        <TypeIcon issue={item} />
        <span className="text-muted-foreground font-mono">{item.key}</span>
        <span className="flex-1" />
        <StatusPicker issue={item} />
        <PriorityPicker issue={item} />
      </div>
    </div>
  )
}
