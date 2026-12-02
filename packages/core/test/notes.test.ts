import { mkdir, mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  createNote,
  deleteNote,
  fileAtSnapshot,
  fileHistory,
  listNotes,
  MarkdownFileError,
  MarkdownFileExistsError,
  MarkdownFileNotFoundError,
  restoreNote,
  snapshot,
  readNote,
  StaleVersionError,
  updateNote,
  type Note,
  type NoteOptions,
} from '../src/index.ts'

let contentRoot: string
let options: NoteOptions

beforeEach(async () => {
  contentRoot = await mkdtemp(join(tmpdir(), 'ostraka-content-'))
  options = { env: { OSTRAKA_HOME: contentRoot } }
})

afterEach(async () => {
  await rm(contentRoot, { recursive: true, force: true })
})

const noteFile = (id: string) => join(contentRoot, 'notes', `${id}.md`)
const writeNote = async (id: string, text: string) => {
  await mkdir(join(contentRoot, 'notes'), { recursive: true })
  await writeFile(noteFile(id), text)
}

describe('createNote', () => {
  it('writes notes/<id>.md with a YAML header and a title heading, and lists it', async () => {
    const note = await createNote({ title: 'Release plan', tags: ['work'] }, options)
    expect(note).toMatchObject({ id: expect.stringMatching(/^[a-z0-9]{5}$/), title: 'Release plan', tags: ['work'] })
    expect(await readFile(noteFile(note.id), 'utf8')).toBe(`---\ncreated: ${note.createdAt}\ntags: [work]\n---\n\n# Release plan\n`)
    expect(Date.now() - Date.parse(note.createdAt)).toBeLessThan(5000)
    expect(await listNotes(options)).toEqual([
      {
        id: note.id,
        version: note.version,
        title: 'Release plan',
        tags: ['work'],
        modifiedAt: expect.any(String),
        createdAt: note.createdAt,
      },
    ])
  })

  it('starts a Note with no title with an empty body, titled by its id', async () => {
    const note = await createNote({}, options)
    expect(note).toMatchObject({ title: note.id, tags: [], body: '' })
    expect(await readFile(noteFile(note.id), 'utf8')).toBe(`---\ncreated: ${note.createdAt}\ntags: []\n---\n`)
  })
})

describe('listNotes', () => {
  it('lists no Notes before there is a notes folder', async () => {
    expect(await listNotes(options)).toEqual([])
  })

  it('titles a Note from its header, else its first heading, else its id', async () => {
    await writeNote('a', '---\ntitle: From the header\ntags: []\n---\n# From the heading\n')
    await writeNote('b', '---\ntags: [work]\n---\n\nSome text\n\n# From the heading\n')
    await writeNote('c', '---\n---\nNo heading\n')
    const titles = Object.fromEntries((await listNotes(options)).map((note) => [note.id, 'title' in note ? note.title : note.error]))
    expect(titles).toEqual({ a: 'From the header', b: 'From the heading', c: 'c' })
  })

  it('lists a Note with a broken header with its error, beside the good ones', async () => {
    await writeNote('good', '---\ntags: [work]\n---\nFine\n')
    await writeNote('bad-yaml', '---\ntags: [work\n---\nOops\n')
    await writeNote('bad-tag', '---\ntags: [Not A Tag]\n---\nOops\n')
    await writeNote('no-header', '# Just Markdown\n')
    const notes = await listNotes(options)
    const byId = Object.fromEntries(notes.map((note) => [note.id, note]))
    expect(byId.good).toMatchObject({ title: 'good', tags: ['work'] })
    expect(byId['bad-yaml']).toEqual({
      id: 'bad-yaml',
      version: expect.any(String),
      modifiedAt: expect.any(String),
      error: expect.stringMatching(/header/i),
    })
    expect(byId['bad-tag']).toMatchObject({ error: expect.stringMatching(/tags/i) })
    expect(byId['no-header']).toMatchObject({ error: expect.stringMatching(/no YAML header/i) })
  })

  it('lists the most recently changed Note first, and skips files that are not Notes', async () => {
    await writeNote('older', '---\ntags: []\n---\n')
    await writeNote('newer', '---\ntags: []\n---\n')
    await utimes(noteFile('older'), new Date(2026, 0, 1), new Date(2026, 0, 1))
    await writeFile(join(contentRoot, 'notes', 'readme.txt'), 'not a note')
    await writeFile(join(contentRoot, 'notes', '.hidden.md'), '---\n---\n')
    await writeFile(join(contentRoot, 'notes', 'newer.md.lock'), '{}')
    expect((await listNotes(options)).map((note) => note.id)).toEqual(['newer', 'older'])
  })

  it('lists the most recently started Note first with sort created, a broken one by its last change', async () => {
    await writeNote('jan', '---\ncreated: 2026-01-10T09:00:00+01:00\ntags: []\n---\n')
    await writeNote('mar', '---\ncreated: 2026-03-01\ntags: []\n---\n')
    await writeNote('broken', '---\ntags: [oops\n---\n')
    await utimes(noteFile('broken'), new Date(2026, 1, 1), new Date(2026, 1, 1))
    await utimes(noteFile('mar'), new Date(2026, 0, 1), new Date(2026, 0, 1))
    expect((await listNotes({ ...options, sort: 'created' })).map((note) => note.id)).toEqual(['mar', 'broken', 'jan'])
    expect(await readNote('jan', options)).toMatchObject({ createdAt: '2026-01-10T08:00:00.000Z' })
  })

  it('dates a Note without a created header by the first Snapshot that holds it, else its last change', { timeout: 30_000 }, async () => {
    await writeNote('old', '---\ntags: []\n---\nFirst\n')
    await snapshot('first', options)
    const [first] = await fileHistory('notes/old.md', options)
    await writeNote('old', '---\ntags: []\n---\nSecond\n')
    await snapshot('second', options)
    await writeNote('unsaved', '---\ntags: []\n---\n')
    const notes = Object.fromEntries((await listNotes(options)).map((note) => [note.id, note as Note]))
    expect(notes.old!.createdAt).toBe(new Date(first!.date).toISOString())
    expect(notes.unsaved!.createdAt).toBe(notes.unsaved!.modifiedAt)
  })
})

