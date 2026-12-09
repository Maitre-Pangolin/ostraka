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

type Props = { tree: Tree; openKey?: string; onOpen: (key: string) => void }

export function TeamB({ tree, openKey, onOpen }: Props) {
  const [horizon, setHorizon] = useState<'sprint' | 'upcoming'>('sprint')
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const members = [...TEAM.map((m) => ({ id: m.id as string | undefined, name: m.name })), { id: undefined, name: 'Unassigned' }]
  const works = members.map((m) => ({ ...m, work: memberWork(tree, m.id) }))
  const max = Math.max(1, ...works.map(({ work }) => work.counts.todo + work.counts.doing + work.counts.done))
  const remaining = works.reduce((sum, { work }) => sum + work.counts.todo + work.counts.doing, 0)
  const upcoming = works.reduce((sum, { work }) => sum + work.counts.upcoming, 0)
  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 flex items-center gap-2 border-b px-3 py-1.5 text-xs">
        <div role="group" aria-label="Horizon" className="bg-muted flex rounded-lg p-0.5">
          {(['sprint', 'upcoming'] as const).map((h) => (
            <button key={h} type="button" aria-pressed={horizon === h} className={cn('rounded-md px-2 py-0.5 whitespace-nowrap', horizon === h && 'bg-background shadow-xs')} onClick={() => setHorizon(h)}>
              {h === 'sprint' ? `${ACTIVE_SPRINT} · ${SPRINT_DAYS_LEFT}d left · ${remaining} remaining` : `Upcoming · ${upcoming}`}
            </button>
          ))}
        </div>
        {horizon === 'sprint' && <Legend />}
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
              className="hover:bg-muted/50 grid w-full grid-cols-[auto_auto_1fr_auto] items-center gap-2 px-3 py-2 text-left @md:grid-cols-[auto_auto_9rem_6rem_1fr_auto]"
              onClick={() => setFolded((set) => (set.has(name) ? new Set([...set].filter((n) => n !== name)) : new Set([...set, name])))}
            >
              <ChevronRight className={cn('text-muted-foreground size-3.5 transition-transform', !isFolded && 'rotate-90')} />
              <Avatar id={id} size="md" />
              <span className="truncate text-sm font-medium">{name}</span>
              <span className="text-right text-sm tabular-nums" title="Stories, Tasks and Bugs not done">
                <strong>{horizon === 'sprint' ? work.counts.todo + work.counts.doing : work.counts.upcoming}</strong>
                <span className="text-muted-foreground text-xs"> {horizon === 'sprint' ? 'remaining' : 'upcoming'}</span>
                {horizon === 'sprint' && work.counts.openSubtasks > 0 && (
                  <span className="text-muted-foreground block text-[0.7rem] leading-3" title="Open Sub-tasks assigned to them, not counted in remaining">
                    + {work.counts.openSubtasks} sub-task{work.counts.openSubtasks > 1 ? 's' : ''}
                  </span>
                )}
              </span>
              {horizon === 'sprint' ? <LoadBar work={work} max={max} /> : <span className="hidden @md:block" />}
              {horizon === 'sprint' ? (
                <span className="hidden items-center gap-2 text-xs tabular-nums @md:flex">
                  <Count kind="done" n={work.counts.done} />
                  <Count kind="doing" n={work.counts.doing} />
                  <Count kind="todo" n={work.counts.todo} />
                </span>
              ) : (
                <span className="text-muted-foreground hidden text-xs @md:block">{work.upcoming.map((g) => `${g.name.replace('SNG ', '')} ${g.items.length}`).join(' · ')}</span>
              )}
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

/** The same three colours everywhere: bar segments, counts and legend. */
const SEGMENT = {
  done: { label: 'Done', className: 'bg-success' },
  doing: { label: 'In progress', className: 'bg-primary' },
  todo: { label: 'To do', className: 'bg-muted-foreground/45' },
} as const

function Count({ kind, n }: { kind: keyof typeof SEGMENT; n: number }) {
  return (
    <span className={cn('inline-flex items-center gap-1', !n && 'text-muted-foreground')} title={`${n} ${SEGMENT[kind].label.toLowerCase()}`}>
      <span className={cn('size-2 rounded-sm', SEGMENT[kind].className)} />
      {n}
    </span>
  )
}

function Legend() {
  return (
    <span className="text-muted-foreground hidden items-center gap-2.5 text-xs whitespace-nowrap @2xl:flex" title="Each bar is that person's Stories, Tasks and Bugs in the sprint; its length compares their load with the busiest person's">
      {(Object.keys(SEGMENT) as (keyof typeof SEGMENT)[]).map((kind) => (
        <span key={kind} className="inline-flex items-center gap-1">
          <span className={cn('size-2 rounded-sm', SEGMENT[kind].className)} />
          {SEGMENT[kind].label}
        </span>
      ))}
      <span className="hidden @4xl:inline">· bar length = sprint load</span>
    </span>
  )
}

/** Sprint load: Done, then In progress, then To do, left to right; scaled to the busiest member so bars compare. */
function LoadBar({ work, max }: { work: MemberWork; max: number }) {
  const { todo, doing, done } = work.counts
  const pct = (n: number) => `${(n / max) * 100}%`
  return (
    <span className="bg-muted/60 hidden h-2.5 overflow-hidden rounded-sm @md:flex" title={`${done} done · ${doing} in progress · ${todo} to do (Stories, Tasks, Bugs)`}>
      <span className={SEGMENT.done.className} style={{ width: pct(done) }} />
      <span className={SEGMENT.doing.className} style={{ width: pct(doing) }} />
      <span className={SEGMENT.todo.className} style={{ width: pct(todo) }} />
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
