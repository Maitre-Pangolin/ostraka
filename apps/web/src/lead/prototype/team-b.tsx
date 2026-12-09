// PROTOTYPE (#65), throwaway. Team B, "Stacked load": one horizon at a time (Active sprint | Upcoming), switched at the
// top. Each member is a section with a load bar (to do / doing / done) and their items as table rows under it,
// foldable; Upcoming groups rows by future sprint, then Backlog.
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Avatar, PriorityPicker, StatusPicker, TypeIcon } from './bits'
import { ACTIVE_SPRINT, SPRINT_DAYS_LEFT, TEAM, type Issue, type Tree } from './data'
import { Context, memberWork, type MemberWork } from './team-work'

export const TEAM_B_NAME = 'Stacked load'

type Props = { tree: Tree; showClosed: boolean; openKey?: string; onOpen: (key: string) => void }

export function TeamB({ tree, showClosed, openKey, onOpen }: Props) {
  const [horizon, setHorizon] = useState<'sprint' | 'upcoming'>('sprint')
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const members = [...TEAM.map((m) => ({ id: m.id as string | undefined, name: m.name })), { id: undefined, name: 'Unassigned' }]
  const works = members.map((m) => ({ ...m, work: memberWork(tree, m.id, showClosed) }))
  const max = Math.max(1, ...works.map(({ work }) => work.counts.todo + work.counts.doing + work.counts.done))
  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
        <div role="group" aria-label="Horizon" className="bg-muted flex rounded-lg p-0.5">
          {(['sprint', 'upcoming'] as const).map((h) => (
            <button key={h} type="button" aria-pressed={horizon === h} className={cn('rounded-md px-2 py-0.5', horizon === h && 'bg-background shadow-xs')} onClick={() => setHorizon(h)}>
              {h === 'sprint' ? `${ACTIVE_SPRINT} · ${SPRINT_DAYS_LEFT}d left` : 'Upcoming'}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <Button variant="ghost" size="xs" onClick={() => setFolded(folded.size ? new Set() : new Set(members.map((m) => m.name)))}>
          {folded.size ? 'Expand all' : 'Collapse all'}
        </Button>
      </div>
      {works.map(({ id, name, work }) => {
        const isFolded = folded.has(name)
        return (
          <section key={name} aria-label={name} className="border-b">
            <button
              type="button"
              aria-expanded={!isFolded}
              className="hover:bg-muted/50 grid w-full grid-cols-[auto_auto_1fr] items-center gap-2 px-3 py-2 text-left @md:grid-cols-[auto_auto_10rem_1fr_auto]"
              onClick={() => setFolded((set) => (set.has(name) ? new Set([...set].filter((n) => n !== name)) : new Set([...set, name])))}
            >
              <ChevronRight className={cn('text-muted-foreground size-3.5 transition-transform', !isFolded && 'rotate-90')} />
              <Avatar id={id} size="md" />
              <span className="truncate text-sm font-medium">{name}</span>
              <LoadBar work={work} max={max} />
              <span className="text-muted-foreground hidden text-xs tabular-nums @md:inline">
                {horizon === 'sprint' ? `${work.counts.doing} doing · ${work.counts.todo} to do · ${work.counts.done} done` : `${work.counts.upcoming} upcoming`}
              </span>
            </button>
            {!isFolded && (
              <div className="pb-2">
                {horizon === 'sprint' ? (
                  work.sprint.length ? (
                    work.sprint.map((item) => <Row key={item.key} item={item} tree={tree} open={openKey === item.key} onOpen={onOpen} />)
                  ) : (
                    <p className="text-muted-foreground px-10 text-xs">Nothing in this sprint.</p>
                  )
                ) : work.upcoming.length ? (
                  work.upcoming.map((group) => (
                    <div key={group.name}>
                      <p className="text-muted-foreground px-10 pt-1 text-xs font-medium">
                        {group.name} · {group.items.length}
                      </p>
                      {group.items.map((item) => (
                        <Row key={item.key} item={item} tree={tree} open={openKey === item.key} onOpen={onOpen} />
                      ))}
                    </div>
                  ))
                ) : (
                  <p className="text-muted-foreground px-10 text-xs">Nothing upcoming.</p>
                )}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

/** Sprint load, scaled to the busiest member so bars compare across people. */
function LoadBar({ work, max }: { work: MemberWork; max: number }) {
  const { todo, doing, done } = work.counts
  const pct = (n: number) => `${(n / max) * 100}%`
  return (
    <span className="hidden h-2 overflow-hidden rounded-full @md:flex" title={`${doing} doing · ${todo} to do · ${done} done`}>
      <span className="bg-primary" style={{ width: pct(doing) }} />
      <span className="bg-muted-foreground/40" style={{ width: pct(todo) }} />
      <span className="bg-success/60" style={{ width: pct(done) }} />
    </span>
  )
}

function Row({ item, tree, open, onOpen }: { item: Issue; tree: Tree; open: boolean; onOpen: (key: string) => void }) {
  return (
    <div className={cn('hover:bg-muted/50 grid grid-cols-[auto_1fr_auto] items-center gap-2 py-0.5 pr-3 pl-10 text-sm @3xl:grid-cols-[7.5rem_auto_1fr_16rem_auto]', item.category === 'done' && 'opacity-60', open && 'bg-primary/8')}>
      <span className="hidden text-xs @3xl:block">
        <StatusPicker issue={item} />
      </span>
      <span className="flex items-center gap-1.5">
        <span className="@3xl:hidden">
          <StatusPicker issue={item} compact />
        </span>
        <TypeIcon issue={item} />
        <span className="text-muted-foreground hidden font-mono text-xs @md:inline">{item.key}</span>
      </span>
      <button type="button" className={cn('min-w-0 truncate text-left outline-none hover:underline focus-visible:underline', item.category === 'done' && 'line-through')} onClick={() => onOpen(item.key)}>
        {item.summary}
      </button>
      <Context tree={tree} issue={item} className="hidden @3xl:block" />
      <PriorityPicker issue={item} />
    </div>
  )
}
