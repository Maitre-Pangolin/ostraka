// PROTOTYPE (#65), throwaway, never merged. The Lead section on `/lead`: the chosen Tree and Team designs, with the
// prototype's bar at the bottom showing the last in-memory edit. Made-up data in memory; edits only change that copy.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { isPalette, PALETTES, setPalette, statusColour, WORK_STATUSES, type PaletteId } from './bits'
import { buildTree, LeadStore, useLeadStore } from './data'
import { FilterBar, GROUPS, matcher, parseFilter, type Filter } from './filter'
import { SidePanel } from './side-panel'
import { useExpansion } from './expansion'
import { TEAM_NAME, Team, useTeamView } from './team'
import { TREE_A_NAME, TreeA } from './tree-a'

export type LeadSearch = Filter & { tab?: 'team'; open?: string; palette?: PaletteId }

export function parseLeadSearch(search: Record<string, unknown>): LeadSearch {
  return {
    ...(search.tab === 'team' && { tab: 'team' as const }),
    ...(typeof search.open === 'string' && search.open && { open: search.open }),
    ...(isPalette(search.palette) && search.palette !== 'a' && { palette: search.palette }),
    ...parseFilter(search),
  }
}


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
  const palette: PaletteId = search.palette ?? 'a'
  setPalette(palette)
  const filter: Filter = parseFilter(search)
  const { issues, lastChange } = useLeadStore()
  const match = useMemo(() => matcher(filter), [JSON.stringify(filter)])
  const tree = useMemo(() => buildTree(issues, match), [issues, match])
  const setFilter = (next: Filter) => {
    const cleared = Object.fromEntries([...GROUPS, 'not', 'any'].map((k) => [k, undefined]))
    set({ ...cleared, ...next })
  }
  // Both tabs' fold state lives here, above the tabs, so switching tabs keeps it (and it's kept per browser).
  const ex = useExpansion(tree)
  const team = useTeamView()
  // A new filter opens whatever leads to a match, so matches never hide in folded rows.
  useEffect(() => {
    if (tree.match) ex.revealMatches()
  }, [tree.match])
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
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={cn('rounded-md px-3 py-0.5', tab === t ? 'bg-background shadow-xs' : 'text-muted-foreground')} onClick={() => set({ tab: t })}>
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
          {tab === 'tree' && <TreeA tree={tree} openKey={search.open} onOpen={open} ex={ex} />}
          {tab === 'team' && <Team tree={tree} openKey={search.open} onOpen={open} view={team} />}
        </div>
        {search.open && <Separator width={width} onWidth={setWidth} split={split} />}
        {search.open && (
          <div className="bg-background absolute inset-0 z-20 @3xl:static @3xl:w-(--panel-w) @3xl:shrink-0" style={{ '--panel-w': `${width}px` } as React.CSSProperties}>
            <SidePanel key={search.open} issueKey={search.open} onOpen={open} onClose={() => set({ open: undefined })} />
          </div>
        )}
      </div>
      <Switcher
        label={tab === 'tree' ? `Tree · ${TREE_A_NAME}` : `Team · ${TEAM_NAME}`}
        lastChange={lastChange}
        palette={palette}
        onPalette={(id) => set({ palette: id })}
      />
    </div>
  )
}

/** The prototype's own bar, not part of any design: names the view, shows the last in-memory edit, and switches the
 *  status palette, each palette shown as its six swatches so they compare side by side. */
function Switcher({ label, lastChange, palette, onPalette }: { label: string; lastChange?: string; palette: PaletteId; onPalette: (id: PaletteId) => void }) {
  if (!import.meta.env.DEV) return null
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-1">
      {lastChange && <p className="bg-foreground/80 text-background rounded-full px-3 py-0.5 font-mono text-[0.7rem]">{lastChange}</p>}
      <div className="bg-background pointer-events-auto flex items-center gap-1 rounded-full border p-1 text-xs shadow-lg">
        <span className="bg-foreground text-background rounded-full px-3 py-1 font-medium">PROTOTYPE · {label}</span>
        <span className="text-muted-foreground px-1">Status colours</span>
        {(Object.keys(PALETTES) as PaletteId[]).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={palette === id}
            title={WORK_STATUSES.join(' · ')}
            className={cn('flex items-center gap-1.5 rounded-full px-2 py-1', palette === id ? 'bg-muted ring-primary/50 ring-1' : 'hover:bg-muted/60')}
            onClick={() => onPalette(id)}
          >
            <span className="font-medium">{PALETTES[id].name}</span>
            <span className="flex gap-0.5">
              {WORK_STATUSES.map((status) => (
                <span key={status} className={cn('size-2.5 rounded-full', statusColour(status, 'new', id))} />
              ))}
            </span>
          </button>
        ))}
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
