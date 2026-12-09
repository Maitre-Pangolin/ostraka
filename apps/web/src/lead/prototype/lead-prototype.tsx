// PROTOTYPE (#65), throwaway, never merged. Two variants per tab of the Lead section, on `/lead`, switched with
// `?v=A|B` from the floating bar (← → keys). Made-up data in memory; edits only change that copy.
import { useNavigate, useSearch } from '@tanstack/react-router'
import { ChevronLeft, ChevronRight, Eye, EyeOff, RefreshCw } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { buildTree, LeadStore, useLeadStore } from './data'
import { SidePanel } from './side-panel'
import { TEAM_A_NAME, TeamA } from './team-a'
import { TEAM_B_NAME, TeamB } from './team-b'
import { TREE_A_NAME, TreeA } from './tree-a'
import { TREE_B_NAME, TreeB } from './tree-b'

export type LeadSearch = { tab?: 'team'; v?: 'B'; closed?: true; open?: string }

export function parseLeadSearch(search: Record<string, unknown>): LeadSearch {
  return {
    ...(search.tab === 'team' && { tab: 'team' as const }),
    ...(search.v === 'B' && { v: 'B' as const }),
    ...((search.closed === true || search.closed === 'true') && { closed: true as const }),
    ...(typeof search.open === 'string' && search.open && { open: search.open }),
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
  const showClosed = search.closed ?? false
  const { issues, lastChange } = useLeadStore()
  const tree = useMemo(() => buildTree(issues, showClosed), [issues, showClosed])
  const [refreshed, setRefreshed] = useState(() => new Date())
  const open = (key: string) => set({ open: key })

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (target.closest('input, textarea, [contenteditable]')) return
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
        <Button variant={showClosed ? 'secondary' : 'ghost'} size="xs" aria-pressed={showClosed} onClick={() => set({ closed: showClosed ? undefined : true })}>
          {showClosed ? <Eye /> : <EyeOff />}
          {showClosed ? 'Showing closed' : 'Closed hidden'}
        </Button>
        <span className="flex-1" />
        <span className="text-muted-foreground hidden text-xs @md:inline">Updated {refreshed.toLocaleTimeString(undefined, { timeStyle: 'short' })}</span>
        <Button variant="ghost" size="icon-xs" aria-label="Refresh" title="Refresh" onClick={() => setRefreshed(new Date())}>
          <RefreshCw />
        </Button>
      </div>
      <div className="relative flex min-h-0 flex-1">
        <div className="@container min-w-0 flex-1 overflow-y-auto">
          {tab === 'tree' && variant === 'A' && <TreeA tree={tree} openKey={search.open} onOpen={open} />}
          {tab === 'tree' && variant === 'B' && <TreeB tree={tree} openKey={search.open} onOpen={open} />}
          {tab === 'team' && variant === 'A' && <TeamA tree={tree} showClosed={showClosed} openKey={search.open} onOpen={open} />}
          {tab === 'team' && variant === 'B' && <TeamB tree={tree} showClosed={showClosed} openKey={search.open} onOpen={open} />}
        </div>
        {search.open && (
          <div className="bg-background absolute inset-0 z-20 border-l @3xl:static @3xl:w-[26rem] @3xl:shrink-0">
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
