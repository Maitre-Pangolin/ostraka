// The People view: every Person in the People directory with their identities, edited in place, and how many Mentions
// they have. A rename or merge rewrites their Mentions in Todos, Notes and Dev logs, and ignoring one stops the skills
// offering them, so each waits for a confirmation Dialog. Stub Persons are filled in by the `people` skill, not here:
// the app has no access to Slack, Jira or GitLab users.
import { foldText, mentionToken, personIdFromName } from '@ostraka/core/mentions'
import { isStubPerson, PERSON_ID, type PersonIdentities } from '@ostraka/core/person-schema'
import { Eye, EyeOff, Merge, Pencil, Search } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverDescription, PopoverTrigger } from '@/components/ui/popover'
import { Skeleton } from '@/components/ui/skeleton'
import { useAfter } from '@/lib/use-after'
import { cn } from '@/lib/utils'
import { EmptyState } from '@/shell/shell'
import {
  useEditPerson,
  useIgnorePerson,
  useMentionCounts,
  useMergePerson,
  usePeople,
  useRenamePerson,
  type Person,
  type PersonEdit,
} from './api'
import { ContactActions, ContactCard, CopyButton, PersonAvatar, PersonPill, STUB_UNDERLINE } from './mention-chip'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const ROW_ACTION =
  'text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:opacity-100 grid size-6 shrink-0 place-items-center rounded-md opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100 ' +
  focusRing

/** “No Mentions”, “1 Mention”, “7 Mentions”. */
const mentionsText = (count: number) => (count === 0 ? 'No Mentions' : count === 1 ? '1 Mention' : `${count} Mentions`)

/** A change waiting for its confirmation Dialog. */
type Pending =
  | { action: 'rename'; person: Person; to: string }
  | { action: 'merge'; person: Person; into: Person }
  | { action: 'ignore'; person: Person }

/** PROTOTYPE: A today's flat list, B bordered cards, C bordered cards with the contact card beside the fields. */
type Variant = 'A' | 'B' | 'C'

