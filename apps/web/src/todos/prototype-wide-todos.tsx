// PROTOTYPE (throwaway, #64): four layouts of the Todos view in a wide window, switchable with `?variant=` and the
// floating bar. Every variant falls back to today's single column below `@5xl` (64rem of content area), so a
// half-screen window looks as it does now. The pinned Note is kept per browser here; where it lives is still open.
import { Pin } from 'lucide-react'
import { useRef, useState } from 'react'
import { useNotes } from '@/notes/api'
import { NoteDetail } from '@/notes/notes-view'
import { PrototypeSwitcher } from '@/lib/prototype-switcher'
import { usePrototypeVariant } from '@/lib/prototype-variant'
import { cn } from '@/lib/utils'
import { WorkColumn } from '@/work/work-overview'
import { TodosView } from './todos-view'

const VARIANTS = [
  { key: 'A', name: 'Today (single column)' },
  { key: 'B', name: 'Work over pinned Note, right' },
  { key: 'C', name: 'Work | Note tabs, right' },
  { key: 'D', name: 'Three columns' },
] as const

export function PrototypeTodos() {
  const [variant, setVariant] = usePrototypeVariant('todos', VARIANTS)
  return (
    <>
      {variant === 'A' && <TodosView />}
      {variant === 'B' && <StackedRight />}
      {variant === 'C' && <TabbedRight />}
      {variant === 'D' && <ThreeColumns />}
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </>
  )
}

/** The list keeps its own scroll; side columns show from `@5xl` only. */
function List() {
  return (
    <div className="min-w-0 flex-1 overflow-y-auto">
      <TodosView />
    </div>
  )
}

function StackedRight() {
  return (
    <div className="flex h-full min-h-0">
      <List />
      <aside aria-label="Beside the Todos" className="hidden w-[26rem] shrink-0 flex-col border-l @5xl:flex">
        <div className="max-h-[50%] min-h-0 shrink-0 overflow-y-auto border-b">
          <WorkColumn />
        </div>
        <PinnedNote />
      </aside>
    </div>
  )
}

function TabbedRight() {
  const [tab, setTab] = useState<'work' | 'note'>('work')
  return (
    <div className="flex h-full min-h-0">
      <List />
      <aside aria-label="Beside the Todos" className="hidden w-[26rem] shrink-0 flex-col border-l @5xl:flex">
        <div role="tablist" className="flex h-9 shrink-0 items-center gap-1 border-b px-2 text-xs">
          {(['work', 'note'] as const).map((key) => (
            <button
              key={key}
              role="tab"
              type="button"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                'rounded-md px-2 py-1',
                tab === key ? 'bg-muted text-foreground font-medium' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {key === 'work' ? 'MRs & sprint' : 'Pinned Note'}
            </button>
          ))}
        </div>
        {tab === 'work' ? (
          <div className="min-h-0 flex-1 overflow-y-auto">
            <WorkColumn />
          </div>
        ) : (
          <PinnedNote />
        )}
      </aside>
    </div>
  )
}

/** List | work | Note from `@6xl`; between `@5xl` and `@6xl`, list | Note only. */
function ThreeColumns() {
  return (
    <div className="flex h-full min-h-0">
      <List />
      <aside aria-label="Work" className="hidden w-80 shrink-0 overflow-y-auto border-l @6xl:block">
        <WorkColumn />
      </aside>
      <aside aria-label="Pinned Note" className="hidden w-[26rem] shrink-0 flex-col border-l @5xl:flex">
        <PinnedNote />
      </aside>
    </div>
  )
}

const PINNED = 'prototype:pinned-note'

/** One Note, editable in place, picked from the Pin menu in its header. */
function PinnedNote() {
  const { data: notes } = useNotes('edited')
  const [pinned, setPinned] = useState(() => localStorage.getItem(PINNED) ?? undefined)
  const flush = useRef<(() => void) | undefined>(undefined)
  const id = pinned && notes?.some((note) => note.id === pinned) ? pinned : notes?.[0]?.id
  return (
    <section aria-label="Pinned Note" className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-9 shrink-0 items-center gap-1.5 border-b px-3 text-xs">
        <Pin className="text-muted-foreground size-3.5" />
        <select
          aria-label="Pinned Note"
          value={id ?? ''}
          onChange={(event) => {
            flush.current?.()
            localStorage.setItem(PINNED, event.target.value)
            setPinned(event.target.value)
          }}
          className="min-w-0 flex-1 truncate bg-transparent font-medium outline-none"
        >
          {notes?.map((note) => (
            <option key={note.id} value={note.id}>
              {'title' in note ? note.title : note.id}
            </option>
          ))}
        </select>
      </div>
      {id ? (
        <NoteDetail key={id} id={id} flushRef={flush} onDelete={() => {}} />
      ) : (
        <p className="text-muted-foreground p-3 text-xs">No Note to pin yet.</p>
      )}
    </section>
  )
}
