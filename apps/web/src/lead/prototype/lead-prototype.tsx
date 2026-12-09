// PROTOTYPE (#65), throwaway, never merged. Two variants per tab of the Lead section, on `/lead`, switched with
// `?v=A|B` from the floating bar (← → keys). Made-up data in memory; edits only change that copy.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { buildTree, LeadStore, useLeadStore } from './data'
import { FilterBar, GROUPS, matcher, parseFilter, type Filter } from './filter'
import { SidePanel } from './side-panel'
import { TEAM_A_NAME, TeamA } from './team-a'
import { TEAM_B_NAME, TeamB } from './team-b'
import { TREE_A_NAME, TreeA } from './tree-a'
import { TREE_B_NAME, TreeB } from './tree-b'

export type LeadSearch = Filter & { tab?: 'team'; v?: 'B'; open?: string }

export function parseLeadSearch(search: Record<string, unknown>): LeadSearch {
  return {
    ...(search.tab === 'team' && { tab: 'team' as const }),
    ...(search.v === 'B' && { v: 'B' as const }),
    ...(typeof search.open === 'string' && search.open && { open: search.open }),
    ...parseFilter(search),
  }
}

const NAMES = { tree: { A: TREE_A_NAME, B: TREE_B_NAME }, team: { A: TEAM_A_NAME, B: TEAM_B_NAME } }

export function LeadPrototype() {
  return (
    <LeadStore>
      <LeadView />
    </LeadStore>
  )
}

function LeadView() {
  // Not typed from the route: the router imports this file, so the route's types would be circular.
  const search = useSearch({ strict: false }) as LeadSearch
  const navigate = useNavigate()
  const set = (patch: Partial<Record<keyof LeadSearch, unknown>>) =>
    void navigate({ to: '/lead', search: parseLeadSearch({ ...search, ...patch }), replace: true })
  const tab: 'tree' | 'team' = search.tab ?? 'tree'
  const variant: 'A' | 'B' = search.v ?? 'A'
  const filter: Filter = parseFilter(search)
  const { issues, lastChange } = useLeadStore()
  const match = useMemo(() => matcher(filter), [JSON.stringify(filter)])
  const tree = useMemo(() => buildTree(issues, match), [issues, match])
  const setFilter = (next: Filter) => {
    const cleared = Object.fromEntries([...GROUPS, 'not', 'any'].map((k) => [k, undefined]))
    set({ ...cleared, ...next })
  }
  const [refreshed, setRefreshed] = useState(() => new Date())
  const open = (key: string) => set({ open: key })
  const split = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(readWidth)
  useEffect(() => {
    try {
      localStorage.setItem(WIDTH_KEY, String(width))
    } catch {
      // No storage (private window): the width lasts for this visit only.
    }
  }, [width])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable], [role=separator]')) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') set({ v: variant === 'A' ? 'B' : 'A' })
      if (event.key === 'Escape' && search.open) set({ open: undefined })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center gap-2 border-b px-3 py-1.5">
        <h1 className="mr-2 text-sm font-semibold">Lead</h1>
        <div role="tablist" aria-label="Lead views" className="bg-muted flex rounded-lg p-0.5 text-sm">
          {(['tree', 'team'] as const).map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={cn('rounded-md px-3 py-0.5', tab === t ? 'bg-background shadow-xs' : 'text-muted-foreground')} onClick={() => set({ tab: t, v: undefined })}>
              {t === 'tree' ? 'Tree' : 'Team'}
            </button>
          ))}
        </div>
        <span className="flex-1" />
        <span className="text-muted-foreground hidden text-xs @md:inline">Updated {refreshed.toLocaleTimeString(undefined, { timeStyle: 'short' })}</span>
        <Button variant="ghost" size="icon-xs" aria-label="Refresh" title="Refresh" onClick={() => setRefreshed(new Date())}>
          <RefreshCw />
        </Button>
      </div>
      <div className="border-b px-3 py-1.5">
        <FilterBar filter={filter} onChange={setFilter} />
      </div>
      <div ref={split} className="relative flex min-h-0 flex-1">
        <div className="@container min-w-0 flex-1 overflow-y-auto">
          {tab === 'tree' && variant === 'A' && <TreeA tree={tree} openKey={search.open} onOpen={open} />}
          {tab === 'tree' && variant === 'B' && <TreeB tree={tree} openKey={search.open} onOpen={open} />}
          {tab === 'team' && variant === 'A' && <TeamA tree={tree} openKey={search.open} onOpen={open} />}
          {tab === 'team' && variant === 'B' && <TeamB tree={tree} openKey={search.open} onOpen={open} />}
        </div>
        {search.open && <Separator width={width} onWidth={setWidth} split={split} />}
        {search.open && (
          <div className="bg-background absolute inset-0 z-20 @3xl:static @3xl:w-(--panel-w) @3xl:shrink-0" style={{ '--panel-w': `${width}px` } as React.CSSProperties}>
            <SidePanel key={search.open} issueKey={search.open} onOpen={open} onClose={() => set({ open: undefined })} />
          </div>
        )}
      </div>
      <Switcher label={`${tab === 'tree' ? 'Tree' : 'Team'} ${variant} · ${NAMES[tab][variant]}`} onStep={() => set({ v: variant === 'A' ? 'B' : 'A' })} lastChange={lastChange} />
    </div>
  )
}

