// The Note pinned beside the Todos and its column's width live in browser storage, which may hold anything or fail.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clampPinnedWidth, loadPinnedNote, PINNED_WIDTH, savePinnedNote } from '../src/todos/pinned-note-store'

/** A Storage kept in a Map, as a browser's. */
function memoryStorage(entries: Record<string, string> = {}): Storage {
  const values = new Map(Object.entries(entries))
  return {
    get length() {
      return values.size
    },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => void values.delete(key),
    setItem: (key, value) => void values.set(key, value),
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the pinned Note in browser storage', () => {
  it('pins nothing at the default width at first', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    expect(loadPinnedNote()).toEqual({})
  })

  it('reads back what was saved', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    savePinnedNote({ id: 'weekly-plan', width: 520 })
    expect(loadPinnedNote()).toEqual({ id: 'weekly-plan', width: 520 })
  })

  it('ignores what it does not understand', () => {
    vi.stubGlobal('localStorage', memoryStorage({ 'ostraka.pinned-note': '{"id":3,"width":"wide"}' }))
    expect(loadPinnedNote()).toEqual({})
    vi.stubGlobal('localStorage', memoryStorage({ 'ostraka.pinned-note': 'not json' }))
    expect(loadPinnedNote()).toEqual({})
  })

  it('works without storage', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('denied')
      },
    })
    expect(loadPinnedNote()).toEqual({})
    expect(() => savePinnedNote({ id: 'weekly-plan' })).not.toThrow()
  })
})

describe('the pinned Note column width', () => {
  it('keeps a width that leaves the list its room', () => {
    expect(clampPinnedWidth(500, 1400)).toBe(500)
  })

  it('never gets narrower than its minimum', () => {
    expect(clampPinnedWidth(100, 1400)).toBe(PINNED_WIDTH.min)
  })

  it('leaves the list its minimum width', () => {
    expect(clampPinnedWidth(1300, 1400)).toBe(1400 - PINNED_WIDTH.minList)
  })
})
