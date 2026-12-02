// The Note format: `notes/<id>.md`, a YAML header then a Markdown body. Imports only zod, so the web app can share
// these types.
import { z } from 'zod'
import { TagListSchema } from './tag-name.ts'
import { parseSearchText } from './todo-filter.ts'

/**
 * A Note's header. Tags are `tags: [...]`, never inline in the body. `title` is optional: without it the Note is
 * titled by its first `# ` heading. `created` is written when the Note starts (a date-time, or a date by hand); a Note
 * without it was started before it existed. Other keys are kept as they are.
 */
export const NoteHeaderSchema = z.looseObject({
  title: z.string().optional(),
  created: z.union([z.iso.datetime({ offset: true }), z.iso.date()]).optional(),
  tags: TagListSchema.default([]),
})
export type NoteHeader = z.infer<typeof NoteHeaderSchema>

/** What starting a Note takes: an optional title (its first heading) and Tags. */
export const NewNoteSchema = z.strictObject({
  title: z.string().trim().optional(),
  tags: TagListSchema.optional(),
})
export type NewNote = z.infer<typeof NewNoteSchema>

/** A change to a Note: a new Markdown body (without the header), new Tags, or both. */
export const NoteChangeSchema = z.strictObject({
  body: z.string().optional(),
  tags: TagListSchema.optional(),
})
export type NoteChange = z.infer<typeof NoteChangeSchema>

/**
 * A Note as read: `version` is a hash of the whole file, `modifiedAt` its last change on disk, `createdAt` when it
 * was started (its header's `created`; without one, the first Snapshot that holds it, else its last change).
 */
export type Note = {
  id: string
  version: string
  modifiedAt: string
  createdAt: string
  title: string
  tags: string[]
  /** The Markdown body, without the header. */
  body: string
}

/** A Note in the list: everything but its body. */
export type NoteSummary = Omit<Note, 'body'>

/** A Note file whose header can't be read: listed with the reason, never hidden. */
export type BrokenNote = { id: string; version: string; modifiedAt: string; error: string }

export type NoteListing = NoteSummary | BrokenNote

/** The orders the list takes: last edited first (the default), or last started first. */
export const NOTE_SORTS = ['edited', 'created'] as const
export type NoteSort = (typeof NOTE_SORTS)[number]

/** A `?sort=` value read as a Note order: anything else is the default, `edited`. */
export const parseNoteSort = (value: unknown): NoteSort => (value === 'created' ? 'created' : 'edited')

/** A deleted Note: its whole file as it was, for Undo (`RestoreNoteSchema`), and its title to say which. */
export type DeletedNote = { id: string; title: string; text: string }

/** Undo of a delete: the Note's file text, written back as it was under its id. */
export const RestoreNoteSchema = z.strictObject({ id: z.string().min(1), text: z.string() })
export type RestoreNote = z.infer<typeof RestoreNoteSchema>

/**
 * The Notes view's state in the URL: the open Note, the list's order (left out when it is the default) and the search
 * box's text (which narrows the list and is highlighted in the open Note).
 */
export type NotesView = { note?: string; sort?: Exclude<NoteSort, 'edited'>; q?: string }

/** Router search params → the Notes view's state, leaving out empty and default values. */
export function parseNotesView(search: Record<string, unknown>): NotesView {
  return {
    ...(typeof search.note === 'string' && search.note !== '' && { note: search.note }),
    ...(search.sort === 'created' && { sort: 'created' as const }),
    ...(parseSearchText(search.q) !== undefined && { q: parseSearchText(search.q) }),
  }
}

export const isBrokenNote = (note: NoteListing | Note | BrokenNote): note is BrokenNote => 'error' in note
