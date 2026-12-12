// The People directory over the server API (`/api/people`). `people.json` changing elsewhere (the CLI, an agent)
// arrives as a live update of kind `people`, which refetches it. The Mention counts (`['people', 'mentions']`) are
// refetched by a change to any content.
import type { NewPerson, Person, PersonEdit } from '@ostraka/core/person-schema'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { patch, post, remove, request } from '@/lib/api'

export type { Person, PersonEdit }

/** How many Mentions a content file holds, as a rename or merge answers. */
export type MentionUse = { file: string; count: number }

const PEOPLE = ['people'] as const
const MENTIONS = ['people', 'mentions'] as const

/** Every Person, by id. */
export function usePeople() {
  return useQuery({ queryKey: PEOPLE, queryFn: () => request<Person[]>('/people') })
}

export type PeopleIndex = {
  people: Person[]
  byId: Map<string, Person>
  /** Whether an id is in the directory: only its Mentions become chips. */
  isPerson: (id: string) => boolean
  /** Whether the directory has loaded, so an id missing from it is really unknown. */
  loaded: boolean
}

const NONE: Person[] = []

/** The directory as Mentions need it. */
export function usePeopleIndex(): PeopleIndex {
  const { data, isSuccess } = usePeople()
  const people = data ?? NONE
  return useMemo(() => {
    const byId = new Map(people.map((person) => [person.id, person]))
    return { people, byId, isPerson: (id: string) => byId.has(id), loaded: isSuccess }
  }, [people, isSuccess])
}

/** Adds a Person: the "add" offered on a Mention of an unknown id. */
export function useAddPerson() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (person: NewPerson) => post<Person>('/people', person),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PEOPLE }),
  })
}

/** How many times each id is mentioned in Todos, Notes and Dev logs. */
export function useMentionCounts() {
  return useQuery({ queryKey: MENTIONS, queryFn: () => request<Record<string, number>>('/mentions') })
}

const path = (id: string) => `/people/${encodeURIComponent(id)}`

/** Edits a Person in place (null clears an identity), shown at once and rolled back if the server refuses it. */
export function useEditPerson() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, edit }: { id: string; edit: PersonEdit }) => patch<Person>(path(id), edit),
    onMutate: async ({ id, edit }) => {
      await queryClient.cancelQueries({ queryKey: PEOPLE, exact: true })
      const before = queryClient.getQueryData<Person[]>(PEOPLE)
      queryClient.setQueryData<Person[]>(PEOPLE, (people) => people?.map((person) => (person.id === id ? applyEdit(person, edit) : person)))
      return { before }
    },
    onError: (_error, _input, context) => queryClient.setQueryData(PEOPLE, context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PEOPLE, exact: true }),
  })
}

/** A Person as the edit leaves them, for the optimistic change: core does the same, and validates. */
function applyEdit(person: Person, { name, aliases, team, ...identities }: PersonEdit): Person {
  const edited: Person = { ...person, ...(name !== undefined && { name }), ...(aliases !== undefined && { aliases }) }
  if (team === true) edited.team = true
  else if (team === false) delete edited.team
  for (const [key, value] of Object.entries(identities) as [keyof typeof identities, string | null | undefined][]) {
    if (value === null) delete edited[key]
    else if (value !== undefined) edited[key] = value
  }
  return edited
}

/** Ignores a Person (`ignored` true) or takes them off the ignore list. */
export function useIgnorePerson() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ignored }: { id: string; ignored: boolean }) =>
      ignored ? post<Person>(`${path(id)}/ignore`) : remove<Person>(`${path(id)}/ignore`),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PEOPLE }),
  })
}

/** A rename or merge rewrites Mentions in Todos, Notes and Dev logs, so every content query refetches once it settles. */
function usePersonChange<T>(mutationFn: (input: T) => Promise<MentionUse[]>) {
  const queryClient = useQueryClient()
  return useMutation({ mutationFn, onSettled: () => queryClient.invalidateQueries() })
}

/** Gives a Person a new id (and name), rewriting their Mentions. */
export const useRenamePerson = () =>
  usePersonChange(({ id, to, name }: { id: string; to: string; name?: string }) =>
    post<MentionUse[]>(`${path(id)}/rename`, { id: to, ...(name && { name }) }),
  )

/** Merges a Person into another, rewriting their Mentions. */
export const useMergePerson = () =>
  usePersonChange(({ id, into }: { id: string; into: string }) => post<MentionUse[]>(`${path(id)}/merge`, { into }))
