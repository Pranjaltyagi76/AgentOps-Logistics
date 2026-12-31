import { Activity, LogOut, Moon, Settings, Sun, UserRound } from 'lucide-react'
import { Link } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { Badge } from '@/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { formatDateTime } from '@/lib/format'
import { setPreference } from '@/lib/preferences'
import { useTheme } from '@/lib/theme'

import { useSignOut } from './useSignOut'

export function RoleBadge({ role }: { role: 'owner' | 'viewer' }) {
  return <Badge variant={role === 'owner' ? 'info' : 'neutral'}>{role === 'owner' ? 'Owner' : 'Demo viewer'}</Badge>
}

export function UserMenu() {
  const { session } = useAuth()
  const signOut = useSignOut()
  const theme = useTheme()
  if (!session) return null
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Account menu"
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-xs font-semibold text-secondary-foreground uppercase ring-1 ring-border transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/60 data-open:bg-accent"
      >
        {session.email ? session.email.charAt(0) : <UserRound className="size-4" aria-hidden />}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <div className="flex flex-col items-start gap-1.5 px-2 py-2">
          <RoleBadge role={session.role} />
          <p className="w-full truncate font-medium">{session.email ?? 'Public demo session'}</p>
          <p className="text-xs text-muted-foreground">
            {session.role === 'viewer' ? 'Can run rule-based agents; cannot edit. ' : ''}
            Signed in until {formatDateTime(session.expiresAt)}
          </p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild><Link to="/settings"><Settings aria-hidden /> Settings</Link></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/status"><Activity aria-hidden /> System status</Link></DropdownMenuItem>
        <DropdownMenuItem onSelect={() => setPreference('theme', theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun aria-hidden /> : <Moon aria-hidden />} Use {theme === 'dark' ? 'light' : 'dark'} theme
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={signOut}><LogOut aria-hidden /> Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
