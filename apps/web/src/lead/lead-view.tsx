// The Lead section (`/lead`): the team's Jira work, live from Jira through the server, faster than Jira's own UI. The
// Tree tab shows it as RMIs → Epics → work → sub-tasks, the Team tab who is working on what. The filter and the tab
// live in the URL (`parseLeadView`); the fold, the horizon and the folded members are kept per browser (`lead-store.ts`).
import {
  buildLeadTree,
  foldSubtree,
  leadingToMatches,
  leadMatcher,
  LEAD_FILTER_GROUPS,
  openSubtreeTo,
  openToLevel,
  parseLeadFilter,
  parseLeadView,
  UNASSIGNED,
  type LeadData,
  type LeadFilter,
  type LeadView as LeadViewState,
} from '@ostraka/core/lead'
import { useNavigate, useSearch } from '@tanstack/react-router'
import { RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAfter } from '@/lib/use-after'
import { cn } from '@/lib/utils'
import { usePeople } from '@/people/api'
import { EmptyState } from '@/shell/shell'
import { useLead, useLeadMergeRequests, useLeadVisibility, useRefreshLead } from './api'
import { Avatar, PriorityIcon, StatusDot, TypeIcon } from './bits'
import { LeadFilterBar, type FilterOptions } from './filter-bar'
import { PANEL_WIDTH, useLeadStore } from './lead-store'
import { byStatusOrder } from './status'
import { PanelSeparator, SidePanel } from './side-panel'
import { teamRowsWithMrs, treeRowsWithMrs } from './shown'
import { TeamTab, type Member } from './team-tab'
import { TreeTab } from './tree-tab'

