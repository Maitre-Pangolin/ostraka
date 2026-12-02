// Theme (light/dark), defaulting to light. Kept in browser storage per viewer and applied to <html> as `.dark`.
// Spacing is compact only; a density left in storage by older builds is ignored and dropped on the next save.

export type Theme = 'light' | 'dark'
export type Appearance = { theme: Theme }

const KEY = 'ostraka.appearance'
const DEFAULTS: Appearance = { theme: 'light' }

export function loadAppearance(): Appearance {
  try {
    const stored = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Appearance>
    return { theme: stored.theme === 'dark' ? 'dark' : DEFAULTS.theme }
  } catch {
    return DEFAULTS
  }
}

export function saveAppearance(appearance: Appearance) {
  try {
    localStorage.setItem(KEY, JSON.stringify(appearance))
  } catch {
    // Storage unavailable (private window): the choice lasts for this session only.
  }
}

export function applyAppearance({ theme }: Appearance) {
  document.documentElement.classList.toggle('dark', theme === 'dark')
}
