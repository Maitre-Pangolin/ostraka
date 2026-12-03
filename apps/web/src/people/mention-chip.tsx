// A Mention shown as the Person's current display name. Hovering (or focusing and clicking) opens their contact
// card: a Slack DM first (in the desktop app once `slack.team_id` is configured), then email, GitLab and Jira profile
// links, each value with a copy button. A Stub Person's Mention is underlined with dots and their card says
// "Incomplete"; a new Person picked from "Add Person" and not saved yet is marked new. A Mention of an id not in the
// People directory stays plain text, with an offer to add that Person. The same chip shows in lists and, as an atom,
// inside the chip editor.
import { mentionToken, personNameFromId, type MentionSuggestion, type NewPersonSuggestion } from '@ostraka/core/mentions'
import { isStubPerson } from '@ostraka/core/person-schema'
import { UserPlus, UserRound } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { useAddPerson, usePeopleIndex, type Person } from './api'
import { ContactCard, PersonHeading } from './contact-card'
import { useNewPeople, type NewPerson } from './new-people'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'
const stop = (event: { stopPropagation: () => void }) => event.stopPropagation()

export type MentionChipProps = {
  /** The Person's id, as written after `@`. */
  id: string
  /** Inside the chip editor: out of the Tab order, since the caret moves past it instead. */
  inEditor?: boolean
}

/** A Mention: the Person's name with their contact card, or, for an unknown id, plain text with an "add" offer. */
export function MentionChip({ id, inEditor }: MentionChipProps) {
  const { byId, loaded } = usePeopleIndex()
  const person = byId.get(id)
  const added = useNewPeople().find((candidate) => candidate.id === id)
  if (person) return <KnownMention person={person} inEditor={inEditor} />
  if (added) return <NewMention person={added} inEditor={inEditor} />
  if (!loaded || inEditor) return <span>{mentionToken(id)}</span>
  return <UnknownMention id={id} />
}

function KnownMention({ person, inEditor }: { person: Person; inEditor?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={300}
        closeDelay={150}
        nativeButton={false}
        tabIndex={inEditor ? -1 : 0}
        aria-label={`Mention of ${person.name}`}
        onClick={stop}
        render={<span data-mention-chip={person.id} />}
        className={cn(
          'text-primary hover:bg-primary/10 mx-px inline rounded px-0.5 font-medium whitespace-nowrap select-none',
          'cursor-default',
          isStubPerson(person) && STUB_UNDERLINE,
          focusRing,
        )}
      >
        {person.name}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2" onClick={stop}>
        <ContactCard person={person} />
      </PopoverContent>
    </Popover>
  )
}

/** A Stub Person's Mention (and name in the People view): underlined with dots until the `people` skill fills them in. */
export const STUB_UNDERLINE = 'underline decoration-dotted decoration-1 underline-offset-[3px]'

/** A Mention of a Person picked from "Add Person", written to the People directory when the text is saved. */
function NewMention({ person, inEditor }: { person: NewPerson; inEditor?: boolean }) {
  return (
    <Popover>
      <PopoverTrigger
        openOnHover
        delay={300}
        closeDelay={150}
        nativeButton={false}
        tabIndex={inEditor ? -1 : 0}
        aria-label={`Mention of ${person.name}, a new Person`}
        onClick={stop}
        render={<span data-mention-chip={person.id} />}
        className={cn(
          'text-primary hover:bg-primary/10 mx-px inline rounded px-0.5 font-medium whitespace-nowrap select-none',
          'cursor-default',
          STUB_UNDERLINE,
          focusRing,
        )}
      >
        {person.name}
        <span className="text-muted-foreground ml-1 align-super text-[10px] font-normal">new</span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-2" onClick={stop}>
        <NewPersonCard person={person} />
      </PopoverContent>
    </Popover>
  )
}

