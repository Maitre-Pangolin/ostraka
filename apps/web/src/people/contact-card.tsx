// How to reach a Person, shared by a Mention's contact card and the People view: Slack DM and Email buttons (the Slack
// link opens the desktop app once `slack.team_id` is configured), their identities as links, and copy buttons that
// confirm with a short toast naming what was copied.
import { mentionToken, personLinks, type PersonLinks } from '@ostraka/core/mentions'
import { isStubPerson } from '@ostraka/core/person-schema'
import { Check, Copy, GitBranch, Mail, MessageCircle, SquareKanban } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import { buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { useReferenceSites } from '@/references/api'
import { useSettings } from '@/settings/api'
import type { Person } from './api'

const focusRing = 'outline-none focus-visible:ring-3 focus-visible:ring-ring/50'

/** A Person's contact links from the People directory, the configured sites and the Slack workspace. */
function usePersonLinks(person: Person): PersonLinks {
  const slackTeam = useSettings().data?.slack.team_id
  return personLinks(person, { ...useReferenceSites(), slackTeam })
}

/** A Mention's contact card: Slack DM first, then email, GitLab and Jira, each value copyable. */
export function ContactCard({ person }: { person: Person }) {
  const links = usePersonLinks(person)
  const slack = person.slackHandle ? `@${person.slackHandle}` : person.slackId
  return (
    <>
      <PersonHeading name={person.name} id={person.id} stub={isStubPerson(person)} />
      {isStubPerson(person) && <p className="text-muted-foreground text-xs">No email or IDs yet: the people skill fills them in.</p>}
      <ContactActions person={person} fill />
      <dl className="flex flex-col gap-0.5">
        <ContactRow icon={<MessageCircle />} label="Slack" value={slack} href={links.slack} />
        <ContactRow icon={<Mail />} label="Email" value={person.email} href={links.email} />
        <ContactRow icon={<GitBranch />} label="GitLab" value={person.gitlabUsername} href={links.gitlab} />
        <ContactRow icon={<SquareKanban />} label="Jira" value={person.jiraAccountId} href={links.jira} />
      </dl>
    </>
  )
}

/**
 * The Slack DM and Email buttons, always Slack first in `primary` and Email in outline. `fill` stretches the first one
 * across a contact card; `size` is `xs` on a People view card. A missing one is left out, or with `keepPlaces` (the
 * People view, so the buttons line up from card to card) shown greyed out and inert, saying what is missing.
 */
export function ContactActions({
  person,
  size = 'sm',
  fill,
  keepPlaces,
}: {
  person: Person
  size?: 'sm' | 'xs'
  fill?: boolean
  keepPlaces?: boolean
}) {
  const links = usePersonLinks(person)
  if (!links.slack && !links.email && !keepPlaces) return null
  const slack = (
    <>
      <MessageCircle /> Slack DM
    </>
  )
  const email = (
    <>
      <Mail /> Email
    </>
  )
  return (
    <div className="flex shrink-0 gap-1.5">
      {links.slack ? (
        <a href={links.slack} {...newTab(links.slack)} className={cn(buttonVariants({ size }), fill && 'flex-1')}>
          {slack}
        </a>
      ) : (
        keepPlaces && (
          <Missing size={size} variant="default" title="No Slack handle or ID yet">
            {slack}
          </Missing>
        )
      )}
      {links.email ? (
        <a href={links.email} className={cn(buttonVariants({ size, variant: 'outline' }), fill && !links.slack && 'flex-1')}>
          {email}
        </a>
      ) : (
        keepPlaces && (
          <Missing size={size} variant="outline" title="No email yet">
            {email}
          </Missing>
        )
      )}
    </div>
  )
}

/** A contact button in its place, greyed out and inert, for a way to reach the Person that isn't known yet. */
function Missing({
  size,
  variant,
  title,
  children,
}: {
  size: 'sm' | 'xs'
  variant: 'default' | 'outline'
  title: string
  children: ReactNode
}) {
  // The title sits on a wrapper: the button look itself takes no pointer, so it has no hover state.
  return (
    <span aria-hidden title={title} className="flex">
      <span className={cn(buttonVariants({ size, variant }), 'pointer-events-none opacity-35')}>{children}</span>
    </span>
  )
}

/** Web links open in a new tab; an app link (`slack://`, `mailto:`) opens in place, leaving no empty tab behind. */
const newTab = (href: string) => (/^https?:/.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((word) => word[0] ?? '')
    .join('')
    .slice(0, 2)
    .toUpperCase()

/** The round initials before a Person's name. */
export function PersonAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn('bg-primary/15 text-primary grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold', className)}
    >
      {initials(name)}
    </span>
  )
}

/** A card's heading: initials, name and `@id`, and "Incomplete" for a Stub Person. */
export function PersonHeading({ name, id, stub }: { name: string; id: string; stub?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <PersonAvatar name={name} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="text-muted-foreground truncate text-[11px]">{mentionToken(id)}</p>
      </div>
      {stub && <PersonPill>Incomplete</PersonPill>}
    </div>
  )
}

/** A muted outline pill after a Person's name: "Incomplete" for a Stub Person, "Ignored" in the People view. */
export function PersonPill({ children, className }: { children: ReactNode; className?: string }) {
  return <span className={cn('text-muted-foreground shrink-0 rounded-full border px-1.5 py-px text-[11px]', className)}>{children}</span>
}

function ContactRow({ icon, label, value, href }: { icon: ReactNode; label: string; value?: string; href?: string }) {
  if (!value) return null
  return (
    <div className="flex h-6 min-w-0 items-center gap-2 text-xs">
      <dt className="text-muted-foreground flex w-16 shrink-0 items-center gap-1.5 [&_svg]:size-3">
        {icon}
        {label}
      </dt>
      <dd className="min-w-0 flex-1 truncate">
        {href ? (
          <a href={href} {...newTab(href)} className={cn('hover:text-primary rounded underline-offset-2 hover:underline', focusRing)}>
            {value}
          </a>
        ) : (
          value
        )}
      </dd>
      <CopyButton value={value} label={label} />
    </div>
  )
}

/**
 * Copies a value. Once copied it shows a check for a moment and a 2-second toast naming what was copied, the value
 * under it. If the browser refuses, nothing changes.
 */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      aria-label={copied ? `${label} copied` : `Copy ${label}`}
      title={copied ? 'Copied' : `Copy ${label}`}
      onClick={(event) => {
        event.stopPropagation()
        void navigator.clipboard?.writeText(value).then(
          () => {
            setCopied(true)
            toast(`${label} copied`, { description: value, duration: 2000 })
            setTimeout(() => setCopied(false), 1500)
          },
          () => {},
        )
      }}
      className={cn('text-muted-foreground hover:text-foreground shrink-0 rounded p-0.5', focusRing, className)}
    >
      {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
    </button>
  )
}
