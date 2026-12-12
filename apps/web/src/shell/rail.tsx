import { Link } from '@tanstack/react-router'
import {
  CalendarDays,
  CheckSquare,
  Moon,
  Network,
  NotebookText,
  Settings,
  Shapes,
  Sun,
  Tags,
  UsersRound,
  type LucideIcon,
} from 'lucide-react'
import type { ReactElement } from 'react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAppearance } from './appearance'
import { Logo } from './logo'

const SECTIONS = [
  { to: '/todos', icon: CheckSquare, label: 'Todos' },
  { to: '/notes', icon: NotebookText, label: 'Notes' },
  { to: '/devlogs', icon: CalendarDays, label: 'Dev logs' },
  { to: '/sketches', icon: Shapes, label: 'Sketches' },
  { to: '/lead', icon: Network, label: 'Lead' },
] as const

const ITEM =
  'grid size-9 place-items-center rounded-lg text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[status=active]:bg-background data-[status=active]:text-primary data-[status=active]:shadow-xs data-[status=active]:ring-1 data-[status=active]:ring-border'

function RailItem({ label, icon: Icon, render }: { label: string; icon: LucideIcon; render: ReactElement }) {
  return (
    <Tooltip>
      <TooltipTrigger render={render} aria-label={label} className={ITEM}>
        <Icon className="size-4" />
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  )
}

/** The left rail: sections on top; theme, Tags, People and Settings at the bottom. */
export function Rail() {
  const { theme, setTheme } = useAppearance()
  return (
    <nav aria-label="Sections" className="bg-muted/40 flex w-12 shrink-0 flex-col items-center gap-1 border-r py-2">
      <Logo className="mb-2 size-7 shrink-0" />
      {SECTIONS.map(({ to, icon, label }) => (
        <RailItem key={to} label={label} icon={icon} render={<Link to={to} />} />
      ))}
      <span className="flex-1" />
      <RailItem
        label={theme === 'dark' ? 'Dark (switch to light)' : 'Light (switch to dark)'}
        icon={theme === 'dark' ? Moon : Sun}
        render={<button type="button" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} />}
      />
      <RailItem label="Tags" icon={Tags} render={<Link to="/tags" />} />
      <RailItem label="People" icon={UsersRound} render={<Link to="/people" />} />
      <RailItem label="Settings" icon={Settings} render={<Link to="/settings" />} />
    </nav>
  )
}
