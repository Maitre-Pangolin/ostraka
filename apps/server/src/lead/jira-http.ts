// Calls to Jira's REST API for the Lead section, through the Atlassian gateway (`jiraConnection`). Unlike the work
// overview's reads, edits need Jira's own error text ("Field 'priority' cannot be set") and a body-less 204.
import { SourceHttpError, type Fetch } from '../activity/http.ts'

/** Where Jira answers (`…/rest/api/3`), how to sign in, and the fetch to call it with. */
export type JiraApi = { api: string; authorization: string; fetch: Fetch }

/** The token lacks `write:jira-work`: the gateway refuses the call before Jira sees it. */
export class NoWriteScopeError extends Error {}

export const NO_WRITE_SCOPE =
  'The ostraka-jira token has no write:jira-work scope, so edits cannot be saved. Make one with read:jira-work and write:jira-work (see the README).'

/** `write` marks an edit, whose scope refusal means the token lacks `write:jira-work`. */
type Init = { method?: string; body?: unknown; write?: boolean }

/** Jira's own words for a refusal: `errorMessages`, field `errors`, or the gateway's `message`. */
function reasonIn(text: string): string | undefined {
  try {
    const body = JSON.parse(text) as { errorMessages?: string[]; errors?: Record<string, string>; message?: string }
    const reasons = [...(body.errorMessages ?? []), ...Object.values(body.errors ?? {}), ...(body.message ? [body.message] : [])]
    return reasons.length ? reasons.join(' ') : undefined
  } catch {
    return undefined
  }
}

/** Calls Jira and returns its JSON answer (undefined for 204). Error messages carry the status, never a header. */
export async function jiraJson<T>(api: JiraApi, path: string, { method = 'GET', body, write = false }: Init = {}): Promise<T> {
  const url = `${api.api}${path}`
  let res: Response
  try {
    res = await api.fetch(url, {
      method,
      headers: {
        authorization: api.authorization,
        accept: 'application/json',
        ...(body !== undefined && { 'content-type': 'application/json' }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    })
  } catch (error) {
    const cause = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error)
    throw new Error(`Could not reach ${new URL(url).host}: ${cause}`, { cause: error })
  }
  if (res.status === 204) return undefined as T
  const text = await res.text()
  if (res.ok) return (text ? JSON.parse(text) : undefined) as T
  const reason = reasonIn(text)
  const scope = res.status === 401 && /scope/i.test(reason ?? '')
  if (scope && write) throw new NoWriteScopeError(NO_WRITE_SCOPE)
  if (scope) throw new SourceHttpError(401, 'The ostraka-jira token has no read:jira-work scope (401). Check its Keychain item.')
  const what =
    res.status === 401
      ? 'Jira refused the token (401). Check its Keychain item.'
      : res.status === 403
        ? 'Jira denied access (403).'
        : res.status === 429
          ? 'Jira is rate limiting (429).'
          : `Jira answered ${res.status}.`
  throw new SourceHttpError(res.status, reason ? `${what} ${reason}` : what, res.headers.get('retry-after') ?? undefined)
}
