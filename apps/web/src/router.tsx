import { parseDevlogsView } from '@ostraka/core/devlog-days'
import { parseNotesView } from '@ostraka/core/note-schema'
import { parseSketchesView } from '@ostraka/core/sketch-schema'
import { parseTodosView } from '@ostraka/core/todo-filter'
import { createRootRoute, createRoute, createRouter, redirect } from '@tanstack/react-router'
import { DevlogsView } from './devlogs/devlogs-view'
import { LeadPrototype, parseLeadSearch } from './lead/prototype/lead-prototype'
import { NotesView } from './notes/notes-view'
import { PeopleView } from './people/people-view'
import { SettingsView } from './settings/settings-view'
import { EmptyState, Shell } from './shell/shell'
import { SketchesView } from './sketches/sketches-view'
import { TagsView } from './tags/tags-view'
import { TodosView } from './todos/todos-view'

const rootRoute = createRootRoute({ component: Shell })

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  beforeLoad: () => {
    throw redirect({ to: '/todos' })
  },
})

const routeTree = rootRoute.addChildren([
  indexRoute,
  // The Todo filter, the search box's text and the Todo opened at a search match live in typed search params, so a
  // filtered view survives a reload and can be linked.
  createRoute({ getParentRoute: () => rootRoute, path: '/todos', validateSearch: parseTodosView, component: TodosView }),
  // The open Note and the list's order live in search params, so a reload keeps them and a Note can be linked.
  createRoute({ getParentRoute: () => rootRoute, path: '/notes', validateSearch: parseNotesView, component: NotesView }),
  // The open day or summary, or a date range with its Tag filter, live in search params, so a review can be linked.
  createRoute({ getParentRoute: () => rootRoute, path: '/devlogs', validateSearch: parseDevlogsView, component: DevlogsView }),
  // The open Sketch and its mode live in search params; without one the view opens on its list.
  createRoute({ getParentRoute: () => rootRoute, path: '/sketches', validateSearch: parseSketchesView, component: SketchesView }),
  // PROTOTYPE (#65), throwaway: the Lead section's variants.
  createRoute({ getParentRoute: () => rootRoute, path: '/lead', validateSearch: parseLeadSearch, component: LeadPrototype }),
  createRoute({ getParentRoute: () => rootRoute, path: '/tags', component: TagsView }),
  createRoute({ getParentRoute: () => rootRoute, path: '/people', component: PeopleView }),
  createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: SettingsView }),
])

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <EmptyState>Nothing here. Pick a section on the left.</EmptyState>,
})

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
