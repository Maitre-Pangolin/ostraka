// PROTOTYPE (#65), throwaway: the filter bar both tabs share. Chips per field (Status, Assignee, Priority, Type), each
// a Popover checklist with Invert ("is not"); groups combine with All (and) or Any (or); Reset clears everything. Lives in the URL.
import { ArrowLeftRight, Check, RotateCcw, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { Avatar, PriorityIcon, statusColour } from './bits'
import { PEOPLE, PRIORITIES, type Category, type Issue, type IssueType, type Priority } from './data'

export const GROUPS = ['status', 'who', 'prio', 'type'] as const
export type Group = (typeof GROUPS)[number]

export type Filter = { [G in Group]?: string[] } & { not?: Group[]; any?: true }

export function parseFilter(search: Record<string, unknown>): Filter {
  const list = (value: unknown) => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : typeof value === 'string' ? [value] : [])
  const filter: Filter = {}
  for (const group of GROUPS) {
    const values = list(search[group])
    if (values.length) filter[group] = values
  }
  const not = list(search.not).filter((g): g is Group => (GROUPS as readonly string[]).includes(g) && !!filter[g as Group])
  if (not.length) filter.not = not
  if ((search.any === true || search.any === 'true') && GROUPS.filter((g) => filter[g]).length > 1) filter.any = true
  return filter
}

const valueOf: Record<Group, (issue: Issue) => string> = {
  status: (i) => i.status,
  who: (i) => i.assignee ?? 'none',
  prio: (i) => i.priority,
  type: (i) => i.type,
}

/** Whether an issue matches; undefined when no filter is set (everything shows). */
export function matcher(filter: Filter): ((issue: Issue) => boolean) | undefined {
  const active = GROUPS.filter((g) => filter[g]?.length)
  if (!active.length) return undefined
  const test = (issue: Issue, group: Group) => filter[group]!.includes(valueOf[group](issue)) !== !!filter.not?.includes(group)
  return (issue) => (filter.any ? active.some((g) => test(issue, g)) : active.every((g) => test(issue, g)))
}

type Option = { value: string; label: string; icon?: React.ReactNode }

/** Statuses in workflow order, each with its category's dot. */
const STATUS_ORDER: [string, Category][] = [
  ['Discovery', 'new'],
  ['Backlog', 'new'],
  ['To Do', 'new'],
  ['Execute', 'indeterminate'],
  ['In Progress', 'indeterminate'],
  ['In Review', 'indeterminate'],
  ['Blocked', 'indeterminate'],
  ['Done', 'done'],
]
const TYPES: IssueType[] = ['RMI', 'Epic', 'Story', 'Task', 'Bug', 'Sub-task']

const OPTIONS: Record<Group, Option[]> = {
  status: STATUS_ORDER.map(([status, category]) => ({ value: status, label: status, icon: <StatusDot status={status} category={category} /> })),
  who: [...PEOPLE.map((p) => ({ value: p.id, label: p.name, icon: <Avatar id={p.id} /> })), { value: 'none', label: 'Unassigned', icon: <Avatar id={undefined} /> }],
  prio: PRIORITIES.map((p: Priority) => ({ value: p, label: p, icon: <PriorityIcon priority={p} /> })),
  type: TYPES.map((t) => ({ value: t, label: t })),
}
/** A component, not a class picked at load, so the dot follows the prototype's palette switch. */
function StatusDot({ status, category }: { status: string; category: Category }) {
  return <span className={cn('size-2 rounded-full', statusColour(status, category))} />
}
const LABEL: Record<Group, string> = { status: 'Status', who: 'Assignee', prio: 'Priority', type: 'Type' }

export function FilterBar({ filter, onChange }: { filter: Filter; onChange: (next: Filter) => void }) {
  const active = GROUPS.filter((g) => filter[g]?.length)
  const set = (group: Group, values: string[]) => {
    const next: Filter = { ...filter, [group]: values.length ? values : undefined }
    if (!values.length) next.not = filter.not?.filter((g) => g !== group)
    onChange(next)
  }
  const toggleNot = (group: Group) =>
    onChange({ ...filter, not: filter.not?.includes(group) ? filter.not.filter((g) => g !== group) : [...(filter.not ?? []), group] })
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      {GROUPS.map((group) => (
        <Chip key={group} group={group} filter={filter} onSet={(values) => set(group, values)} onToggleNot={() => toggleNot(group)} />
      ))}
      {active.length > 1 && (
        <div role="group" aria-label="Match" className="bg-muted flex rounded-md p-0.5">
          {(['all', 'any'] as const).map((m) => (
            <button
              key={m}
              type="button"
              aria-pressed={(m === 'any') === !!filter.any}
              title={m === 'all' ? 'Items matching every chip (and)' : 'Items matching any chip (or)'}
              className={cn('rounded px-1.5', (m === 'any') === !!filter.any && 'bg-background shadow-xs')}
              onClick={() => onChange({ ...filter, any: m === 'any' ? true : undefined })}
            >
              {m === 'all' ? 'All (and)' : 'Any (or)'}
            </button>
          ))}
        </div>
      )}
      {active.length > 0 && (
        <Button variant="ghost" size="xs" onClick={() => onChange({})}>
          <RotateCcw /> Reset
        </Button>
      )}
    </div>
  )
}

function Chip({ group, filter, onSet, onToggleNot }: { group: Group; filter: Filter; onSet: (values: string[]) => void; onToggleNot: () => void }) {
  const chosen = filter[group] ?? []
  const inverted = !!filter.not?.includes(group)
  const options = OPTIONS[group]
  const summary = chosen.length === 0 ? '' : chosen.length <= 2 ? chosen.map((v) => options.find((o) => o.value === v)?.label ?? v).join(', ') : `${chosen.length}`
  return (
    <Popover>
      <PopoverTrigger
        className={cn(
          'inline-flex h-6 items-center gap-1 rounded-md border px-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
          chosen.length ? 'border-primary/40 bg-primary/10 text-primary' : 'text-muted-foreground hover:text-foreground border-dashed',
        )}
      >
        {LABEL[group]}
        {chosen.length > 0 && (
          <>
            <span className="opacity-70">{inverted ? 'is not' : 'is'}</span>
            <span className="max-w-40 truncate font-medium">{summary}</span>
            <span
              role="button"
              tabIndex={0}
              aria-label={`Clear ${LABEL[group]}`}
              className="hover:bg-primary/20 -mr-1 rounded p-0.5"
              onClick={(event) => (event.stopPropagation(), onSet([]))}
            >
              <X className="size-3" />
            </span>
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 gap-0.5 p-1">
        {options.map((option) => {
          const on = chosen.includes(option.value)
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={on}
              className="hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-1 text-left text-sm"
              onClick={() => onSet(on ? chosen.filter((v) => v !== option.value) : [...chosen, option.value])}
            >
              <span className={cn('grid size-3.5 place-items-center rounded-sm border', on && 'bg-primary border-primary text-primary-foreground')}>{on && <Check className="size-2.5" />}</span>
              {option.icon}
              {option.label}
            </button>
          )
        })}
        <div className="mt-1 flex items-center gap-1 border-t pt-1">
          <Button
            variant={inverted ? 'secondary' : 'ghost'}
            size="xs"
            aria-pressed={inverted}
            title="Show items NOT in this selection"
            disabled={!chosen.length}
            onClick={onToggleNot}
          >
            <ArrowLeftRight /> Invert
          </Button>
          <span className="flex-1" />
          {chosen.length > 0 && (
            <Button variant="ghost" size="xs" onClick={() => onSet([])}>
              Clear
            </Button>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
