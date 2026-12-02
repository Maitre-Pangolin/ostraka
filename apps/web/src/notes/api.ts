// Notes over the server API, as TanStack Query hooks. Keys start with 'notes', so live updates refetch them.
import type { DeletedNote, NewNote, Note, NoteChange, NoteListing, NoteSort, RestoreNote } from '@ostraka/core/note-schema'
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { ownWritesTo, patch, post, remove, request } from '@/lib/api'
import { saveNewPeople } from '@/people/new-people'

export type { DeletedNote, Note, NoteListing }

const NOTES = ['notes'] as const
const NOTE_LISTS = ['notes', 'list'] as const
const TAGS = ['tags'] as const

/** Every Note (a broken one with its error), last edited first, or last started first with `sort: 'created'`. */
export function useNotes(sort: NoteSort) {
  return useQuery({
    queryKey: [...NOTE_LISTS, sort],
    queryFn: () => request<NoteListing[]>(sort === 'created' ? '/notes?sort=created' : '/notes'),
  })
}

/** One Note with its body. A broken one answers its error. */
export function useNote(id: string | undefined) {
  return useQuery({
    queryKey: ['notes', 'one', id],
    queryFn: () => request<Note>(`/notes/${encodeURIComponent(id!)}`),
    enabled: id !== undefined,
  })
}

export function useCreateNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (note: NewNote) => post<Note>('/notes', note),
    onSuccess: (note) => queryClient.setQueryData(['notes', 'one', note.id], note),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: NOTES }), queryClient.invalidateQueries({ queryKey: TAGS })]),
  })
}

/** The mutation scope a Note's saves share, so they go one after the other. */
const saveScope = (id: string) => `note-${id}`

/**
 * Sends a change to a Note, after writing the new Persons it mentions; `keepalive` lets it finish while the page
 * closes.
 */
export async function saveNote(id: string, change: NoteChange, version: string, keepalive?: boolean) {
  await saveNewPeople(change.body)
  return patch<Note>(`/notes/${encodeURIComponent(id)}`, change, { version, keepalive })
}

/**
 * Saves a Note's body or Tags from the copy it was made from (`version`); refused with 412 if the file changed
 * elsewhere since. Saves of one Note go one after the other, each from the version the one before left.
 */
export function useUpdateNote(id: string) {
  const queryClient = useQueryClient()
  return useMutation({
    scope: { id: saveScope(id) },
    mutationFn: ({ version, ...change }: NoteChange & { version: string }) => saveNote(id, change, version),
    // The live update that follows refetches the lists and Tags, and leaves this Note: it is the version answered.
    onSuccess: (note) => queryClient.setQueryData(['notes', 'one', id], note),
    onError: () => queryClient.invalidateQueries({ queryKey: NOTES }),
  })
}

/** Resolves once the saves of a Note started so far (its save scope) are answered and handled. */
async function savesSettled(queryClient: QueryClient, id: string): Promise<void> {
  const cache = queryClient.getMutationCache()
  const busy = () =>
    cache.getAll().some((mutation) => mutation.options.scope?.id === saveScope(id) && ['idle', 'pending'].includes(mutation.state.status))
  if (busy()) {
    await new Promise<void>((resolve) => {
      const stop = cache.subscribe(() => {
        if (busy()) return
        stop()
        resolve()
      })
    })
  }
  await ownWritesTo(`/notes/${encodeURIComponent(id)}`)
}

/**
 * Deletes a Note at once (the server keeps it in a Snapshot first), after the saves already started for it, from the
 * version they left. It leaves the lists straight away; Undo puts it back through `useRestoreNote`.
 */
export function useDeleteNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, version }: { id: string; version: string }) => {
      await savesSettled(queryClient, id)
      return remove<DeletedNote>(`/notes/${encodeURIComponent(id)}`, { version })
    },
    onMutate: async ({ id }) => {
      await queryClient.cancelQueries({ queryKey: NOTE_LISTS })
      const before = queryClient.getQueriesData<NoteListing[]>({ queryKey: NOTE_LISTS })
      queryClient.setQueriesData<NoteListing[]>({ queryKey: NOTE_LISTS }, (notes) => notes?.filter((note) => note.id !== id))
      return { before }
    },
    onError: (_error, _input, context) => {
      for (const [key, notes] of context?.before ?? []) queryClient.setQueryData(key, notes)
    },
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: NOTES }), queryClient.invalidateQueries({ queryKey: TAGS })]),
  })
}

/** Undo of delete: the Note's file written back as it was. */
export function useRestoreNote() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, text }: RestoreNote) => post<Note>('/notes/restore', { id, text }),
    onSettled: () => Promise.all([queryClient.invalidateQueries({ queryKey: NOTES }), queryClient.invalidateQueries({ queryKey: TAGS })]),
  })
}