/** People: the People directory, its identities edited in place, and the changes that keep it clean. */
export function PeopleView({ variant = 'A' }: { variant?: Variant }) {
  const { data: people, error, isPending } = usePeople()
  const { data: counts } = useMentionCounts()
  const showSkeleton = useAfter(300, isPending)
  const [pending, setPending] = useState<Pending | null>(null)
  const [failure, setFailure] = useState<string | null>(null)
  const rename = useRenamePerson()
  const merge = useMergePerson()
  const ignore = useIgnorePerson()

  const fail = (what: string) => (cause: Error) => setFailure(`Couldn’t ${what}: ${cause.message}`)
  const countOf = (id: string) => counts?.[id] ?? 0

  const confirm = (change: Pending) => {
    setFailure(null)
    const { id } = change.person
    if (change.action === 'rename') rename.mutate({ id, to: change.to }, { onError: fail(`rename ${mentionToken(id)}`) })
    else if (change.action === 'merge') merge.mutate({ id, into: change.into.id }, { onError: fail(`merge ${mentionToken(id)}`) })
    else ignore.mutate({ id, ignored: true }, { onError: fail(`ignore ${change.person.name}`) })
  }

  /** A rename onto an id someone has is a merge, and the Dialog says so. */
  const requestRename = (person: Person, to: string) => {
    const into = people?.find((other) => other.id === to)
    setPending(into ? { action: 'merge', person, into } : { action: 'rename', person, to })
  }

  const stubs = people?.filter(isStubPerson).length ?? 0

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-3 p-3">
      <header className="flex flex-col gap-0.5">
        <h1 className="font-heading text-base font-semibold">People</h1>
        <p className="text-muted-foreground text-xs">
          Everyone Mentions can name, with their identities. Click a value to edit it. Renaming or merging a Person rewrites their Mentions
          in Todos, Notes and Dev logs.
        </p>
      </header>
      {failure && (
        <p role="alert" className="text-destructive text-sm wrap-anywhere">
          {failure}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-destructive text-sm wrap-anywhere whitespace-pre-wrap">
          Couldn’t load the People directory: {error.message}
        </p>
      ) : isPending ? (
        showSkeleton && (
          <div aria-label="Loading People" className="flex flex-col gap-3">
            {[35, 50, 30, 45].map((width) => (
              <div key={width} className="flex flex-col gap-1">
                <Skeleton className="h-5" style={{ width: `${width}%` }} />
                <Skeleton className="h-4" style={{ width: `${width + 30}%` }} />
              </div>
            ))}
          </div>
        )
      ) : people.length === 0 ? (
        <EmptyState>No People yet. Type @ and a name on a Todo or in a Note, then pick Add Person.</EmptyState>
      ) : (
        <>
          {stubs > 0 && (
            <p className="text-muted-foreground text-xs">
              {stubs === 1 ? '1 Stub Person has' : `${stubs} Stub Persons have`} no email yet: run{' '}
              <code className="bg-muted rounded px-1 font-mono">/people</code> in Claude Code to fill them in.
            </p>
          )}
          <ul aria-label="People" className={cn('flex flex-col', variant !== 'A' && 'gap-2')}>
            {people.map((person) => (
              <PersonRow
                key={person.id}
                variant={variant}
                person={person}
                mentions={counts && countOf(person.id)}
                others={people.filter((other) => other.id !== person.id)}
                onRename={(to) => requestRename(person, to)}
                onMerge={(into) => setPending({ action: 'merge', person, into })}
                onIgnore={() => setPending({ action: 'ignore', person })}
                onStopIgnoring={() => {
                  setFailure(null)
                  ignore.mutate({ id: person.id, ignored: false }, { onError: fail(`stop ignoring ${person.name}`) })
                }}
              />
            ))}
          </ul>
        </>
      )}
      <PersonChangeDialog
        pending={pending}
        mentions={pending ? countOf(pending.person.id) : 0}
        onCancel={() => setPending(null)}
        onConfirm={() => {
          if (pending) confirm(pending)
          setPending(null)
        }}
      />
    </div>
  )
}

/** The identities shown under a Person's name, in the order the contact card uses. */
const FIELDS: { key: keyof PersonIdentities | 'aliases'; label: string; mono?: boolean; prefix?: string; copy?: string }[] = [
  { key: 'email', label: 'Email', copy: 'Email' },
  { key: 'slackHandle', label: 'Slack', prefix: '@', copy: 'Slack handle' },
  { key: 'slackId', label: 'Slack ID', mono: true, copy: 'Slack ID' },
  { key: 'gitlabUsername', label: 'GitLab', copy: 'GitLab username' },
  { key: 'jiraAccountId', label: 'Jira', mono: true, copy: 'Jira account ID' },
  { key: 'aliases', label: 'Aliases' },
]