describe('deleteNote and restoreNote', { timeout: 30_000 }, () => {
  it('takes a Snapshot holding the Note, removes it, and puts it back as it was', async () => {
    const text = '---\ntags: [work]  # mine\nextra: kept\n---\n\n# Plan\n\nText\n'
    await writeNote('plan', text)
    const deleted = await deleteNote('plan', options)
    expect(deleted).toEqual({ id: 'plan', title: 'Plan', text })
    await expect(readNote('plan', options)).rejects.toThrow(MarkdownFileNotFoundError)
    const [kept] = await fileHistory('notes/plan.md', options)
    expect(kept).toMatchObject({ message: 'delete note: Plan' })
    expect(await fileAtSnapshot('notes/plan.md', kept!.commit, options)).toBe(text)

    expect(await restoreNote({ id: 'plan', text }, options)).toMatchObject({ id: 'plan', title: 'Plan', tags: ['work'] })
    expect(await readFile(noteFile('plan'), 'utf8')).toBe(text)
    await expect(restoreNote({ id: 'plan', text }, options)).rejects.toThrow(MarkdownFileExistsError)
  })

  it('refuses a stale copy, and deletes a Note with a broken header by its id', async () => {
    await writeNote('plan', '---\ntags: []\n---\n')
    await expect(deleteNote('plan', { ...options, ifVersion: 'stale' })).rejects.toThrow(StaleVersionError)
    await writeNote('bad', '---\ntags: [oops\n---\n')
    expect(await deleteNote('bad', options)).toMatchObject({ id: 'bad', title: 'bad' })
    expect(await restoreNote({ id: 'bad', text: '---\ntags: [oops\n---\n' }, options)).toMatchObject({ error: expect.any(String) })
    await expect(deleteNote('missing', options)).rejects.toThrow(MarkdownFileNotFoundError)
  })
})

