// PROTOTYPE (throwaway, #64 and the People redesign): which variant a page shows, from `?variant=` and kept per tab,
// so a router navigation that drops the param doesn't lose it.
import { useEffect, useState } from 'react'

export type PrototypeVariant = { key: string; name: string }

export function usePrototypeVariant(page: string, variants: readonly PrototypeVariant[]) {
  const keys = variants.map((variant) => variant.key)
  const [variant, setVariant] = useState(() => {
    const wanted = new URLSearchParams(location.search).get('variant') ?? sessionStorage.getItem(`prototype:${page}`)
    return wanted && keys.includes(wanted) ? wanted : keys[0]!
  })
  useEffect(() => {
    sessionStorage.setItem(`prototype:${page}`, variant)
    const url = new URL(location.href)
    if (url.searchParams.get('variant') === variant) return
    url.searchParams.set('variant', variant)
    history.replaceState(history.state, '', url)
  })
  return [variant, setVariant] as const
}