function PersonRow({
  variant,
  person,
  mentions,
  others,
  onRename,
  onMerge,
  onIgnore,
  onStopIgnoring,
}: {
  variant: Variant
  person: Person
  /** Undefined while the counts load. */
  mentions: number | undefined
  others: Person[]
  onRename: (to: string) => void
  onMerge: (into: Person) => void
  onIgnore: () => void
  onStopIgnoring: () => void
}) {
  const edit = useEditPerson()
  const [failure, setFailure] = useState<string | null>(null)
  const [renaming, setRenaming] = useState(false)
  const [editing, setEditing] = useState(false)
  const stub = isStubPerson(person)

  const save = (what: string, change: PersonEdit) => {
    setFailure(null)
    edit.mutate({ id: person.id, edit: change }, { onError: (cause) => setFailure(`Couldn’t save ${what}: ${cause.message}`) })
  }

  const card = variant !== 'A'
  return (
    <li
      className={
        card
          ? 'group/row bg-card hover:border-foreground/25 flex flex-col gap-1.5 rounded-lg border px-2.5 py-2 transition-colors'
          : 'group/row hover:bg-muted/40 flex flex-col gap-0.5 rounded-md px-1.5 py-1.5'
      }
    >
      <div className="flex min-w-0 items-center gap-2">
        {card && <PersonAvatar name={person.name} className={cn('size-7', person.ignored && 'opacity-50')} />}
        <InlineField
          label={`Name of ${mentionToken(person.id)}`}
          value={person.name}
          required
          onSave={(name) => save('Name', { name })}
          className={cn('text-sm font-medium', person.ignored && 'text-muted-foreground', stub && STUB_UNDERLINE)}
        />
        {stub && <PersonPill>Incomplete</PersonPill>}
        {person.ignored && <PersonPill>Ignored</PersonPill>}
        {renaming ? (
          <RenameField
            person={person}
            onCancel={() => setRenaming(false)}
            onRename={(to) => {
              setRenaming(false)
              if (to !== person.id) onRename(to)
            }}
          />
        ) : (
          <span className="text-muted-foreground min-w-0 truncate text-xs">{mentionToken(person.id)}</span>
        )}
        <span className="flex-1" />
        {card && <ContactActions person={person} size="xs" className="shrink-0" />}
        {variant === 'C' && (
          <button
            type="button"
            aria-pressed={editing}
            onClick={() => setEditing(!editing)}
            className={cn(
              'text-muted-foreground hover:bg-muted hover:text-foreground shrink-0 rounded-md px-1.5 py-0.5 text-xs',
              editing && 'bg-muted text-foreground',
              focusRing,
            )}
          >
            {editing ? 'Done' : 'Edit'}
          </button>
        )}
        {mentions !== undefined && (
          <span className="text-muted-foreground shrink-0 text-xs" title={mentionsText(mentions)}>
            <span className="hidden @md:inline">{mentionsText(mentions)}</span>
            <span className="@md:hidden">{mentions}</span>
          </span>
        )}
        <button
          type="button"
          aria-label={`Rename ${mentionToken(person.id)}`}
          title="Rename"
          className={ROW_ACTION}
          onClick={() => setRenaming(true)}
        >
          <Pencil className="size-3.5" />
        </button>
        <MergePicker person={person} others={others} onMerge={onMerge} />
        {person.ignored ? (
          <button
            type="button"
            aria-label={`Stop ignoring ${person.name}`}
            title="Stop ignoring"
            className={ROW_ACTION}
            onClick={onStopIgnoring}
          >
            <Eye className="size-3.5" />
          </button>
        ) : (
          <button type="button" aria-label={`Ignore ${person.name}`} title="Ignore" className={ROW_ACTION} onClick={onIgnore}>
            <EyeOff className="size-3.5" />
          </button>
        )}
      </div>
      {variant === 'C' && !editing ? (
        <div className={cn(card && 'pl-9')}>
          <ContactCard person={person} rowsOnly />
        </div>
      ) : (
        <dl className={cn('grid grid-cols-2 gap-x-4 @2xl:grid-cols-3', card && 'pl-9')}>
          {FIELDS.map(({ key, label, mono, prefix, copy }) => (
            <div key={key} className="group/field flex h-6 min-w-0 items-center gap-2 text-xs">
              <dt className="text-muted-foreground w-14 shrink-0 whitespace-nowrap">{label}</dt>
              <dd className="flex min-w-0 flex-1">
                {key === 'aliases' ? (
                  <InlineField
                    label={`Aliases of ${person.name}`}
                    value={person.aliases.join(', ') || undefined}
                    onSave={(text) =>
                      save('Aliases', {
                        aliases: text
                          .split(',')
                          .map((alias) => alias.trim())
                          .filter(Boolean),
                      })
                    }
                  />
                ) : (
                  <InlineField
                    label={`${label} of ${person.name}`}
                    value={person[key]}
                    prefix={prefix}
                    onSave={(value) => save(label, { [key]: value || null })}
                    className={cn(mono && 'font-mono')}
                  />
                )}
              </dd>
              {card && copy && key !== 'aliases' && person[key] && (
                <CopyButton
                  value={`${prefix ?? ''}${person[key]}`}
                  label={copy}
                  className="opacity-0 group-hover/field:opacity-100 focus-visible:opacity-100"
                />
              )}
            </div>
          ))}
        </dl>
      )}
      {failure && (
        <p role="alert" className="text-destructive text-xs wrap-anywhere">
          {failure}
        </p>
      )}
    </li>
  )
}