export function LeadView() {
  const search = useSearch({ from: '/lead' })
  const navigate = useNavigate({ from: '/lead' })
  const set = (patch: Partial<Record<keyof LeadViewState, unknown>>) =>
    void navigate({ search: parseLeadView({ ...search, ...patch }), replace: true })
  const setFilter = (filter: LeadFilter) =>
    set({ ...Object.fromEntries([...LEAD_FILTER_GROUPS, 'not', 'any'].map((key) => [key, undefined])), ...filter })

  useLeadVisibility()
  const lead = useLead()
  const refresh = useRefreshLead()
  const people = usePeople()
  const showSkeleton = useAfter(300, lead.isPending || lead.data?.state === 'loading')
  const [store, updateStore] = useLeadStore()

  const status = lead.data
  const data = status?.data
  // The filter as text, so the matcher (and the tree) are rebuilt only when it changes, not on every navigation.
  const filterKey = JSON.stringify(parseLeadFilter(search))
  const match = useMemo(() => leadMatcher(JSON.parse(filterKey) as LeadFilter), [filterKey])
  const tree = useMemo(() => buildLeadTree(data?.issues ?? [], match), [data, match])
  const team = useMemo(
    () => new Set((people.data ?? []).flatMap((person) => (person.team && person.jiraAccountId ? [person.jiraAccountId] : []))),
    [people.data],
  )
  // The team's members by name, then Unassigned.
  const members = useMemo<Member[]>(
    () => [
      ...(people.data ?? [])
        .filter((person) => person.team && person.jiraAccountId)
        .toSorted((a, b) => a.name.localeCompare(b.name))
        .map((person) => ({ accountId: person.jiraAccountId, name: person.name })),
      { accountId: undefined, name: 'Unassigned' },
    ],
    [people.data],
  )
  const tab = search.tab ?? 'tree'
  const open = useMemo(() => new Set(store.open ?? openToLevel(tree, 1)), [store.open, tree])
  const setOpen = useCallback((next: Iterable<string>) => updateStore(() => ({ open: [...next] })), [updateStore])

  // A new filter opens every row leading to a match, so no match hides in a folded row.
  const revealed = useRef<string | undefined>(undefined)
  useEffect(() => {
    if (!data || !match || revealed.current === filterKey) return
    revealed.current = filterKey
    setOpen(new Set([...open, ...leadingToMatches(tree)]))
  }, [filterKey, data, match, open, setOpen, tree])

  const horizon = store.horizon ?? 'sprint'
  const folded = useMemo(() => new Set(store.folded), [store.folded])
  // GitLab is asked only about the rows shown whose Development field reports MRs.
  const mrs = useLeadMergeRequests(
    !data ? [] : tab === 'team' ? teamRowsWithMrs(data, members, horizon, folded, match) : treeRowsWithMrs(tree, open),
  )
  const openIssue = (key: string) => set({ open: key })
  // The panel's width while its separator is dragged, saved on release.
  const [dragWidth, setDragWidth] = useState<number>()
  const panelWidth = dragWidth ?? store.width ?? PANEL_WIDTH.initial
  // Esc closes the panel, unless a field or a popup has it first.
  useEffect(() => {
    if (!search.open) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (
        event.key !== 'Escape' ||
        event.defaultPrevented ||
        target.closest('input, textarea, [contenteditable], [role=dialog], [data-slot=popover-content]')
      )
        return
      void navigate({ search: (previous: LeadViewState) => ({ ...previous, open: undefined }), replace: true })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [search.open, navigate])

  const site = data?.site
  const issueUrl = (key: string) => (site ? `${site}/browse/${key}` : undefined)
  const options = useMemo(() => filterOptions(data, team), [data, team])
  const updated = status?.updatedAt ? new Date(status.updatedAt).toLocaleTimeString(undefined, { timeStyle: 'short' }) : undefined

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex min-w-0 items-center gap-2 border-b px-3 py-1.5">
        <h1 className="font-heading mr-2 text-base font-semibold">Lead</h1>
        <div role="tablist" aria-label="Lead views" className="bg-muted flex shrink-0 rounded-md p-0.5 text-xs">
          {(['tree', 'team'] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="tab"
              aria-selected={tab === option}
              onClick={() => set({ tab: option })}
              className={cn(
                'focus-visible:ring-ring/50 rounded px-2.5 leading-5 outline-none focus-visible:ring-3',
                tab === option ? 'bg-background text-foreground shadow-sm' : 'text-muted-foreground',
              )}
            >
              {option === 'tree' ? 'Tree' : 'Team'}
            </button>
          ))}
        </div>
        {data?.team.name && <span className="text-muted-foreground hidden min-w-0 truncate text-xs @md:inline">{data.team.name}</span>}
        <span className="flex-1" />
        {updated && <span className="text-muted-foreground hidden shrink-0 text-xs @md:inline">Updated {updated}</span>}
        <Tooltip>
          <TooltipTrigger
            render={<button type="button" />}
            aria-label="Refresh from Jira"
            disabled={refresh.isPending}
            onClick={() => refresh.mutate()}
            className="text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-ring/50 flex size-7 shrink-0 items-center justify-center rounded-md outline-none focus-visible:ring-3 disabled:pointer-events-none"
          >
            <RefreshCw className={cn('size-3.5', refresh.isPending && 'motion-safe:animate-spin')} />
          </TooltipTrigger>
          <TooltipContent>Refresh from Jira{updated && ` (updated ${updated})`}</TooltipContent>
        </Tooltip>
      </div>
      {data && (
        <div className="border-b px-3 py-1.5">
          <LeadFilterBar filter={search} options={options} onChange={setFilter} />
        </div>
      )}
      {(lead.error || refresh.error || status?.state === 'failing') && (
        <p role="alert" className="text-destructive border-b px-3 py-1 text-xs wrap-anywhere">
          {lead.error
            ? `Couldn’t load the Lead section: ${lead.error.message}`
            : refresh.error
              ? `Refresh failed: ${refresh.error.message}`
              : `Jira is failing: ${status?.reason}${data ? ' Showing the last tree fetched.' : ''}`}
        </p>
      )}
      {data?.capped !== undefined && (
        <p className="text-muted-foreground flex items-center gap-1.5 border-b px-3 py-1 text-xs">
          <TriangleAlert className="text-warning size-3.5 shrink-0" />
          Showing the first {data.capped.toLocaleString()} issues: narrow lead.jql or lead.rmi_jql in config.yml to see the rest.
        </p>
      )}
      <div className="relative flex min-h-0 flex-1">
        <div className={cn('@container min-w-0 flex-1 overflow-y-auto', status?.stale && 'opacity-70')}>
          {status?.state === 'off' ? (
            <EmptyState>
              {status.reason} The Lead section shows your team’s Jira work once config.yml has jira.cloud_id, jira.email, lead.team_id and
              lead.jql, and the Keychain has the ostraka-jira token.
            </EmptyState>
          ) : !data ? (
            (lead.isPending || status?.state === 'loading') &&
            showSkeleton && (
              <div aria-label="Loading the team’s work" className="flex flex-col gap-2 p-3">
                {[60, 45, 70, 50, 65].map((width, index) => (
                  <Skeleton key={index} className="h-4" style={{ width: `${width}%` }} />
                ))}
              </div>
            )
          ) : tab === 'team' ? (
            <TeamTab
              data={data}
              tree={tree}
              members={members}
              horizon={horizon}
              onHorizon={(next) => updateStore(() => ({ horizon: next }))}
              folded={folded}
              onFolded={(next) => updateStore(() => ({ folded: next }))}
              issueUrl={issueUrl}
              openKey={search.open}
              onOpenIssue={openIssue}
              mrs={mrs.data}
              mrError={mrs.error?.message}
              footer={
                members.length === 1 && (
                  <EmptyState>
                    Nobody is on the team yet: add your team from their row in the People view, or with ostraka people team &lt;id&gt;.
                  </EmptyState>
                )
              }
            />
          ) : !tree.roots.length ? (
            <EmptyState>No RMI, Epic or work item for this team in lead.jql’s scope.</EmptyState>
          ) : match && tree.roots.every((root) => tree.visible(root) === 'hide') ? (
            <EmptyState>Nothing matches the filter. Reset it, or invert a chip.</EmptyState>
          ) : (
            <TreeTab
              tree={tree}
              open={open}
              team={team}
              issueUrl={issueUrl}
              openKey={search.open}
              onOpenIssue={openIssue}
              mrs={mrs.data}
              mrError={mrs.error?.message}
              onToggle={(key) => setOpen(open.has(key) ? [...open].filter((other) => other !== key) : [...open, key])}
              onOpenSubtree={(key, level) => setOpen(openSubtreeTo(tree, open, key, level))}
              onFoldSubtree={(key) => setOpen(foldSubtree(tree, open, key))}
              onCollapseAll={() => setOpen([])}
              onExpandAllTo={(level) => setOpen(openToLevel(tree, level))}
            />
          )}
        </div>
        {search.open && data && (
          <>
            <PanelSeparator
              width={panelWidth}
              onPreview={setDragWidth}
              onResize={(width) => (setDragWidth(undefined), updateStore(() => ({ width })))}
            />
            <div
              style={{ '--panel-w': `${panelWidth}px` } as CSSProperties}
              className="bg-background absolute inset-0 z-20 @3xl:static @3xl:w-(--panel-w) @3xl:max-w-[calc(100%-22.5rem)] @3xl:min-w-[18rem] @3xl:shrink-0 @3xl:border-l"
            >
              <SidePanel
                key={search.open}
                issueKey={search.open}
                data={data}
                tree={tree}
                members={members}
                onOpen={openIssue}
                onClose={() => set({ open: undefined })}
              />
            </div>
          </>
        )}
      </div>
    </div>
  )
}

