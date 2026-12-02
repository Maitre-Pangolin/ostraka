import {
  addPerson,
  editPerson,
  FileLockedError,
  getPerson,
  ignorePerson,
  listPeople,
  mentionCounts,
  mergePerson,
  NewPersonSchema,
  PeopleFileError,
  PersonChangeError,
  PersonEditSchema,
  PersonExistsError,
  PersonMergeSchema,
  PersonNotFoundError,
  PersonRenameSchema,
  renamePerson,
  TodosFileError,
  unignorePerson,
  type PeopleOptions,
} from '@ostraka/core'
import { Hono, type Context } from 'hono'
import { readBody } from './todos.ts'

function onPeopleError(error: Error, c: Context) {
  if (error instanceof PersonNotFoundError) return c.json({ error: error.message }, 404)
  // Merging a Person into themselves, or a new id that isn't one.
  if (error instanceof PersonChangeError) return c.json({ error: error.message }, 400)
  // A file is broken, another writer holds it, or the id or email is taken.
  const broken = error instanceof PeopleFileError || error instanceof TodosFileError
  if (broken || error instanceof FileLockedError || error instanceof PersonExistsError) {
    return c.json({ error: error.message }, 409)
  }
  throw error
}

/**
 * `/api/people`: the People directory, for Mentions and their contact cards and for the People view: adding a Person,
 * editing one in place, ignoring one or not, and renaming or merging one (each rewriting their Mentions in Todos,
 * Notes and Dev logs, and answering how many each file held). Writes go through core.
 */
export function peopleRoutes(options: PeopleOptions) {
  const routes = new Hono()
  routes.onError(onPeopleError)

  routes.get('/', async (c) => c.json(await listPeople(options)))
  routes.get('/:id', async (c) => c.json(await getPerson(c.req.param('id'), options)))
  routes.post('/', async (c) => {
    const body = await readBody(c, NewPersonSchema)
    if (!body.ok) return body.response
    return c.json(await addPerson(body.data, options), 201)
  })

  routes.patch('/:id', async (c) => {
    const body = await readBody(c, PersonEditSchema)
    if (!body.ok) return body.response
    return c.json(await editPerson(c.req.param('id'), body.data, options))
  })

  routes.post('/:id/rename', async (c) => {
    const body = await readBody(c, PersonRenameSchema)
    if (!body.ok) return body.response
    return c.json(await renamePerson(c.req.param('id'), body.data, options))
  })

  routes.post('/:id/merge', async (c) => {
    const body = await readBody(c, PersonMergeSchema)
    if (!body.ok) return body.response
    return c.json(await mergePerson(c.req.param('id'), body.data.into, options))
  })

  routes.post('/:id/ignore', async (c) => c.json(await ignorePerson(c.req.param('id'), options)))
  routes.delete('/:id/ignore', async (c) => c.json(await unignorePerson(c.req.param('id'), options)))

  return routes
}

/** `/api/mentions`: how many times each Person id is mentioned in Todos, Notes and Dev logs, for the People view. */
export function mentionRoutes(options: PeopleOptions) {
  const routes = new Hono()
  routes.onError(onPeopleError)
  routes.get('/', async (c) => c.json(await mentionCounts(options)))
  return routes
}