/**
 * A value edited in place: a button showing it (or a muted “Add”) becomes an input on click. ↵ or leaving the field
 * saves what changed, Esc puts it back. A required value left empty is put back too.
 */
function InlineField({
  label,
  value,
  prefix,
  required,
  onSave,
  className,
}: {
  label: string
  value: string | undefined
  /** Shown before the value, not edited (`@` before a Slack handle). */
  prefix?: string
  required?: boolean
  onSave: (value: string) => void
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')

  const commit = () => {
    setEditing(false)
    const next = draft.trim()
    if (next === (value ?? '') || (required && !next)) return
    onSave(next)
  }

  if (editing)
    return (
      <form
        className="min-w-0 flex-1"
        onSubmit={(event) => {
          event.preventDefault()
          commit()
        }}
      >
        <Input
          autoFocus
          onFocus={(event) => event.target.select()}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              setEditing(false)
            }
          }}
          onBlur={commit}
          aria-label={label}
          className={cn('h-6 px-1.5 text-xs', className)}
        />
      </form>
    )
  return (
    <button
      type="button"
      aria-label={`${label}: ${value ?? 'none'}. Edit`}
      title={value ? `${prefix ?? ''}${value}` : undefined}
      onClick={() => {
        setDraft(value ?? '')
        setEditing(true)
      }}
      className={cn('hover:bg-muted min-w-0 truncate rounded px-0.5 text-left', !value && 'text-muted-foreground/70', focusRing, className)}
    >
      {value ? `${prefix ?? ''}${value}` : 'Add'}
    </button>
  )
}

/** The id as an input in place, offering the slug of the name: ↵ asks, Esc or leaving cancels. */
function RenameField({ person, onRename, onCancel }: { person: Person; onRename: (to: string) => void; onCancel: () => void }) {
  const suggested = personIdFromName(person.name)
  const [typed, setTyped] = useState(PERSON_ID.test(suggested) ? suggested : person.id)
  const [invalid, setInvalid] = useState<string | null>(null)
  return (
    <form
      className="flex min-w-0 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        const to = typed.trim().replace(/^@/, '')
        if (!PERSON_ID.test(to)) return setInvalid('Use lowercase words joined by hyphens.')
        onRename(to)
      }}
    >
      <label className="flex min-w-0 items-center gap-0.5 text-xs">
        <span className="text-muted-foreground">@</span>
        <Input
          autoFocus
          onFocus={(event) => event.target.select()}
          value={typed}
          onChange={(event) => {
            setTyped(event.target.value)
            setInvalid(null)
          }}
          onKeyDown={(event) => event.key === 'Escape' && onCancel()}
          onBlur={onCancel}
          aria-label={`New id for ${mentionToken(person.id)}`}
          aria-invalid={invalid !== null}
          title={invalid ?? undefined}
          className="h-6 w-48 max-w-full px-1.5 text-xs"
        />
      </label>
      {invalid && <span className="text-destructive text-[11px]">{invalid}</span>}
    </form>
  )
}

const SEARCH_PAST = 6

