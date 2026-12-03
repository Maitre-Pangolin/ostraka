// PROTOTYPE (throwaway, #64 and the People redesign): the floating bar that flips between a page's variants (← →)
// and shows the content area's width against the wide breakpoint. Development builds only.
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { PrototypeVariant } from './prototype-variant'

/** `@5xl`: 64rem of content area. */
const WIDE = 1024

export function PrototypeSwitcher({
  variants,
  current,
  onChange,
}: {
  variants: readonly PrototypeVariant[]
  current: string
  onChange: (key: string) => void
}) {
  const width = useContentWidth()
  const index = variants.findIndex((variant) => variant.key === current)
  const step = (by: number) => onChange(variants[(index + by + variants.length) % variants.length]!.key)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return
      if (event.key === 'ArrowLeft') step(-1)
      if (event.key === 'ArrowRight') step(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (!import.meta.env.DEV) return null
  const variant = variants[index]
  return (
    <div className="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-zinc-900 px-1.5 py-1 text-xs text-white shadow-lg ring-1 ring-white/20">
      <button type="button" aria-label="Previous variant" onClick={() => step(-1)} className="rounded-full p-1 hover:bg-white/15">
        <ChevronLeft className="size-4" />
      </button>
      <span className="px-1 font-medium whitespace-nowrap">
        {variant?.key} · {variant?.name}
      </span>
      <button type="button" aria-label="Next variant" onClick={() => step(1)} className="rounded-full p-1 hover:bg-white/15">
        <ChevronRight className="size-4" />
      </button>
      <span className="border-l border-white/25 pr-1.5 pl-2 whitespace-nowrap text-white/70">
        content {width}px · {width >= WIDE ? 'wide' : `wide from ${WIDE}px`}
      </span>
    </div>
  )
}

function useContentWidth() {
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const area = document.querySelector('main')?.parentElement
    if (!area) return
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry!.contentRect.width)))
    observer.observe(area)
    return () => observer.disconnect()
  }, [])
  return width
}
