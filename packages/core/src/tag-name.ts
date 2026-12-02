// A Tag's name and a list of Tags, shared by every kind that carries Tags. Imports only zod, so the web app can
// share them.
import { z } from 'zod'

/** Flat, lowercase and hyphenated. */
export const TagNameSchema = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Tags are lowercase and hyphenated')

/** Tags in alphabetical order, the one order they are shown and written in. */
export const sortTags = (tags: readonly string[]): string[] => tags.toSorted()

/** An item's Tags: sorted as they are read and as they are given, so every view shows them alphabetically. */
export const TagListSchema = z.array(TagNameSchema).transform(sortTags)
