// The theme lives in browser storage, which may still hold a density from when there were two.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadAppearance, saveAppearance } from '../src/shell/appearance-store'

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

describe('appearance in browser storage', () => {
  it('defaults to light', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    expect(loadAppearance()).toEqual({ theme: 'light' })
  })

  it('keeps a saved dark theme and ignores a density saved by older builds', () => {
    vi.stubGlobal('localStorage', memoryStorage({ 'ostraka.appearance': '{"theme":"dark","density":"comfy"}' }))
    expect(loadAppearance()).toEqual({ theme: 'dark' })
  })

  it('drops the old density on the next save', () => {
    const storage = memoryStorage({ 'ostraka.appearance': '{"theme":"light","density":"comfy"}' })
    vi.stubGlobal('localStorage', storage)
    saveAppearance(loadAppearance())
    expect(storage.getItem('ostraka.appearance')).toBe('{"theme":"light"}')
  })

  it('falls back to light when storage holds something unreadable', () => {
    vi.stubGlobal('localStorage', memoryStorage({ 'ostraka.appearance': 'not json' }))
    expect(loadAppearance()).toEqual({ theme: 'light' })
  })
})