describe('readNote', () => {
  it('reads a Note: its body without the header and the blank line after it, and its version', async () => {
    await writeNote('plan', '---\ntags: [work]\n---\n\n# Plan\n\nText\n')
    expect(await readNote('plan', options)).toEqual({
      id: 'plan',
      version: expect.any(String),
      modifiedAt: expect.any(String),
      createdAt: expect.any(String),
      title: 'Plan',
      tags: ['work'],
      body: '# Plan\n\nText\n',
    })
  })

  it('reads a Note with a broken header as its error', async () => {
    await writeNote('bad', '---\ntags: [work\n---\n')
    expect(await readNote('bad', options)).toMatchObject({ id: 'bad', error: expect.stringMatching(/header/i) })
  })

  it('reads Tags in alphabetical order, whatever order the header has them in', async () => {
    await writeNote('n', '---\ntags: [work, api, idea]\n---\n\nText\n')
    expect(await readNote('n', options)).toMatchObject({ tags: ['api', 'idea', 'work'] })
  })

  it('finds no Note for an unknown id or one that leaves the notes folder', async () => {
    await expect(readNote('nope', options)).rejects.toThrow(MarkdownFileNotFoundError)
    await expect(readNote('../todos', options)).rejects.toThrow(MarkdownFileNotFoundError)
  })
})

describe('updateNote', () => {
  const HEADER = '---\ntitle:   Odd   spacing  # a comment\ntags: [work,   idea]   # keep me\nextra: {a: 1}\n---\n\n'

  it('saves a new body in house style, re-attaching the header byte-for-byte', async () => {
    await writeNote('n', `${HEADER}Old\n`)
    const { version } = (await readNote('n', options)) as Note
    const note = await updateNote('n', { body: '* one\n* two' }, { ...options, ifVersion: version })
    expect(await readFile(noteFile('n'), 'utf8')).toBe(`${HEADER}- one\n- two\n`)
    expect(note).toMatchObject({ body: '- one\n- two\n', tags: ['idea', 'work'] })
    expect(note.version).not.toBe(version)
  })

  it('writes nothing when the body saved is the one on disk', async () => {
    await writeNote('n', `${HEADER}# Same\n`)
    await utimes(noteFile('n'), new Date(2026, 0, 1), new Date(2026, 0, 1))
    const before = (await readNote('n', options)) as Note
    expect(await updateNote('n', { body: '# Same\n' }, options)).toEqual(before)
    expect((await stat(noteFile('n'))).mtime).toEqual(new Date(2026, 0, 1))
  })

  it('changes Tags by rewriting only the tags line, in alphabetical order', async () => {
    await writeNote('n', `${HEADER}Body\n`)
    await updateNote('n', { tags: ['work', 'release-plan'] }, options)
    expect(await readFile(noteFile('n'), 'utf8')).toBe(
      '---\ntitle:   Odd   spacing  # a comment\ntags: [release-plan, work]   # keep me\nextra: {a: 1}\n---\n\nBody\n',
    )
  })

  it('adds a tags line to a header without one, and rewrites a block list as one line', async () => {
    await writeNote('none', '---\ntitle: T\n---\nBody\n')
    await updateNote('none', { tags: ['idea'] }, options)
    expect(await readFile(noteFile('none'), 'utf8')).toBe('---\ntitle: T\ntags: [idea]\n---\nBody\n')
    await writeNote('block', '---\ntags:\n  - a\n  - b\ntitle: T\n---\nBody\n')
    await updateNote('block', { tags: ['b'] }, options)
    expect(await readFile(noteFile('block'), 'utf8')).toBe('---\ntags: [b]\ntitle: T\n---\nBody\n')
  })

  it('refuses a change made from a copy older than the file (an agent wrote since)', async () => {
    await writeNote('n', '---\ntags: []\n---\nMine\n')
    const { version } = (await readNote('n', options)) as Note
    await writeNote('n', '---\ntags: []\n---\nThe agent’s\n')
    await expect(updateNote('n', { body: 'Mine, edited' }, { ...options, ifVersion: version })).rejects.toThrow(StaleVersionError)
    expect(await readFile(noteFile('n'), 'utf8')).toBe('---\ntags: []\n---\nThe agent’s\n')
  })

  it('refuses to save a Note whose header is broken, leaving the file as it is', async () => {
    await writeNote('bad', '---\ntags: [work\n---\nBody\n')
    await expect(updateNote('bad', { body: 'New' }, options)).rejects.toThrow(MarkdownFileError)
    expect(await readFile(noteFile('bad'), 'utf8')).toBe('---\ntags: [work\n---\nBody\n')
  })

  it('refuses a Tag that is not lowercase and hyphenated', async () => {
    await writeNote('n', '---\ntags: []\n---\n')
    await expect(updateNote('n', { tags: ['Not A Tag'] }, options)).rejects.toThrow(/lowercase/)
  })
})
