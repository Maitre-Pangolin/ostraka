// Jira's descriptions and comments are Atlassian Document Format, shown read-only: blocks and marks as HTML, only web
// links as links, attachments as a placeholder, and unknown nodes as their text.
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { AdfView } from '../src/lead/adf.tsx'

const doc = (...content: object[]) => ({ type: 'doc', version: 1, content })
const text = (value: string, ...marks: object[]) => ({ type: 'text', text: value, ...(marks.length && { marks }) })
const link = (href: string) => text('docs', { type: 'link', attrs: { href } })
const paragraph = (...content: object[]) => ({ type: 'paragraph', content })
const body = (node: unknown) => renderToStaticMarkup(<AdfView doc={node} />).replace(/^<div class="[^"]*"><div>|<\/div><\/div>$/g, '')

describe('AdfView', () => {
  it('renders paragraphs, marks, line breaks and lists', () => {
    expect(
      body(
        doc(
          paragraph(
            text('Ship '),
            text('it', { type: 'strong' }),
            { type: 'hardBreak' },
            text('now', { type: 'em' }),
            text(' x', { type: 'code' }),
          ),
          { type: 'bulletList', content: [{ type: 'listItem', content: [paragraph(text('one'))] }] },
          { type: 'orderedList', attrs: { order: 3 }, content: [{ type: 'listItem', content: [paragraph(text('three'))] }] },
        ),
      ),
    ).toBe(
      '<p><span>Ship </span><span><strong>it</strong></span><br/><span><em>now</em></span><span><code class="bg-muted rounded px-1 font-mono text-[0.85em]"> x</code></span></p>' +
        '<ul class="list-disc pl-5"><li><p><span>one</span></p></li></ul><ol start="3" class="list-decimal pl-5"><li><p><span>three</span></p></li></ol>',
    )
  })

  it('links only web URLs, in a new tab', () => {
    expect(body(doc(paragraph(link('https://example.com'))))).toContain('<a href="https://example.com" target="_blank" rel="noreferrer"')
    expect(body(doc(paragraph(link('javascript:alert(1)'))))).toBe('<p><span>docs</span></p>')
  })

  it('shows mentions by name, attachments as a placeholder, and the text of nodes it does not know', () => {
    const html = body(
      doc(
        paragraph({ type: 'mention', attrs: { id: 'acc-1', text: '@Ana Ruiz' } }),
        { type: 'mediaSingle', content: [{ type: 'media', attrs: { id: 'x' } }] },
        { type: 'somethingNew', content: [paragraph(text('still here'))] },
      ),
    )
    expect(html).toContain('@Ana Ruiz')
    expect(html).toContain('An attachment, shown in Jira.')
    expect(html).toContain('still here')
  })

  it('renders nothing for a value that is not a document', () => {
    expect(renderToStaticMarkup(<AdfView doc={null} />)).toBe('')
    expect(renderToStaticMarkup(<AdfView doc="plain" />)).toBe('')
  })
})
