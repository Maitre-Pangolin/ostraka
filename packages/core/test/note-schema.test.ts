import { describe, expect, it } from 'vitest'
import { parseNotesView } from '../src/note-schema.ts'

describe('parseNotesView', () => {
  it('keeps the open Note and the order, leaving out defaults', () => {
    expect(parseNotesView({ note: 'k3f9x', sort: 'created' })).toEqual({ note: 'k3f9x', sort: 'created' })
    expect(parseNotesView({ sort: 'edited', note: '' })).toEqual({})
    expect(parseNotesView({ note: 42, sort: 'title', ideas: true })).toEqual({})
  })

  it('keeps the search text as typed, leaving out a blank one', () => {
    expect(parseNotesView({ note: 'k3f9x', q: 'kafka ' })).toEqual({ note: 'k3f9x', q: 'kafka ' })
    expect(parseNotesView({ q: ' ' })).toEqual({})
    expect(parseNotesView({ q: 3 })).toEqual({})
  })
})
