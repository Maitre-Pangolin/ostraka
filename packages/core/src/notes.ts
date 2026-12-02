// Notes: `notes/<id>.md`, read and written through the shared Markdown file type.
import { randomInt } from 'node:crypto'
import {
  isBrokenFile,
  markdownFiles,
  MarkdownFileExistsError,
  type BrokenMarkdownFile,
  type MarkdownChangeOptions,
  type MarkdownFile,
  type MarkdownFileOptions,
} from './markdown-files.ts'
import {
  isBrokenNote,
  NewNoteSchema,
  NoteChangeSchema,
  RestoreNoteSchema,
  NoteHeaderSchema,
  type BrokenNote,
  type DeletedNote,
  type NewNote,
  type Note,
  type NoteChange,
  type NoteHeader,
  type NoteListing,
  type NoteSort,
  type RestoreNote,
} from './note-schema.ts'
import { firstSnapshotDates, snapshot } from './snapshots.ts'

export type NoteOptions = MarkdownFileOptions
/** For a change made from a loaded copy: the `version` of that copy. */
export type NoteChangeOptions = MarkdownChangeOptions

const notes = markdownFiles('notes', NoteHeaderSchema)

/** The header's title, else the first `# ` heading, else the id. */
function titleOf(id: string, header: NoteHeader, body: string): string {
  const heading = /^# +(.+?)(?: +#+)? *$/m.exec(body)?.[1]
  return header.title?.trim() || heading?.trim() || id
}

/** When each Note without a `created` header first entered a Snapshot, read only if one needs it. */
type FirstSnapshots = () => Promise<Map<string, string>>

function firstSnapshots(options: NoteOptions): FirstSnapshots {
  let dates: Promise<Map<string, string>> | undefined
  return () => (dates ??= firstSnapshotDates('notes', options))
}

async function toNote(file: MarkdownFile<NoteHeader> | BrokenMarkdownFile, firstSnapshot: FirstSnapshots): Promise<Note | BrokenNote> {
  if (isBrokenFile(file)) return file
  const { id, version, modifiedAt, header, body } = file
  const created = header.created ?? (await firstSnapshot()).get(`notes/${id}.md`) ?? modifiedAt
  return { id, version, modifiedAt, createdAt: new Date(created).toISOString(), title: titleOf(id, header, body), tags: header.tags, body }
}

/** Last started first, a Note without a start date (a broken one) by its last change; then by id. */
const byCreated = (a: NoteListing, b: NoteListing) =>
  ('createdAt' in b ? b.createdAt : b.modifiedAt).localeCompare('createdAt' in a ? a.createdAt : a.modifiedAt) || a.id.localeCompare(b.id)

/**
 * Every Note, most recently changed first (`sort: 'created'`: most recently started first); one with a broken header
 * is listed with its error.
 */
export async function listNotes(options: NoteOptions & { sort?: NoteSort } = {}): Promise<NoteListing[]> {
  const firstSnapshot = firstSnapshots(options)
  const listed = await Promise.all((await notes.list(options)).map((file) => toNote(file, firstSnapshot)))
  const summaries = listed.map((note): NoteListing => {
    if (!('body' in note)) return note
    const { body: _body, ...summary } = note
    return summary
  })
  return options.sort === 'created' ? summaries.toSorted(byCreated) : summaries
}

/** One Note with its body, or why its header can't be read. */
export async function readNote(id: string, options: NoteOptions = {}): Promise<Note | BrokenNote> {
  return toNote(await notes.read(id, options), firstSnapshots(options))
}

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'
const newId = () => Array.from({ length: 5 }, () => ID_ALPHABET[randomInt(ID_ALPHABET.length)]).join('')

/** Starts a Note with a short random id: when it started and its Tags in its header, the title as its first heading. */
export async function createNote(input: NewNote, options: NoteOptions = {}): Promise<Note> {
  const { title, tags = [] } = NewNoteSchema.parse(input)
  const created = new Date().toISOString()
  for (;;) {
    try {
      const file = await notes.create(newId(), { header: { created, tags }, body: title ? `# ${title}\n` : '' }, options)
      return (await toNote(file, firstSnapshots(options))) as Note
    } catch (error) {
      if (!(error instanceof MarkdownFileExistsError)) throw error
    }
  }
}

/**
 * Writes Notes in the house style (all of them, or those named), after an agent wrote them by hand: only the body
 * changes. Says which were rewritten, and which have a broken header and were left alone.
 */
export async function formatNotes(
  ids: string[] | undefined,
  options: NoteOptions = {},
): Promise<{ formatted: string[]; broken: BrokenNote[] }> {
  const chosen = ids ?? (await listNotes(options)).map((note) => note.id)
  const formatted: string[] = []
  const broken: BrokenNote[] = []
  for (const note of await Promise.all(chosen.map((id) => readNote(id, options)))) {
    if (isBrokenNote(note)) {
      broken.push(note)
      continue
    }
    const written = await updateNote(note.id, { body: note.body }, { ...options, ifVersion: note.version })
    if (written.version !== note.version) formatted.push(note.id)
  }
  return { formatted, broken }
}

/**
 * Changes a Note's body, its Tags, or both. The header stays byte-for-byte but for the `tags:` line, the body is
 * written in house style, and nothing is written when nothing changed.
 */
export async function updateNote(id: string, input: NoteChange, options: NoteChangeOptions = {}): Promise<Note> {
  const { body, tags } = NoteChangeSchema.parse(input)
  return (await toNote(await notes.update(id, { body, ...(tags && { header: { tags } }) }, options), firstSnapshots(options))) as Note
}

/**
 * Deletes a Note, its header broken or not: a Snapshot `delete note: <title>` keeps it in the history first, then the
 * file goes. Refused if it changed since `ifVersion`. Answers its text, so Undo (`restoreNote`) puts it back as it was.
 */
export async function deleteNote(id: string, options: NoteChangeOptions = {}): Promise<DeletedNote> {
  let title = id
  const { text } = await notes.remove(id, {
    ...options,
    before: async (current) => {
      if (!isBrokenFile(current)) title = titleOf(id, current.header, current.body)
      await snapshot(`delete note: ${title}`, options)
    },
  })
  return { id, title, text }
}

/** Puts a deleted Note back as it was (Undo of delete). Refused if its id was taken meanwhile. */
export async function restoreNote(input: RestoreNote, options: NoteOptions = {}): Promise<Note | BrokenNote> {
  const { id, text } = RestoreNoteSchema.parse(input)
  return toNote(await notes.restore(id, text, options), firstSnapshots(options))
}
