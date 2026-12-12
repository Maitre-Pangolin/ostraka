// The Lead section's per-browser view state, kept in browser storage like the theme: the Tree's fold, the Team tab's
// horizon and folded members, the side panel's width. Switching tabs or reloading finds the view as it was left.
// Storage may be missing (a private window), full or hold anything: reading falls back to the defaults, writing
// never throws.
import type { Horizon } from '@ostraka/core/lead'
import { useCallback, useState } from 'react'

export type LeadStore = {
  /** The Tree's open rows; absent until the viewer folds or unfolds one, so the default fold applies. */
  open?: string[]
  horizon?: Horizon
  /** The Team tab's folded members, by Jira account id (`none` for Unassigned). */
  folded?: string[]
  /** The side panel's width in pixels, as last dragged. */
  width?: number
}

const KEY = 'ostraka.lead'

/** The side panel's width before it is dragged (26rem), and how narrow it and the list can get (18rem and 22.5rem). */
export const PANEL_WIDTH = { initial: 416, min: 288, minList: 360 } as const

const strings = (value: unknown) => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : undefined)

export function loadLeadStore(): LeadStore {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    const open = strings(stored.open)
    const folded = strings(stored.folded)
    return {
      ...(open && { open }),
      ...(stored.horizon === 'upcoming' && { horizon: 'upcoming' as const }),
      ...(folded && { folded }),
      ...(typeof stored.width === 'number' && Number.isFinite(stored.width) && { width: Math.round(stored.width) }),
    }
  } catch {
    return {}
  }
}

function saveLeadStore(store: LeadStore) {
  try {
    localStorage.setItem(KEY, JSON.stringify(store))
  } catch {
    // Storage unavailable or full: the view lasts while the window is open.
  }
}

/** A width for the panel within a row `rowWidth` wide: no narrower than its minimum, leaving the list its own. */
export const clampPanelWidth = (width: number, rowWidth: number) =>
  Math.round(Math.max(PANEL_WIDTH.min, Math.min(width, rowWidth - PANEL_WIDTH.minList)))

/** The stored view state and a setter that merges a change into it and saves it. */
export function useLeadStore() {
  const [store, setStore] = useState(loadLeadStore)
  const update = useCallback(
    (change: (current: LeadStore) => Partial<LeadStore>) =>
      setStore((current) => {
        const next = { ...current, ...change(current) }
        saveLeadStore(next)
        return next
      }),
    [],
  )
  return [store, update] as const
}
