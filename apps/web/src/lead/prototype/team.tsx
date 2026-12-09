// PROTOTYPE (#65), throwaway. Team, "Grouped by Epic": one horizon at a time (Active sprint | Upcoming), switched at
// the top. Each member is a section with their remaining count and their work items per status (a column each,
// labelled once at the top), their work under it grouped by Epic, foldable; Upcoming groups by future sprint, then
// Backlog, then Epic.
import { ChevronRight, Zap } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { Avatar, MrChips, PriorityPicker, STATUS_COLOUR, StatusPicker, TypeIcon } from './bits'
import { ACTIVE_SPRINT, SPRINT_DAYS_LEFT, TEAM, type Issue, type Tree } from './data'
import { SET_CODEC, useStored } from './stored'
import { memberWork, SPRINT_STATUSES } from './team-work'

export const TEAM_NAME = 'Grouped by Epic'

type Horizon = 'sprint' | 'upcoming'

/** The Team tab's horizon and folded members. Held by the Lead view, above the tabs, and kept per browser. */
export function useTeamView() {
  const [horizon, setHorizon] = useStored<Horizon>('ostraka.prototype.lead-team-horizon', () => 'sprint', {
    write: (h) => h,
    read: (raw) => (raw === 'upcoming' ? 'upcoming' : 'sprint'),
  })
  const [folded, setFolded] = useStored('ostraka.prototype.lead-team-folded', () => new Set<string>(), SET_CODEC)
  return { horizon, setHorizon, folded, setFolded }
}
export type TeamView = ReturnType<typeof useTeamView>

type Props = { tree: Tree; openKey?: string; onOpen: (key: string) => void }

/** Chevron, avatar, name, remaining, then one column per status from `@2xl` (one inline strip of counts below). */
const COLUMNS = 'grid-cols-[auto_auto_1fr_auto] @md:grid-cols-[auto_auto_1fr_auto_auto] @2xl:grid-cols-[0.875rem_1.75rem_1fr_6.5rem_repeat(5,4.25rem)]'

export function Team({ tree, openKey, onOpen, view }: Props & { view: TeamView }) {
  const { horizon, setHorizon, folded, setFolded } = view
  const members = [...TEAM.map((m) => ({ id: m.id as string | undefined, name: m.name })), { id: undefined, name: 'Unassigned' }]
  const works = members.map((m) => ({ ...m, work: memberWork(tree, m.id) }))
  const remaining = works.reduce((sum, { work }) => sum + work.counts.remaining, 0)
  const upcoming = works.reduce((sum, { work }) => sum + work.counts.upcoming, 0)
  const teamByStatus = (status: string) => works.reduce((sum, { work }) => sum + (work.counts.byStatus[status] ?? 0), 0)
  const toggle = (name: string) => setFolded((set) => (set.has(name) ? new Set([...set].filter((n) => n !== name)) : new Set([...set, name])))
  return (
    <div className="flex flex-col">
      <div className="bg-background sticky top-0 z-10 border-b text-xs">
        <div className="flex items-center gap-2 px-3 py-1.5">
          <div role="group" aria-label="Horizon" className="bg-muted flex rounded-lg p-0.5">
            {(['sprint', 'upcoming'] as const).map((h) => (
              <button key={h} type="button" aria-pressed={horizon === h} className={cn('rounded-md px-2 py-0.5 whitespace-nowrap', horizon === h && 'bg-background shadow-xs')} onClick={() => setHorizon(h)}>
                {h === 'sprint' ? `${ACTIVE_SPRINT} · ${SPRINT_DAYS_LEFT}d left · ${remaining} remaining` : `Upcoming · ${upcoming}`}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <Button variant="ghost" size="xs" onClick={() => setFolded(folded.size ? new Set() : new Set(members.map((m) => m.name)))}>
            {folded.size ? 'Expand all' : 'Collapse all'}
          </Button>
        </div>
        {horizon === 'sprint' && (
          // Column labels, with the team's total under each: the counts in every member's header line up with them.
          <div className={cn('text-muted-foreground hidden items-end gap-2 px-3 pb-1 @2xl:grid', COLUMNS)}>
            <span className="col-span-3" />
            <span className="text-right" title="Stories, Tasks and Bugs not done">Remaining</span>
            {SPRINT_STATUSES.map((status) => (
              <span key={status} className="flex flex-col items-center leading-tight whitespace-nowrap" title={`${teamByStatus(status)} ${status} across the team`}>
                <span className="inline-flex items-center gap-1">
                  <span className={cn('size-2 rounded-sm', STATUS_COLOUR[status])} />
                  {status}
                </span>
                <span className="tabular-nums opacity-70">{teamByStatus(status)}</span>
              </span>
            ))}
          </div>
        )}
      </div>
      {works.map(({ id, name, work }) => {
        const isFolded = folded.has(name)
        return (
          <section key={name} aria-label={name} className="border-b">
            <button type="button" aria-expanded={!isFolded} className={cn('hover:bg-muted/50 grid w-full items-center gap-2 px-3 py-2 text-left', COLUMNS)} onClick={() => toggle(name)}>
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
              {horizon === 'sprint' ? (
                <>
                  {/* Narrower: the counts inline, each with its status in the tooltip. */}
                  <span className="hidden items-center gap-2.5 text-xs tabular-nums @md:flex @2xl:hidden">
                    {SPRINT_STATUSES.map((status) => (
                      <Count key={status} status={status} n={work.counts.byStatus[status] ?? 0} />
                    ))}
                  </span>
                  {SPRINT_STATUSES.map((status) => (
                    <span key={status} className="hidden justify-center text-sm @2xl:flex">
                      <Count status={status} n={work.counts.byStatus[status] ?? 0} />
                    </span>
                  ))}
                </>
              ) : (
                <span className="text-muted-foreground hidden truncate text-xs @md:block @2xl:col-span-5">
                  {work.upcoming.map((g) => `${g.name.replace('SNG ', '')} ${g.items.length}`).join(' · ')}
                </span>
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

/** A count in its status colour; none shows as a faint dash so the numbers that matter stand out. */
function Count({ status, n }: { status: string; n: number }) {
  return (
    <span className={cn('inline-flex items-center gap-1 tabular-nums', !n && 'text-muted-foreground/50')} title={`${n} ${status}`}>
      <span className={cn('size-2 rounded-sm', STATUS_COLOUR[status], !n && 'opacity-30')} />
      {n || '–'}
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
