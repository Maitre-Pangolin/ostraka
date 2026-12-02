import {
  createNote,
  deleteNote,
  FileLockedError,
  isBrokenNote,
  listNotes,
  MarkdownFileError,
  MarkdownFileExistsError,
  MarkdownFileNotFoundError,
  NewNoteSchema,
  NoteChangeSchema,
  parseNoteSort,
  readNote,
  restoreNote,
  RestoreNoteSchema,
  StaleVersionError,
  updateNote,
  type NoteOptions,
} from '@ostraka/core'
import { Hono, type Context } from 'hono'
import { readBody } from './todos.ts'
import { loadedVersion } from './versions.ts'

function onNoteError(error: Error, c: Context) {
  if (error instanceof MarkdownFileNotFoundError) return c.json({ error: error.message }, 404)
  if (error instanceof StaleVersionError) return c.json({ error: error.message }, 412)
  // The file's header is broken, another writer holds the file, or a restored Note's id is taken.
  if (error instanceof MarkdownFileError || error instanceof FileLockedError || error instanceof MarkdownFileExistsError)
    return c.json({ error: error.message }, 409)
  throw error
}

/**
 * `/api/notes`: list Notes (a broken one with its error; last edited first, `?sort=created` last started first), open
 * one, start one, change one's body or Tags, delete one (a Snapshot keeps it first) and restore it (Undo of delete).
 * Every Note answered carries its `version`; a change or delete sent with `If-Match` is refused (412) if the file
 * changed since. All writes go through core.
 */
export function noteRoutes(options: NoteOptions) {
  const routes = new Hono()
  routes.onError(onNoteError)

  routes.get('/', async (c) => c.json(await listNotes({ ...options, sort: parseNoteSort(c.req.query('sort')) })))

  routes.get('/:id', async (c) => {
    const note = await readNote(c.req.param('id'), options)
    if (isBrokenNote(note)) return c.json({ error: note.error }, 409)
    return c.json(note)
  })

  routes.post('/', async (c) => {
    const body = await readBody(c, NewNoteSchema, {})
    if (!body.ok) return body.response
    return c.json(await createNote(body.data, options), 201)
  })

  routes.post('/restore', async (c) => {
    const body = await readBody(c, RestoreNoteSchema)
    if (!body.ok) return body.response
    return c.json(await restoreNote(body.data, options), 201)
  })

  routes.delete('/:id', async (c) => c.json(await deleteNote(c.req.param('id'), { ...options, ifVersion: loadedVersion(c) })))

  routes.patch('/:id', async (c) => {
    const body = await readBody(c, NoteChangeSchema)
    if (!body.ok) return body.response
    return c.json(await updateNote(c.req.param('id'), body.data, { ...options, ifVersion: loadedVersion(c) }))
  })

  return routes
}