/** The prototype's own bar, not part of any design: flips variants, and shows the last in-memory edit. */
function Switcher({ label, onStep, lastChange }: { label: string; onStep: () => void; lastChange?: string }) {
  if (!import.meta.env.DEV) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-1">
      {lastChange && <p className="bg-foreground/80 text-background rounded-full px-3 py-0.5 font-mono text-[0.7rem]">{lastChange}</p>}
      <div className="bg-foreground text-background pointer-events-auto flex items-center gap-1 rounded-full px-1.5 py-1 text-xs shadow-lg">
        <button type="button" aria-label="Previous variant" className="hover:bg-background/20 rounded-full p-1" onClick={onStep}>
          <ChevronLeft className="size-3.5" />
        </button>
        <span className="px-2 font-medium">PROTOTYPE · {label}</span>
        <button type="button" aria-label="Next variant" className="hover:bg-background/20 rounded-full p-1" onClick={onStep}>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  )
}

const WIDTH_KEY = 'ostraka.prototype.lead-panel-width'
const DEFAULT_WIDTH = 416
const MIN_PANEL = 288
const MIN_LIST = 360

function readWidth() {
  try {
    const stored = Number(localStorage.getItem(WIDTH_KEY))
    return stored > 0 ? stored : DEFAULT_WIDTH
  } catch {
    return DEFAULT_WIDTH
  }
}

/** Drag (or ← →, 16px) to share the width between list and panel; double-click resets. Only from `@3xl`. */
function Separator({ width, onWidth, split }: { width: number; onWidth: (w: number) => void; split: React.RefObject<HTMLDivElement | null> }) {
  const clamp = (w: number) => {
    const total = split.current?.getBoundingClientRect().width ?? 1200
    return Math.round(Math.min(Math.max(w, MIN_PANEL), total - MIN_LIST))
  }
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the details panel"
      aria-valuenow={width}
      tabIndex={0}
      className="group/sep hidden w-1.5 shrink-0 cursor-col-resize touch-none justify-center border-l outline-none @3xl:flex focus-visible:bg-ring/30 hover:bg-primary/15"
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId)
        const right = split.current?.getBoundingClientRect().right ?? 0
        const move = (e: PointerEvent) => onWidth(clamp(right - e.clientX))
        const up = () => (window.removeEventListener('pointermove', move), window.removeEventListener('pointerup', up))
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', up)
      }}
      onKeyDown={(event) => {
        if (event.key === 'ArrowLeft') onWidth(clamp(width + 16))
        if (event.key === 'ArrowRight') onWidth(clamp(width - 16))
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation()
      }}
      onDoubleClick={() => onWidth(DEFAULT_WIDTH)}
    >
      <span className="bg-border group-hover/sep:bg-primary/50 my-auto h-8 w-0.5 rounded-full" />
    </div>
  )
}
