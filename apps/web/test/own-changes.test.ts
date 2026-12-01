// The app's own saves move an item from one version to the next, so a later change made from an older copy goes on
// from where they left it. A version is a hash of the item's text, so two items can share one (every new, empty Note)
// and an item can come back to a version it had (typing, then deleting it again).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { forgetOwnChanges, isStale, patch } from '../src/lib/api.ts'

/** A server whose items are versioned by their text, as core's are: the same text is the same version. */
function fakeServer(files: Record<string, string>) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const path = url.replace(/^\/api/, '')
    const ifMatch = new Headers(init.headers).get('if-match')?.replace(/"/g, '')
    if (ifMatch !== undefined && ifMatch !== files[path]) {
      return new Response(JSON.stringify({ error: `${path} changed since it was loaded.` }), { status: 412 })
    }
    const { body } = JSON.parse(String(init.body)) as { body: string }
    files[path] = body
    return new Response(JSON.stringify({ body, version: body }))
  })
}

const save = (path: string, body: string, version: string) => patch<{ version: string }>(path, { body }, { version })

beforeEach(() => forgetOwnChanges())
afterEach(() => vi.unstubAllGlobals())

describe('own changes', () => {
  it('lets a change made from the loaded copy go on after the saves made since', async () => {
    fakeServer({ '/notes/a': '' })
    await save('/notes/a', 'one', '')
    await expect(save('/notes/a', 'one two', '')).resolves.toMatchObject({ version: 'one two' })
  })

  it("keeps one Note's saves from moving another Note with the same text", async () => {
    // Two new Notes are both empty, so both start at the same version.
    fakeServer({ '/notes/a': '', '/notes/b': '' })
    await save('/notes/a', 'first Note', '')
    await expect(save('/notes/b', 'second Note', '')).resolves.toMatchObject({ version: 'second Note' })
  })

  it('saves again after the text came back to a version it had', async () => {
    fakeServer({ '/notes/a': '' })
    await save('/notes/a', 'x', '')
    await save('/notes/a', '', '')
    await expect(save('/notes/a', 'y', '')).resolves.toMatchObject({ version: 'y' })
  })

  it('still refuses a change made from a copy that another writer changed since', async () => {
    const files = { '/notes/a': '' }
    fakeServer(files)
    await save('/notes/a', 'mine', '')
    files['/notes/a'] = 'an agent wrote this'
    const refused = await save('/notes/a', 'mine again', '').catch((error: Error) => error)
    expect(refused instanceof Error && isStale(refused)).toBe(true)
  })
})
