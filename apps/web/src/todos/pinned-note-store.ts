// The Note pinned beside the Todos list in a wide window, and the width its column was dragged to: a per-browser
// choice, kept in browser storage like the theme. Storage may be missing (a private window), full or hold anything,
// so reading falls back to nothing pinned at the default width and writing never throws.
import { useState } from 'react'

export type PinnedNote = {
  /** The pinned Note's id; none while nothing is pinned. */
  id?: string
  /** The column's width in pixels, as last dragged; none for the default width. */
  width?: number
}

const KEY = 'ostraka.pinned-note'

/** The column's width before it is dragged (26rem), and how narrow it and the list can get (18rem and 28rem). */
export const PINNED_WIDTH = { initial: 416, min: 288, minList: 448 } as const

export function loadPinnedNote(): PinnedNote {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    return {
      ...(typeof stored.id === 'string' && stored.id && { id: stored.id }),
      ...(typeof stored.width === 'number' && Number.isFinite(stored.width) && { width: Math.round(stored.width) }),
    }
  } catch {
    return {}
  }
}

export function savePinnedNote(pinned: PinnedNote) {
  try {
    localStorage.setItem(KEY, JSON.stringify(pinned))
  } catch {
    // Storage unavailable or full: the choice lasts while the window is open.
  }
}

/** A width for the column within a row `rowWidth` wide: no narrower than its minimum, leaving the list its own. */
export function clampPinnedWidth(width: number, rowWidth: number) {
  return Math.round(Math.max(PINNED_WIDTH.min, Math.min(width, rowWidth - PINNED_WIDTH.minList)))
}

/** The pinned Note and its column width, saved as they change. */
export function usePinnedNote() {
  const [pinned, setPinned] = useState(loadPinnedNote)
  const update = (next: PinnedNote) => {
    setPinned(next)
    savePinnedNote(next)
  }
  return {
    ...pinned,
    pin: (id: string) => update({ ...pinned, id }),
    unpin: () => update({ width: pinned.width }),
    /** Shows a width while it is dragged, without saving it. */
    preview: (width: number) => setPinned({ ...pinned, width }),
    /** Saves a width; none puts the default back. */
    resize: (width: number | undefined) => update({ id: pinned.id, ...(width !== undefined && { width }) }),
  }
}
