// A live update refetches what changed. The app's own save already put the item it got back in the cache, so the
// update that follows it, naming that item at that version, leaves it alone and refetches only the lists.
import { QueryClient, QueryObserver } from '@tanstack/react-query'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { patch } from '../src/lib/api.ts'
import { applyChange } from '../src/lib/apply-change.ts'

/** A cache whose queries are all shown (observed), so an invalidated one refetches: `fetched` lists those that did. */
function cache() {
  const queryClient = new QueryClient()
  const fetched: string[] = []
  const shown = (queryKey: string[], data: unknown) =>
    new QueryObserver(queryClient, {
      queryKey,
      queryFn: () => (fetched.push(queryKey.join(' ')), data),
      initialData: data,
      staleTime: Infinity,
    }).subscribe(() => {})
  shown(['notes', 'one', 'a'], { id: 'a', version: 'v1', body: 'mine' })
  shown(['notes', 'one', 'b'], { id: 'b', version: 'v7', body: 'other' })
  shown(['notes', 'list', 'all'], [{ id: 'a' }, { id: 'b' }])
  shown(['tags'], [])
  shown(['people', 'mentions'], {})
  shown(['todos', 'open'], [])
  return { queryClient, fetched }
}

afterEach(() => vi.unstubAllGlobals())

describe('applyChange', () => {
  it('leaves an item already at the changed version, and refetches the lists', async () => {
    const { queryClient, fetched } = cache()
    queryClient.setQueryData(['notes', 'one', 'a'], { id: 'a', version: 'v2', body: 'mine, edited' })
    await applyChange(queryClient, { kind: 'notes', id: 'a', version: 'v2' })
    expect(fetched.toSorted()).toEqual(['notes list all', 'notes one b', 'people mentions', 'tags'])
  })

  it('refetches an item at another version: a change made elsewhere', async () => {
    const { queryClient, fetched } = cache()
    await applyChange(queryClient, { kind: 'notes', id: 'a', version: 'v2' })
    expect(fetched).toContain('notes one a')
  })

  it('refetches every item of the kind when the change names no version', async () => {
    const { queryClient, fetched } = cache()
    await applyChange(queryClient, { kind: 'notes', id: 'a' })
    expect(fetched).toEqual(expect.arrayContaining(['notes one a', 'notes one b']))
  })

  it("waits for this window's own save, whose answer can come after the update it caused", async () => {
    const { queryClient, fetched } = cache()
    let answer!: (res: Response) => void
    vi.stubGlobal('fetch', () => new Promise<Response>((resolve) => (answer = resolve)))
    // The save's mutation puts its answer in the cache, as the save hooks do.
    const saved = patch<{ id: string; version: string }>('/notes/a', { body: 'mine, edited' }, { version: 'v1' }).then((note) =>
      queryClient.setQueryData(['notes', 'one', 'a'], note),
    )
    const applied = applyChange(queryClient, { kind: 'notes', id: 'a', version: 'v2' })
    answer(new Response(JSON.stringify({ id: 'a', version: 'v2', body: 'mine, edited' })))
    await Promise.all([saved, applied])
    expect(fetched).not.toContain('notes one a')
    expect(fetched).toContain('notes list all')
  })
})