/** A new Person's card: who they will be once the text mentioning them is saved. */
function NewPersonCard({ person }: { person: NewPerson }) {
  return (
    <>
      <PersonHeading name={person.name} id={person.id} />
      <p className="text-muted-foreground text-xs">New Person: added to the People directory when this is saved.</p>
    </>
  )
}

/** A Mention of an id not in the People directory: plain text, then an offer to add that Person. */
function UnknownMention({ id }: { id: string }) {
  const [open, setOpen] = useState(false)
  return (
    <span className="whitespace-nowrap">
      {mentionToken(id)}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={`Add Person ${id}`}
          title={`${mentionToken(id)} isn’t in the People directory: add`}
          onClick={stop}
          className={cn('text-muted-foreground hover:text-foreground ml-0.5 inline-flex rounded align-[-0.1em]', focusRing)}
        >
          <UserPlus className="size-3" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-72 gap-2" onClick={stop}>
          <AddPersonForm id={id} onAdded={() => setOpen(false)} />
        </PopoverContent>
      </Popover>
    </span>
  )
}

function AddPersonForm({ id, onAdded }: { id: string; onAdded: () => void }) {
  const [name, setName] = useState(() => personNameFromId(id))
  const [email, setEmail] = useState('')
  const add = useAddPerson()
  const submit = (event: FormEvent) => {
    event.preventDefault()
    add.mutate({ id, name: name.trim(), ...(email.trim() && { email: email.trim() }) }, { onSuccess: onAdded })
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <p className="text-sm">
        <span className="font-medium">{mentionToken(id)}</span>
        <span className="text-muted-foreground"> isn’t in the People directory.</span>
      </p>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Name</span>
        <Input autoFocus required value={name} onChange={(event) => setName(event.target.value)} className="h-7" />
      </label>
      <label className="flex flex-col gap-1 text-xs">
        <span className="text-muted-foreground">Company email (optional)</span>
        <Input type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-7" />
      </label>
      {add.error && <p className="text-destructive text-xs wrap-anywhere">{add.error.message}</p>}
      <Button type="submit" size="sm" disabled={add.isPending || !name.trim()} className="self-end">
        <UserPlus /> Add Person
      </Button>
    </form>
  )
}

/** A Person offered while a Mention is typed: their name, then the id it writes; or the offer to add a new one. */
export function MentionSuggestionLabel({ suggestion }: { suggestion: MentionSuggestion | NewPersonSuggestion }) {
  if (suggestion.kind === 'new-person')
    return (
      <>
        <UserPlus aria-hidden className="text-muted-foreground size-3 shrink-0" />
        <span className="min-w-0 truncate">Add Person “{suggestion.id}”</span>
        <span className="text-muted-foreground min-w-0 truncate text-[11px]">{suggestion.name}</span>
      </>
    )
  return (
    <>
      <UserRound aria-hidden className="text-muted-foreground size-3 shrink-0" />
      <span className="min-w-0 truncate">{suggestion.name}</span>
      <span className="text-muted-foreground min-w-0 truncate text-[11px]">{suggestion.token}</span>
    </>
  )
}

/** The contact card of a Mention highlighted in an editor, anchored to it while hovered. */
export function MentionHoverCard({
  id,
  anchor,
  onOpenChange,
  onHover,
}: {
  id: string
  anchor: Element
  onOpenChange: (open: boolean) => void
  /** The pointer entered (`true`) or left the card. */
  onHover: (inside: boolean) => void
}) {
  const person = usePeopleIndex().byId.get(id)
  const added = useNewPeople().find((candidate) => candidate.id === id)
  if (!person && !added) return null
  return (
    <Popover open onOpenChange={onOpenChange}>
      <PopoverContent
        anchor={anchor}
        align="start"
        className="w-72 gap-2"
        initialFocus={false}
        finalFocus={false}
        onMouseEnter={() => onHover(true)}
        onMouseLeave={() => onHover(false)}
      >
        {person ? <ContactCard person={person} /> : <NewPersonCard person={added!} />}
      </PopoverContent>
    </Popover>
  )
}