/** The filter chips' checklists, from what the tree holds: statuses in workflow order, the team first, Jira's priorities. */
function filterOptions(data: LeadData | undefined, team: ReadonlySet<string>): FilterOptions {
  const issues = data?.issues ?? []
  const statuses = new Map(issues.map((issue) => [issue.status, issue.category]))
  const assignees = new Map(issues.flatMap((issue) => (issue.assignee ? [[issue.assignee.accountId, issue.assignee.name] as const] : [])))
  const types = new Map(issues.map((issue) => [issue.type, issue]))
  return {
    status: [...statuses.keys()].toSorted(byStatusOrder).map((name) => ({
      value: name,
      label: name,
      icon: <StatusDot status={name} category={statuses.get(name)!} />,
    })),
    who: [
      ...[...assignees]
        .toSorted(([a, aName], [b, bName]) => Number(team.has(b)) - Number(team.has(a)) || aName.localeCompare(bName))
        .map(([accountId, name]) => ({ value: accountId, label: name, icon: <Avatar name={name} team={team.has(accountId)} /> })),
      { value: UNASSIGNED, label: 'Unassigned', icon: <Avatar name={undefined} /> },
    ],
    prio: (data?.priorities ?? []).map(({ name }) => ({ value: name, label: name, icon: <PriorityIcon priority={name} /> })),
    type: [...types.values()]
      .toSorted((a, b) => b.level - a.level || a.type.localeCompare(b.type))
      .map((issue) => ({ value: issue.type, label: issue.type, icon: <TypeIcon issue={issue} /> })),
  }
}
