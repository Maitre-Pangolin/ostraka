// PROTOTYPE (#65), throwaway: view state kept per browser, so a tab switch or a reload finds it as it was left.
import { useEffect, useState } from 'react'

export function useStored<T>(key: string, initial: () => T, codec: { write: (v: T) => unknown; read: (raw: unknown) => T }) {
  const [value, setValue] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      return raw === null ? initial() : codec.read(JSON.parse(raw))
    } catch {
      return initial()
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(codec.write(value)))
    } catch {
      // No storage (private window): the state lasts for this visit only.
    }
  }, [key, value])
  return [value, setValue] as const
}

const strings = (raw: unknown) => (Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [])
export const SET_CODEC = { write: (set: Set<string>) => [...set], read: (raw: unknown) => new Set(strings(raw)) }
