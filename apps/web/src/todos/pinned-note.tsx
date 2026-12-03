// A Note pinned beside the Todos list (#64), only while the content area is at least `@5xl` wide: below it the Todos
// view is the single column it always was. The Note is edited in place as in the Notes view; the separator between
// the list and the Note is dragged (or moved with ← →) to share the width, and a double-click puts it back.
import { foldText } from '@ostraka/core/mentions'
import { isBrokenNote, type NoteListing } from '@ostraka/core/note-schema'
import { Link } from '@tanstack/react-router'
import { ChevronDown, Pin, PinOff, Search, SquareArrowOutUpRight } from 'lucide-react'
import { useRef, useState, type KeyboardEvent, type PointerEvent, type ReactElement } from 'react'
import { buttonVariants } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverDescription, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useNotes } from '@/notes/api'
import { useDeleteNoteWithUndo } from '@/notes/delete-with-undo'
import { NoteDetail } from '@/notes/notes-view'
import { clampPinnedWidth, PINNED_WIDTH, type usePinnedNote } from './pinned-note-store'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const noteTitle = (note: NoteListing) => (isBrokenNote(note) ? note.id : note.title)

type Pinned = ReturnType<typeof usePinnedNote>

/** The separator and the pinned Note's column, at the end of the Todos view's row. Nothing below `@5xl`. */
export function PinnedNoteColumn({ pinned, note }: { pinned: Pinned; note: NoteListing }) {
  const flush = useRef<(() => void) | undefined>(undefined)
  const remove = useDeleteNoteWithUndo()
  return (
    <>
      <ColumnSeparator pinned={pinned} />
      <aside
        aria-label="Pinned Note"
        style={{ width: pinned.width ?? PINNED_WIDTH.initial }}
        className="hidden max-w-[calc(100%-28rem)] min-w-[18rem] shrink-0 flex-col border-l @5xl:flex"
      >
        <div className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
          <Pin aria-hidden className="text-muted-foreground size-3.5 shrink-0" />
          <NotePicker
            current={note.id}
            onPick={(id) => {
              flush.current?.()
              pinned.pin(id)
            }}
            trigger={
              <PopoverTrigger
                aria-label={`Pinned Note: ${noteTitle(note)}. Pin another`}
                className={cn('hover:bg-muted flex min-w-0 items-center gap-1 rounded-md px-1.5 py-1 text-sm font-medium', focusRing)}
              >
                <span className="truncate">{noteTitle(note)}</span>
                <ChevronDown className="text-muted-foreground size-3.5 shrink-0" />
              </PopoverTrigger>
            }
          />
          <span className="flex-1" />
          <HeaderAction label="Open in Notes">
            <Link to="/notes" search={{ note: note.id }} aria-label="Open in Notes" />
          </HeaderAction>
          <HeaderAction label="Unpin">
            <button
              type="button"
              aria-label="Unpin the Note"
              onClick={() => {
                flush.current?.()
                pinned.unpin()
              }}
            />
          </HeaderAction>
        </div>
        {remove.error && <p className="text-destructive border-b px-3 py-1.5 text-xs">{remove.error}</p>}
        <NoteDetail
          key={note.id}
          id={note.id}
          pinned
          flushRef={flush}
          onDelete={(deleted) => {
            flush.current?.()
            remove.deleteNote(deleted)
          }}
        />
      </aside>
    </>
  )
}

/** An icon button in the column's header, its label as a Tooltip. The icon follows from the label. */
function HeaderAction({ label, children }: { label: 'Open in Notes' | 'Unpin'; children: ReactElement }) {
  const Icon = label === 'Unpin' ? PinOff : SquareArrowOutUpRight
  return (
    <Tooltip>
      <TooltipTrigger render={children} className={cn(buttonVariants({ size: 'icon-sm', variant: 'ghost' }), 'text-muted-foreground')}>
        <Icon />
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

const STEP = 16

/** The Todos view's row, the separator's parent: the width the list and the Note share. */
const rowOf = (handle: Element) => handle.parentElement!.getBoundingClientRect()

/**
 * The line between the list and the Note, a wider handle over it. Dragging it shows the new width straight away and
 * saves it on release; ← and → move it by 16px; a double-click puts the default width back.
 */
function ColumnSeparator({ pinned }: { pinned: Pinned }) {
  const drag = useRef<{ right: number; rowWidth: number } | null>(null)
  const width = pinned.width ?? PINNED_WIDTH.initial

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    const row = rowOf(event.currentTarget)
    drag.current = { right: row.right, rowWidth: row.width }
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    pinned.preview(clampPinnedWidth(drag.current.right - event.clientX, drag.current.rowWidth))
  }
  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return
    drag.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
    pinned.resize(width)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const by = event.key === 'ArrowLeft' ? STEP : event.key === 'ArrowRight' ? -STEP : 0
    if (!by) return
    event.preventDefault()
    pinned.resize(clampPinnedWidth(width + by, rowOf(event.currentTarget).width))
  }

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the pinned Note"
      aria-valuenow={width}
      aria-valuemin={PINNED_WIDTH.min}
      tabIndex={0}
      title="Drag to resize, double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onKeyDown={onKeyDown}
      onDoubleClick={() => pinned.resize(undefined)}
      className={cn(
        'relative z-10 -mr-1.5 hidden w-1.5 shrink-0 cursor-col-resize touch-none @5xl:block',
        'hover:bg-ring/40 focus-visible:bg-ring/50 active:bg-ring/50 outline-none transition-colors',
      )}
    />
  )
}

const SEARCH_PAST = 6

/** The Notes to pin, last edited first, in a Popover from `trigger`; a search field (by title) past six. */
export function NotePicker({
  current,
  onPick,
  trigger,
}: {
  current?: string
  onPick: (id: string) => void
  /** A `PopoverTrigger`. */
  trigger: ReactElement
}) {
  const { data: notes, error } = useNotes('edited')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchable = (notes?.length ?? 0) > SEARCH_PAST
  const wanted = foldText(query.trim())
  const shown = (notes ?? []).filter((note) => !searchable || foldText(noteTitle(note)).includes(wanted))
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      {trigger}
      <PopoverContent align="start" className="w-72 gap-1 p-1">
        <PopoverDescription className="px-2 pt-1 text-xs">Pin a Note beside the Todos</PopoverDescription>
        {searchable && (
          <label className="flex items-center gap-1.5 border-b px-2 pb-1">
            <Search aria-hidden className="text-muted-foreground size-3.5" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Find a Note"
              placeholder="Find a Note"
              className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        )}
        <div className="flex max-h-72 flex-col overflow-y-auto">
          {error ? (
            <p className="text-destructive px-2 py-1 text-xs">{error.message}</p>
          ) : shown.length === 0 ? (
            <p className="text-muted-foreground px-2 py-1 text-xs">
              {notes?.length ? 'No Note matches.' : notes ? 'No Notes yet: start one in Notes.' : 'Loading…'}
            </p>
          ) : (
            shown.map((note) => (
              <button
                key={note.id}
                type="button"
                aria-current={note.id === current || undefined}
                onClick={() => {
                  setOpen(false)
                  onPick(note.id)
                }}
                className={cn(
                  'hover:bg-muted aria-[current]:text-primary flex min-w-0 items-center gap-1.5 rounded-sm px-2 py-1 text-left text-sm',
                  isBrokenNote(note) && 'text-destructive',
                  focusRing,
                )}
              >
                <span className="truncate">{noteTitle(note)}</span>
                {note.id === current && <Pin aria-hidden className="ml-auto size-3 shrink-0" />}
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
