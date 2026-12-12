// Atlassian Document Format (Jira's descriptions and comments), rendered read-only. Unknown nodes show their text;
// attachments show as a muted placeholder, since the app has no access to them. Only web links are links.
import type { ReactNode } from 'react'
import { cn } from '../lib/utils' // Relative, so the root test run resolves it.

type AdfNode = {
  type: string
  text?: string
  content?: AdfNode[]
  attrs?: Record<string, unknown>
  marks?: { type: string; attrs?: Record<string, unknown> }[]
}

const isNode = (value: unknown): value is AdfNode =>
  typeof value === 'object' && value !== null && typeof (value as AdfNode).type === 'string'
const webUrl = (value: unknown) => (typeof value === 'string' && /^https?:\/\//.test(value) ? value : undefined)
const attr = (node: AdfNode, name: string) => node.attrs?.[name]
const LINK = 'text-primary underline-offset-2 hover:underline'

function marked(node: AdfNode, key: number): ReactNode {
  let out: ReactNode = node.text ?? ''
  for (const mark of node.marks ?? []) {
    if (mark.type === 'strong') out = <strong>{out}</strong>
    else if (mark.type === 'em') out = <em>{out}</em>
    else if (mark.type === 'strike') out = <s>{out}</s>
    else if (mark.type === 'underline') out = <u>{out}</u>
    else if (mark.type === 'code') out = <code className="bg-muted rounded px-1 font-mono text-[0.85em]">{out}</code>
    else if (mark.type === 'link' && webUrl(mark.attrs?.href)) {
      out = (
        <a href={webUrl(mark.attrs?.href)} target="_blank" rel="noreferrer" className={LINK}>
          {out}
        </a>
      )
    }
  }
  return <span key={key}>{out}</span>
}

function children(node: AdfNode): ReactNode {
  return (node.content ?? []).map((child, index) => render(child, index))
}

function render(node: AdfNode, key: number): ReactNode {
  switch (node.type) {
    case 'doc':
      return <div key={key}>{children(node)}</div>
    case 'paragraph':
      return <p key={key}>{children(node)}</p>
    case 'text':
      return marked(node, key)
    case 'hardBreak':
      return <br key={key} />
    case 'heading': {
      const level = Number(attr(node, 'level') ?? 3)
      return (
        <p
          key={key}
          role="heading"
          aria-level={Math.min(6, Math.max(3, level + 1))}
          className={cn('font-semibold', level <= 2 ? 'mt-1 text-sm' : 'text-[0.8rem]')}
        >
          {children(node)}
        </p>
      )
    }
    case 'bulletList':
      return (
        <ul key={key} className="list-disc pl-5">
          {children(node)}
        </ul>
      )
    case 'orderedList':
      return (
        <ol key={key} start={Number(attr(node, 'order') ?? 1)} className="list-decimal pl-5">
          {children(node)}
        </ol>
      )
    case 'taskList':
      return (
        <ul key={key} className="pl-1">
          {children(node)}
        </ul>
      )
    case 'listItem':
      return <li key={key}>{children(node)}</li>
    case 'taskItem':
      return (
        <li key={key} className="flex gap-1.5">
          <span aria-hidden>{attr(node, 'state') === 'DONE' ? '☑' : '☐'}</span>
          <span>{children(node)}</span>
        </li>
      )
    case 'codeBlock':
      return (
        <pre key={key} className="bg-muted overflow-x-auto rounded-md p-2 font-mono text-xs">
          {(node.content ?? []).map((child) => child.text ?? '').join('')}
        </pre>
      )
    case 'blockquote':
      return (
        <blockquote key={key} className="text-muted-foreground border-l-2 pl-3">
          {children(node)}
        </blockquote>
      )
    case 'panel':
    case 'expand':
    case 'nestedExpand':
      return (
        <div key={key} className="bg-muted/50 rounded-md border px-2.5 py-1.5">
          {typeof attr(node, 'title') === 'string' && <p className="font-medium">{String(attr(node, 'title'))}</p>}
          {children(node)}
        </div>
      )
    case 'rule':
      return <hr key={key} className="my-1" />
    case 'mention':
      return (
        <span key={key} className="text-primary">
          {String(attr(node, 'text') ?? '@someone')}
        </span>
      )
    case 'emoji':
      return <span key={key}>{String(attr(node, 'text') ?? attr(node, 'shortName') ?? '')}</span>
    case 'status':
      return (
        <span key={key} className="bg-muted rounded px-1 text-[0.7rem] font-semibold uppercase">
          {String(attr(node, 'text') ?? '')}
        </span>
      )
    case 'date': {
      const stamp = Number(attr(node, 'timestamp'))
      return <span key={key}>{Number.isFinite(stamp) ? new Date(stamp).toLocaleDateString() : ''}</span>
    }
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard': {
      const url = webUrl(attr(node, 'url'))
      return url ? (
        <a key={key} href={url} target="_blank" rel="noreferrer" className={cn(LINK, 'break-all')}>
          {url}
        </a>
      ) : null
    }
    case 'mediaSingle':
    case 'mediaGroup':
    case 'media':
      return (
        <p key={key} className="text-muted-foreground text-xs italic">
          An attachment, shown in Jira.
        </p>
      )
    case 'table':
      return (
        <div key={key} className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <tbody>{children(node)}</tbody>
          </table>
        </div>
      )
    case 'tableRow':
      return <tr key={key}>{children(node)}</tr>
    case 'tableHeader':
      return (
        <th key={key} className="bg-muted border px-1.5 py-1 text-left align-top font-semibold">
          {children(node)}
        </th>
      )
    case 'tableCell':
      return (
        <td key={key} className="border px-1.5 py-1 align-top">
          {children(node)}
        </td>
      )
    default:
      return node.content ? <div key={key}>{children(node)}</div> : node.text ? marked(node, key) : null
  }
}

/** A Jira document, read-only; nothing for a value that isn't one. */
export function AdfView({ doc, className }: { doc: unknown; className?: string }) {
  if (!isNode(doc)) return null
  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 text-sm leading-relaxed wrap-anywhere [&_li>p]:my-0 [&>div]:flex [&>div]:flex-col [&>div]:gap-1.5',
        className,
      )}
    >
      {render(doc, 0)}
    </div>
  )
}
