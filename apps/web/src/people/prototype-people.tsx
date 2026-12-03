// PROTOTYPE (throwaway, People redesign): three layouts of the People view, switchable with `?variant=` and the
// floating bar. A: today's flat list. B: a bordered card per Person, fields edited in place, copy on hover. C: the
// same card reading like the contact card (links and copy always shown), with Edit to change the identities.
import { PrototypeSwitcher } from '@/lib/prototype-switcher'
import { usePrototypeVariant } from '@/lib/prototype-variant'
import { PeopleView } from './people-view'

const VARIANTS = [
  { key: 'A', name: 'Today (flat list)' },
  { key: 'B', name: 'Bordered cards, edit in place' },
  { key: 'C', name: 'Bordered cards, contact first' },
] as const

export function PrototypePeople() {
  const [variant, setVariant] = usePrototypeVariant('people', VARIANTS)
  return (
    <>
      <PeopleView variant={variant as 'A' | 'B' | 'C'} />
      <PrototypeSwitcher variants={VARIANTS} current={variant} onChange={setVariant} />
    </>
  )
}
