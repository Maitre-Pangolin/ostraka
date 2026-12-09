// PROTOTYPE (#65), throwaway: the side panel both tabs share. Description read-only, comments, a plain-text comment
// box, and the editable fields. Edits change the in-memory store only.
import { Check, ChevronRight, Copy, ExternalLink, X } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import { AssigneePicker, MrChip, PriorityPicker, StatusPicker, TypeIcon } from './bits'
import { buildTree, jiraUrl, person, useLeadStore } from './data'

/** Just enough Markdown for the made-up descriptions: headings, bullets, bold. Jira's ADF would render here. */
function Description({ text }: { text: string }) {
  const bold = (line: string) =>
    line.split(/(\*\*[^*]+\*\*)/).map((part, i) => (part.startsWith('**') ? <strong key={i}>{part.slice(2, -2)}</strong> : part))
  const blocks: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length) blocks.push(<ul key={blocks.length} className="list-disc pl-5">{bullets.map((b, i) => <li key={i}>{bold(b)}</li>)}</ul>)
    bullets = []
  }
  for (const line of text.split('\n')) {
    if (line.startsWith('- ')) {
      bullets.push(line.slice(2))
      continue
    }
    flush()
    if (line.startsWith('## ')) blocks.push(<h3 key={blocks.length} className="mt-2 text-sm font-semibold">{line.slice(3)}</h3>)
    else if (line.trim()) blocks.push(<p key={blocks.length}>{bold(line)}</p>)
  }
  flush()
  return <div className="flex flex-col gap-1.5 text-sm leading-relaxed">{blocks}</div>
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground py-1 text-xs">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </>
  )
}

export function SidePanel({ issueKey, onOpen, onClose }: { issueKey: string; onOpen: (key: string) => void; onClose: () => void }) {
  const { issues, comment } = useLeadStore()
  const tree = useMemo(() => buildTree(issues), [issues])
  const issue = tree.byKey.get(issueKey)
  const [draft, setDraft] = useState('')
  const [copied, setCopied] = useState(false)
  if (!issue || issue.virtual) return null
  const post = () => {
    if (!draft.trim()) return
    comment(issue.key, draft.trim())
    setDraft('')
  }
  return (
    <aside aria-label={`${issue.key} details`} className="bg-background flex h-full min-w-0 flex-col">
      <header className="flex items-center gap-1 border-b px-3 py-1.5">
        <nav aria-label="Parents" className="@container/crumbs flex min-w-0 flex-1 items-center gap-1 text-xs whitespace-nowrap">
          {tree.ancestors(issue.key).filter((a) => !a.virtual).map((a) => (
            <span key={a.key} className="flex min-w-0 shrink items-center gap-1">
              <button
                type="button"
                className="hover:text-foreground text-muted-foreground flex min-w-0 items-center gap-1 overflow-hidden rounded px-0.5 hover:underline"
                title={`${a.key} · ${a.summary}`}
                onClick={() => onOpen(a.key)}
              >
                <TypeIcon issue={a} />
                {/* Narrow panel: parents are icons only, their key and title in the tooltip. */}
                <span className="hidden truncate @[16rem]/crumbs:inline">{a.key}</span>
              </button>
              <ChevronRight className="text-muted-foreground size-3 shrink-0" />
            </span>
          ))}
          <span className="flex shrink-0 items-center gap-1 font-medium">
            <TypeIcon issue={issue} />
            {issue.key}
          </span>
        </nav>
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Copy link"
          title="Copy link"
          onClick={() => {
            void navigator.clipboard?.writeText(jiraUrl(issue.key))
            setCopied(true)
            setTimeout(() => setCopied(false), 1200)
          }}
        >
          {copied ? <Check /> : <Copy />}
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Open in Jira" title="Open in Jira" nativeButton={false} render={<a href={jiraUrl(issue.key)} target="_blank" rel="noreferrer" />}>
          <ExternalLink />
        </Button>
        <Button variant="ghost" size="icon-xs" aria-label="Close" title="Close" onClick={onClose}>
          <X />
        </Button>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3">
        <h2 className="text-base leading-snug font-semibold">{issue.summary}</h2>
        <dl className="grid grid-cols-[6rem_1fr] items-center gap-x-2 gap-y-0.5 text-sm">
          <Field label="Status">
            <StatusPicker issue={issue} />
          </Field>
          <Field label="Assignee">
            <AssigneePicker issue={issue} showName />
          </Field>
          <Field label="Priority">
            <PriorityPicker issue={issue} showName />
          </Field>
          <Field label="Merge requests">
            {issue.mrs.length ? (
              <ul className="flex flex-col gap-1 px-1 py-0.5">
                {issue.mrs.map((mr) => (
                  <li key={mr.ref} className="flex min-w-0 items-center gap-1.5">
                    <MrChip mr={mr} />
                    <span className="text-muted-foreground truncate text-xs" title={mr.ref}>
                      {mr.ref.slice(0, mr.ref.indexOf('!'))}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <span className="text-muted-foreground px-1">None linked</span>
            )}
          </Field>
          <Field label="Sprint">
            <span className={cn('px-1', !issue.sprint && 'text-muted-foreground')}>{issue.sprint ?? 'Backlog'}</span>
          </Field>
        </dl>
        <section>
          <h3 className="text-muted-foreground mb-1 text-xs font-medium">Description</h3>
          <Description text={issue.description} />
        </section>
        <section className="flex flex-col gap-2">
          <h3 className="text-muted-foreground text-xs font-medium">Comments · {issue.comments.length}</h3>
          {issue.comments.map((c, i) => (
            <div key={i} className="bg-muted/50 rounded-lg px-2.5 py-1.5 text-sm">
              <p className="text-muted-foreground text-xs">
                {person(c.author)?.name ?? c.author} · {new Date(c.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}
              </p>
              <p className="whitespace-pre-wrap">{c.body}</p>
            </div>
          ))}
          <Textarea
            value={draft}
            placeholder="Add a comment… (⌘↵ posts)"
            className="min-h-16 text-sm"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) post()
            }}
          />
          <Button size="sm" className="self-end" disabled={!draft.trim()} onClick={post}>
            Comment
          </Button>
        </section>
      </div>
    </aside>
  )
}
