// PROTOTYPE (#65), throwaway. Team, "Stacked load, grouped by Epic": one horizon at a time (Active sprint | Upcoming),
// switched at the top. Each member is a section with their remaining count and a load bar split by status, their work
// under it grouped by Epic, foldable; Upcoming groups by future sprint, then Backlog, then Epic.
import { ChevronRight, Zap } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Avatar, MrChips, PriorityPicker, STATUS_COLOUR, StatusPicker, TypeIcon } from './bits'
import { ACTIVE_SPRINT, SPRINT_DAYS_LEFT, TEAM, type Issue, type Tree } from './data'
import { memberWork, SPRINT_STATUSES, type MemberWork } from './team-work'

export const TEAM_NAME = 'Grouped by Epic'

type Props = { tree: Tree; openKey?: string; onOpen: (key: string) => void }

export function Team({ tree, openKey, onOpen }: Props) {
  const [horizon, setHorizon] = useState<'sprint' | 'upcoming'>('sprint')
  const [folded, setFolded] = useState<Set<string>>(new Set())
  const members = [...TEAM.map((m) => ({ id: m.id as string | undefined, name: m.name })), { id: undefined, name: 'Unassigned' }]
  const works = members.map((m) => ({ ...m, work: memberWork(tree, m.id) }))
  const max = Math.max(1, ...works.map(({ work }) => work.counts.total))
  const remaining = works.reduce((sum, { work }) => sum + work.counts.remaining, 0)
  const upcoming = works.reduce((sum, { work }) => sum + work.counts.upcoming, 0)
  const toggle = (name: string) => setFolded((set) => (set.has(name) ? new Set([...set].filter((n) => n !== name)) : new Set([...set, name])))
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
              onClick={() => toggle(name)}
            >
              <ChevronRight className={cn('text-muted-foreground size-3.5 transition-transform', !isFolded && 'rotate-90')} />
              <Avatar id={id} size="md" />
              <span className="truncate text-sm font-medium">{name}</span>
              <span className="text-right text-sm tabular-nums" title="Stories, Tasks and Bugs not done">
                <strong>{horizon === 'sprint' ? work.counts.remaining : work.counts.upcoming}</strong>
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
                  {SPRINT_STATUSES.map((status) => (
                    <Count key={status} status={status} n={work.counts.byStatus[status] ?? 0} />
                  ))}
                </span>
              ) : (
                <span className="text-muted-foreground hidden text-xs @md:block">{work.upcoming.map((g) => `${g.name.replace('SNG ', '')} ${g.items.length}`).join(' · ')}</span>
              )}
            </button>
            {!isFolded && (
              <div className="pb-2">
                {horizon === 'sprint' ? (
                  work.sprint.length ? (
                    <ByEpic items={work.sprint} tree={tree} openKey={openKey} onOpen={onOpen} />
                  ) : (
                    <p className="text-muted-foreground px-10 text-xs">Nothing in this sprint.</p>
                  )
                ) : work.upcoming.length ? (
                  work.upcoming.map((group) => (
                    <div key={group.name}>
                      <p className="text-muted-foreground px-10 pt-1 text-xs font-medium">
                        {group.name} · {group.items.length}
                      </p>
                      <ByEpic items={group.items} tree={tree} openKey={openKey} onOpen={onOpen} />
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

function Count({ status, n }: { status: string; n: number }) {
  return (
    <span className={cn('inline-flex items-center gap-1', !n && 'text-muted-foreground/60')} title={`${n} ${status}`}>
      <span className={cn('size-2 rounded-sm', STATUS_COLOUR[status], !n && 'opacity-40')} />
      {n}
    </span>
  )
}

function Legend() {
  return (
    <span
      className="text-muted-foreground hidden items-center gap-2.5 text-xs whitespace-nowrap @2xl:flex"
      title="Each bar is that person's Stories, Tasks and Bugs in the sprint, by status; its length compares their load with the busiest person's"
    >
      {SPRINT_STATUSES.map((status) => (
        <span key={status} className="inline-flex items-center gap-1">
          <span className={cn('size-2 rounded-sm', STATUS_COLOUR[status])} />
          {status}
        </span>
      ))}
      <span className="hidden @4xl:inline">· bar length = sprint load</span>
    </span>
  )
}

/** Sprint load by status, nearest to done on the left; scaled to the busiest member so bars compare. */
function LoadBar({ work, max }: { work: MemberWork; max: number }) {
  return (
    <span
      className="bg-muted/60 hidden h-2.5 overflow-hidden rounded-sm @md:flex"
      title={SPRINT_STATUSES.map((status) => `${work.counts.byStatus[status] ?? 0} ${status}`).join(' · ')}
    >
      {SPRINT_STATUSES.map((status) => (
        <span key={status} className={STATUS_COLOUR[status]} style={{ width: `${((work.counts.byStatus[status] ?? 0) / max) * 100}%` }} />
      ))}
    </span>
  )
}

/** A member's items under their Epic, Epics in rank order, No Epic last. */
function ByEpic({ items, tree, openKey, onOpen }: Props & { items: Issue[] }) {
  const epicOf = (item: Issue) => tree.ancestors(item.key).find((a) => a.level === 1 && !a.virtual)
  const groups = new Map<string, { epic?: Issue; items: Issue[] }>()
  for (const item of items) {
    const epic = epicOf(item)
    const key = epic?.key ?? 'none'
    groups.set(key, { epic, items: [...(groups.get(key)?.items ?? []), item] })
  }
  const ordered = [...groups.values()].toSorted((a, b) => (a.epic?.rank ?? Infinity) - (b.epic?.rank ?? Infinity))
  return ordered.map(({ epic, items: inEpic }) => {
    const rmi = epic && tree.ancestors(epic.key).find((a) => a.level === 2 && !a.virtual)
    const left = inEpic.filter((i) => i.level === 0 && i.category !== 'done').length
    return (
      <div key={epic?.key ?? 'none'} className="mt-1 first:mt-0">
        <div className="flex min-w-0 items-center gap-1.5 py-0.5 pr-3 pl-10 text-xs">
          <Zap className={cn('size-3 shrink-0', epic ? 'text-tag-6' : 'text-muted-foreground')} />
          {epic ? (
            <button type="button" className="min-w-0 truncate font-medium outline-none hover:underline focus-visible:underline" title={epic.key} onClick={() => onOpen(epic.key)}>
              {epic.summary}
            </button>
          ) : (
            <span className="text-muted-foreground italic">No Epic</span>
          )}
          {rmi && <span className="text-muted-foreground hidden min-w-0 truncate @2xl:inline">· {rmi.summary}</span>}
          <span className="flex-1" />
          <span className="text-muted-foreground shrink-0 tabular-nums">{left} remaining</span>
        </div>
        <div className="border-border ml-11 border-l">
          {inEpic.map((item) => (
            <Row key={item.key} item={item} open={openKey === item.key} onOpen={onOpen} />
          ))}
        </div>
      </div>
    )
  })
}

/** Status and priority lead the row, so what matters scans down one edge; the item's MRs follow its title. */
function Row({ item, open, onOpen }: { item: Issue; open: boolean; onOpen: (key: string) => void }) {
  return (
    <div
      className={cn(
        'hover:bg-muted/50 grid grid-cols-[auto_auto_1fr] items-center gap-2 py-0.5 pr-3 pl-3 text-sm @3xl:grid-cols-[7rem_auto_auto_1fr]',
        item.category === 'done' && 'opacity-60',
        open && 'bg-primary/8',
      )}
    >
      <span className="hidden min-w-0 text-xs @3xl:block">
        <StatusPicker issue={item} />
      </span>
      <span className="flex items-center gap-0.5">
        <span className="@3xl:hidden">
          <StatusPicker issue={item} compact />
        </span>
        <PriorityPicker issue={item} />
      </span>
      <span className="flex items-center gap-1.5">
        <TypeIcon issue={item} />
        <span className="text-muted-foreground hidden font-mono text-xs @md:inline">{item.key}</span>
      </span>
      <span className="flex min-w-0 items-center gap-2">
        <button type="button" className={cn('min-w-0 truncate text-left outline-none hover:underline focus-visible:underline', item.category === 'done' && 'line-through')} onClick={() => onOpen(item.key)}>
          {item.summary}
        </button>
        <MrChips mrs={item.mrs} />
      </span>
    </div>
  )
}