/** “Merge into…”: the other Persons by name in a Popover, with a search field (name, id, aliases) past six. */
function MergePicker({ person, others, onMerge }: { person: Person; others: Person[]; onMerge: (into: Person) => void }) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const searchable = others.length > SEARCH_PAST
  const wanted = foldText(query.trim().replace(/^@/, ''))
  const shown = others
    .filter((other) => !searchable || foldText(`${other.name} ${other.id} ${other.aliases.join(' ')}`).includes(wanted))
    .toSorted((a, b) => foldText(a.name).localeCompare(foldText(b.name)))
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (!next) setQuery('')
      }}
    >
      <PopoverTrigger aria-label={`Merge ${mentionToken(person.id)} into another Person`} title="Merge into…" className={ROW_ACTION}>
        <Merge className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 gap-1 p-1">
        <PopoverDescription className="px-2 pt-1 text-xs">Merge {person.name} into…</PopoverDescription>
        {searchable && (
          <label className="flex items-center gap-1.5 border-b px-2 pb-1">
            <Search aria-hidden className="text-muted-foreground size-3.5" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label="Find a Person"
              placeholder="Find a Person"
              className="h-7 min-w-0 flex-1 bg-transparent text-sm outline-none"
            />
          </label>
        )}
        <div className="flex max-h-64 flex-col overflow-y-auto">
          {shown.length === 0 ? (
            <p className="text-muted-foreground px-2 py-1 text-xs">
              {others.length ? 'No Person matches.' : 'No other Person to merge into.'}
            </p>
          ) : (
            shown.map((other) => (
              <button
                key={other.id}
                type="button"
                onClick={() => {
                  setOpen(false)
                  onMerge(other)
                }}
                className={cn('hover:bg-muted flex min-w-0 items-baseline gap-1.5 rounded-sm px-2 py-1 text-left text-sm', focusRing)}
              >
                <span className="max-w-full shrink-0 truncate">{other.name}</span>
                <span className="text-muted-foreground min-w-0 truncate text-[11px]">{mentionToken(other.id)}</span>
              </button>
            ))
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Confirms a rename, merge or ignore: what changes, where, and how to undo it. */
function PersonChangeDialog({
  pending,
  mentions,
  onCancel,
  onConfirm,
}: {
  pending: Pending | null
  mentions: number
  onCancel: () => void
  onConfirm: () => void
}) {
  // Kept while the Dialog closes, so its text doesn't vanish mid-animation.
  const [shown, setShown] = useState<{ pending: Pending; mentions: number } | null>(null)
  if (pending && pending !== shown?.pending) setShown({ pending, mentions })
  if (!shown) return null
  const change = shown.pending
  const { name, id } = change.person
  const token = mentionToken(id)
  const where = shown.mentions === 0 ? 'Nothing mentions them yet' : `${mentionsText(shown.mentions)} in Todos, Notes and Dev logs`
  const text: { title: string; description: ReactNode; action: string } =
    change.action === 'rename'
      ? {
          title: `Rename ${token} to ${mentionToken(change.to)}?`,
          description: `${where}${shown.mentions ? ` will be rewritten as ${mentionToken(change.to)}, all at once` : ''}. To undo, rename ${mentionToken(change.to)} back to ${token}.`,
          action: 'Rename',
        }
      : change.action === 'merge'
        ? {
            title: `Merge ${name} into ${change.into.name}?`,
            description: `${where}${shown.mentions ? ` will be rewritten as ${mentionToken(change.into.id)}` : ''}. ${name} becomes one of ${change.into.name}’s aliases, the identities ${change.into.name} lacks are kept, and ${token} leaves the People directory. It can’t be undone here: the files as they were stay in their Snapshots.`,
            action: 'Merge',
          }
        : {
            title: `Ignore ${name}?`,
            description: `Skills stop offering to add ${name} or fill in their identities${isStubPerson(change.person) ? ', so they are no longer a Stub Person' : ''}. Their Mentions stay as they are. To undo, choose Stop ignoring on their row.`,
            action: 'Ignore',
          }
  return (
    <Dialog open={pending !== null} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere">{text.title}</DialogTitle>
          <DialogDescription>{text.description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button autoFocus onClick={onConfirm}>
            {text.action}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
