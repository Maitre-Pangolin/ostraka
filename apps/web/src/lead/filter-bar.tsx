// The filter bar both Lead tabs share: a chip per field (Status, Assignee, Priority, Type), each a Popover checklist
// with Invert ("is not"); All (and) / Any (or) between chips once two are set; Reset. The filter lives in the URL and
// matching is core's (`leadMatcher` in `@ostraka/core/lead`).
import { activeGroups, type LeadFilter, type LeadFilterGroup } from '@ostraka/core/lead'
import { ArrowLeftRight, ChevronDown, RotateCcw, Search, X } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

export type FilterOption = { value: string; label: string; icon?: ReactNode }
export type FilterOptions = Record<LeadFilterGroup, FilterOption[]>

const LABEL: Record<LeadFilterGroup, string> = { status: 'Status', who: 'Assignee', prio: 'Priority', type: 'Type' }
/** A checklist with more options than this gets a search field. */
const SEARCH_PAST = 6
const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

export function LeadFilterBar({
  filter,
  options,
  onChange,
}: {
  filter: LeadFilter
  options: FilterOptions
  onChange: (filter: LeadFilter) => void
}) {
  const active = activeGroups(filter)
  const set = (group: LeadFilterGroup, values: string[]) => {
    const next: LeadFilter = { ...filter, [group]: values.length ? values : undefined }
    if (!values.length) next.not = filter.not?.filter((other) => other !== group)
    if (activeGroups(next).length < 2) delete next.any
    onChange(next)
  }
  const invert = (group: LeadFilterGroup) =>
    onChange({
      ...filter,
      not: filter.not?.includes(group) ? filter.not.filter((other) => other !== group) : [...(filter.not ?? []), group],
    })

  return (
    <div role="group" aria-label="Filters" className="flex flex-wrap items-center gap-1.5">
      {(Object.keys(LABEL) as LeadFilterGroup[]).map((group) => (
        <FilterChip
          key={group}
          label={LABEL[group]}
          options={options[group]}
          chosen={filter[group] ?? []}
          inverted={Boolean(filter.not?.includes(group))}
          onSet={(values) => set(group, values)}
          onInvert={() => invert(group)}
        />
      ))}
      {active.length > 1 && (
        <div role="group" aria-label="Match" className="bg-muted flex rounded-md p-0.5 text-[11px]">
          {(['all', 'any'] as const).map((match) => {
            const on = (match === 'any') === Boolean(filter.any)
            return (
              <button
                key={match}
                type="button"
                aria-pressed={on}
                title={match === 'all' ? 'Items matching every chip' : 'Items matching any chip'}
                onClick={() => onChange({ ...filter, any: match === 'any' ? true : undefined })}
                className={cn(
                  'rounded px-1.5 leading-5',
                  focusRing,
                  on ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
                )}
              >
                {match === 'all' ? 'All (and)' : 'Any (or)'}
              </button>
            )
          })}
        </div>
      )}
      {active.length > 0 && (
        <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={() => onChange({})}>
          <RotateCcw /> Reset
        </Button>
      )}
    </div>
  )
}

function FilterChip({
  label,
  options,
  chosen,
  inverted,
  onSet,
  onInvert,
}: {
  label: string
  options: FilterOption[]
  chosen: string[]
  inverted: boolean
  onSet: (values: string[]) => void
  onInvert: () => void
}) {
  const [query, setQuery] = useState('')
  // A chosen value no issue has any more stays listed, so it can be unchosen.
  const all: FilterOption[] = [
    ...options,
    ...chosen.filter((value) => !options.some((option) => option.value === value)).map((value) => ({ value, label: value })),
  ]
  const searchable = all.length > SEARCH_PAST
  const shown = searchable ? all.filter((option) => option.label.toLowerCase().includes(query.trim().toLowerCase())) : all
  const names = chosen.map((value) => all.find((option) => option.value === value)?.label ?? value)
  const summary = names.length <= 2 ? names.join(', ') : `${names.length}`
  const toggle = (value: string) => onSet(chosen.includes(value) ? chosen.filter((other) => other !== value) : [...chosen, value])

  return (
    <span className="flex shrink-0 items-center">
      <Popover onOpenChange={(open) => open || setQuery('')}>
        <PopoverTrigger
          aria-label={chosen.length ? `${label} ${inverted ? 'is not' : 'is'} ${names.join(', ')}` : `${label} filter`}
          render={
            <button
              type="button"
              className={cn(
                'text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted flex h-6 max-w-64 min-w-0 items-center gap-1 rounded-full border px-2 text-xs',
                focusRing,
                chosen.length > 0 &&
                  'border-primary/50 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary rounded-r-none border-r-0 pr-1',
              )}
            />
          }
        >
          {label}
          {chosen.length > 0 && (
            <>
              <span className="opacity-70">{inverted ? 'is not' : 'is'}</span>
              <span className="min-w-0 truncate font-medium">{summary}</span>
            </>
          )}
          {!chosen.length && <ChevronDown aria-hidden className="size-3 opacity-60" />}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-60 gap-0 p-1">
          {searchable && (
            <label className="flex items-center gap-1.5 border-b px-2 pb-1">
              <Search aria-hidden className="text-muted-foreground size-3.5" />
              <input
                autoFocus
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label={`Find ${label}`}
                placeholder={`Find ${label}`}
                className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
              />
            </label>
          )}
          <div className="flex max-h-64 flex-col overflow-y-auto">
            {shown.map((option) => (
              <label
                key={option.value}
                className="hover:bg-muted flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-md px-2 text-sm"
              >
                <Checkbox checked={chosen.includes(option.value)} onCheckedChange={() => toggle(option.value)} aria-label={option.label} />
                {option.icon}
                <span className="min-w-0 truncate">{option.label}</span>
              </label>
            ))}
            {!shown.length && <p className="text-muted-foreground px-2 py-2 text-xs">{all.length ? 'No match.' : 'Nothing to pick.'}</p>}
          </div>
          <div className="mt-1 flex items-center gap-1 border-t pt-1">
            <Button
              variant={inverted ? 'secondary' : 'ghost'}
              size="xs"
              aria-pressed={inverted}
              title="Keep what is not chosen"
              disabled={!chosen.length}
              onClick={onInvert}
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
      {chosen.length > 0 && (
        <button
          type="button"
          aria-label={`Clear the ${label} filter`}
          onClick={() => onSet([])}
          className={cn(
            'border-primary/50 bg-primary/10 text-primary hover:bg-primary/20 flex h-6 items-center rounded-r-full border border-l-0 pr-1.5 pl-0.5',
            focusRing,
          )}
        >
          <X className="size-3" />
        </button>
      )}
    </span>
  )
}
