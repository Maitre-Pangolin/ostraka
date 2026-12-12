// Calls to the server API under /api, which answers JSON and `{ error }` on failure.

/** The server answered with an error: retrying won't change its answer. */
export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init)
  const body = (await res.json().catch(() => ({}))) as T & { error?: string }
  if (!res.ok) throw new ApiError(res.status, body.error ?? `${res.status} ${res.statusText}`)
  return body
}

/**
 * A change to an existing item passes the `version` of the copy it was made from, as `If-Match`: the server refuses
 * it (412) if the item changed since, and `isStale` tells that apart. Live updates have already refetched the newer copy.
 */
export const ifMatch = (version: string): HeadersInit => ({ 'if-match': `"${version}"` })

// The app's own changes move an item from one version to the next. A later change made from a copy older than
// them goes on from where they left it, so the app never conflicts with itself before its cache refetches.
// A version is a hash of the item's text, so it says nothing about which item it is (every new, empty Note has the
// same one) and an item can come back to a version it had: each item keeps the versions its own changes went
// through, and the one they left it at.
type OwnChanges = { seen: Set<string>; latest: string }
const ownChanges = new Map<string, OwnChanges>()
/** The item a path changes: `/todos/<id>/done` changes `/todos/<id>`. */
const itemOf = (path: string) => path.split('/').slice(0, 3).join('/')
const afterOwnChanges = (item: string, version: string) => {
  const own = ownChanges.get(item)
  return own?.seen.has(version) ? own.latest : version
}
const recordOwnChange = (item: string, from: string, to: string) => {
  const own = ownChanges.get(item)
  // A change from a version the app's own changes never reached starts a new run of them (the copy was reloaded).
  if (!own?.seen.has(from)) return void ownChanges.set(item, { seen: new Set([from, to]), latest: to })
  own.seen.add(to)
  own.latest = to
}

// Changes to items this window has sent and not had answered yet. The live update a change causes can arrive before
// its answer does: it waits for the answer, which the change's mutation puts in the cache.
const writing = new Map<string, Set<Promise<unknown>>>()

/** Resolves once this window's changes to the item (`/notes/<id>`) sent so far are answered and their answers handled. */
export async function ownWritesTo(item: string): Promise<void> {
  const pending = writing.get(item)
  if (!pending?.size) return
  await Promise.allSettled(pending)
  // The mutation's own handlers (putting the answer in the cache) run before the next task.
  await new Promise((resolve) => setTimeout(resolve, 0))
}

/**
 * A restore can bring a file back to a version the app moved on from: a later change made from that version must
 * name it, not where the app's own changes once led. Called as a restore starts.
 */
export const forgetOwnChanges = () => ownChanges.clear()

/** `keepalive` lets the request finish while the page closes (a save on leaving). */
type Send = { version?: string; keepalive?: boolean }

async function send<T>(method: string, path: string, body?: unknown, { version, keepalive }: Send = {}): Promise<T> {
  const item = itemOf(path)
  const from = version === undefined ? undefined : afterOwnChanges(item, version)
  const answered = request<T>(path, {
    method,
    ...(keepalive && { keepalive }),
    headers: {
      ...(body !== undefined && { 'content-type': 'application/json' }),
      ...(from !== undefined && ifMatch(from)),
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  })
  const pending = writing.get(item) ?? new Set()
  writing.set(item, pending.add(answered))
  const answer = await answered.finally(() => pending.delete(answered))
  const to = (answer as { version?: unknown }).version
  if (from !== undefined && typeof to === 'string' && to !== from) recordOwnChange(item, from, to)
  return answer
}

export const post = <T>(path: string, body?: unknown, options?: Send) => send<T>('POST', path, body, options)
export const patch = <T>(path: string, body: unknown, options?: Send) => send<T>('PATCH', path, body, options)
export const put = <T>(path: string, body: unknown, options?: Send) => send<T>('PUT', path, body, options)
export const remove = <T>(path: string, options?: Send) => send<T>('DELETE', path, undefined, options)

/** The change was refused because the item changed elsewhere (an agent, the CLI, another tab) since it was loaded. */
export const isStale = (error: Error) => error instanceof ApiError && error.status === 412

/** TanStack Query retry policy: retry a dropped connection a couple of times, never an answer such as a broken file. */
export const retryUnanswered = (failures: number, error: Error) => !(error instanceof ApiError) && failures < 2
