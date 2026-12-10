import { execFile } from 'node:child_process'

/** The Keychain items the server reads at startup, and again on Refresh, by service name. Created with `-T ""` (see README). */
export const KEYCHAIN_ITEMS = {
  gitlab: 'ostraka-gitlab',
  jira: 'ostraka-jira',
} as const

export type CredentialName = keyof typeof KEYCHAIN_ITEMS

export type Keychain = {
  /** Reads one generic password by service name; undefined when there is no such item. */
  read(service: string): Promise<string | undefined>
  /** Whether the item exists, from its attributes only: the secret is not read, so there is no prompt. */
  has(service: string): Promise<boolean>
}

/**
 * A token held in memory. It never serialises: JSON, string templates and `util.inspect` all print
 * `[redacted]`, so a route or a log line that picks one up by mistake leaks nothing.
 */
export class Secret {
  readonly #value: string

  constructor(value: string) {
    this.#value = value
  }

  /** The token itself, for an outgoing request header only. */
  reveal(): string {
    return this.#value
  }

  toJSON() {
    return '[redacted]'
  }

  toString() {
    return '[redacted]'
  }

  [Symbol.for('nodejs.util.inspect.custom')]() {
    return 'Secret([redacted])'
  }
}

export type Credentials = Readonly<Partial<Record<CredentialName, Secret>>>

/** Reads every item once, one after the other (each read may prompt). A missing or unreadable item is left out. */
export async function readCredentials(keychain: Pick<Keychain, 'read'>, warn: (message: string) => void = () => {}): Promise<Credentials> {
  const { credentials } = await liveCredentials(keychain, warn)
  return Object.freeze({ ...credentials })
}

export type LiveCredentials = {
  /** The tokens the server holds, changed in place by `reload`: read a token from it at each use, never keep one. */
  credentials: Credentials
  /**
   * Reads every item again (one prompt each). A token that is gone from the Keychain is dropped; one that cannot be
   * read (the prompt denied, the Keychain locked) is kept as it was. Calls made while one runs share it.
   */
  reload(): Promise<void>
}

/** Reads every item once, as `readCredentials`, and can read them again on demand (the app's Refresh). */
export async function liveCredentials(
  keychain: Pick<Keychain, 'read'>,
  warn: (message: string) => void = () => {},
): Promise<LiveCredentials> {
  const held: Partial<Record<CredentialName, Secret>> = {}
  const readAll = async () => {
    for (const [name, service] of Object.entries(KEYCHAIN_ITEMS) as [CredentialName, string][]) {
      try {
        const value = await keychain.read(service)
        if (value) held[name] = new Secret(value)
        else delete held[name]
      } catch (error) {
        warn(`Could not read Keychain item ${service}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  let reading: Promise<void> | undefined
  const reload = () => (reading ??= readAll().finally(() => (reading = undefined)))
  await reload()
  return { credentials: held, reload }
}

export type RunSecurity = (args: string[]) => Promise<{ code: number; stdout: string }>

// `security` exits with 44 (errSecItemNotFound) when there is no such item.
const ITEM_NOT_FOUND = 44

const runSecurity: RunSecurity = (args) =>
  new Promise((resolve) => {
    execFile('/usr/bin/security', args, { encoding: 'utf8' }, (error, stdout) => {
      resolve({ code: error ? (typeof error.code === 'number' ? error.code : 1) : 0, stdout })
    })
  })

/**
 * The login Keychain through `security find-generic-password -w`. Items created with `-T ""` make macOS
 * prompt on every read, so this runs once per server start, and again only when asked (the app's Refresh). Error messages never include the output.
 */
export function macKeychain(run: RunSecurity = runSecurity): Keychain {
  return {
    async read(service) {
      const { code, stdout } = await run(['find-generic-password', '-s', service, '-w'])
      if (code === ITEM_NOT_FOUND) return undefined
      if (code !== 0) throw new Error(`security exited with ${code} (access denied or Keychain locked?)`)
      return stdout.replace(/\n$/, '')
    },
    async has(service) {
      // No -w: the attributes only, which `-T ""` does not guard.
      const { code } = await run(['find-generic-password', '-s', service])
      if (code === ITEM_NOT_FOUND) return false
      if (code !== 0) throw new Error(`security exited with ${code} (Keychain locked?)`)
      return true
    },
  }
}
