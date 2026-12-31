import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef, useState } from 'react'
import { Link, Outlet, useLocation, useNavigationType } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

import { BackendWakingBanner } from './BackendWakingBanner'
import { Brand } from './Brand'
import { Breadcrumbs } from './Breadcrumbs'
import { CommandPalette } from './CommandPalette'
import { HealthIndicator } from './HealthIndicator'
import { findNav, NAV_GROUPS } from './nav'
import { RoleBadge, UserMenu } from './UserMenu'
import { useSignOut } from './useSignOut'

const FOCUS = 'outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/60'

function NavLinks({ compact = false, onNavigate }: { compact?: boolean; onNavigate?: () => void }) {
  const { pathname } = useLocation()
  const current = findNav(pathname)?.item
  return (
    <nav aria-label="Main" className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-3 py-2">
      {NAV_GROUPS.map((group) => (
        <div key={group.label} role="group" aria-label={group.label} className="flex flex-col gap-0.5">
          {compact ? null : (
            <p aria-hidden className="px-2.5 pb-1 text-xs text-muted-foreground">{group.label}</p>
          )}
          {group.items.map((item) => {
            const active = item === current
            return (
              <Link
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                title={compact ? item.label : undefined}
                className={cn(
                  'flex h-8.5 items-center gap-2.5 rounded-lg px-2.5 text-sm transition-colors',
                  FOCUS,
                  compact && 'justify-center px-0',
                  active
                    ? 'bg-sidebar-accent font-medium text-sidebar-accent-foreground'
                    : 'hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
                )}
              >
                <item.icon className={cn('size-4 shrink-0', active ? 'text-info' : 'text-muted-foreground')} aria-hidden />
                <span className={cn('truncate', compact && 'sr-only')}>{item.label}</span>
              </Link>
            )
          })}
        </div>
      ))}
    </nav>
  )
}

const SIDEBAR_KEY = 'agentops.sidebar'

function readCollapsed(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY) === 'collapsed'
  } catch {
    return false
  }
}

function Sidebar() {
  const [collapsed, setCollapsed] = useState(readCollapsed)
  function toggle() {
    setCollapsed(!collapsed)
    try {
      window.localStorage.setItem(SIDEBAR_KEY, collapsed ? 'expanded' : 'collapsed')
    } catch {
      // Storage can be blocked; the choice then lasts until the page reloads.
    }
  }
  const Icon = collapsed ? PanelLeftOpen : PanelLeftClose
  const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar'
  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-svh shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground md:flex',
        collapsed ? 'w-15' : 'w-60',
      )}
    >
      <Link to="/dashboard" className={cn('m-2 flex h-12 items-center rounded-lg px-2', FOCUS, collapsed && 'justify-center px-0')}>
        <Brand compact={collapsed} />
      </Link>
      <NavLinks compact={collapsed} />
      <div className="border-t border-sidebar-border p-3">
        <button
          type="button"
          onClick={toggle}
          title={collapsed ? label : undefined}
          className={cn(
            'flex h-8 w-full items-center gap-2.5 rounded-lg px-2.5 text-sm text-muted-foreground transition-colors hover:bg-sidebar-accent/60 hover:text-sidebar-accent-foreground',
            FOCUS,
            collapsed && 'justify-center px-0',
          )}
        >
          <Icon className="size-4 shrink-0" aria-hidden />
          <span className={cn(collapsed && 'sr-only')}>{label}</span>
        </button>
      </div>
    </aside>
  )
}

/** Below the md breakpoint (768 px) the sidebar is a slide-over menu opened from the top bar. */
function MobileMenu() {
  // The menu is open only on the page it was opened on, so any navigation closes it.
  const { pathname } = useLocation()
  const { session } = useAuth()
  const signOut = useSignOut()
  const [openOn, setOpenOn] = useState<string | null>(null)
  const close = () => setOpenOn(null)
  return (
    <Dialog.Root open={openOn === pathname} onOpenChange={(open) => setOpenOn(open ? pathname : null)}>
      <Dialog.Trigger asChild>
        <Button variant="ghost" size="icon" aria-label="Open menu" className="-ml-1.5 md:hidden">
          <Menu aria-hidden />
        </Button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/60 data-open:animate-in data-open:fade-in-0 md:hidden" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground shadow-overlay outline-none data-open:animate-in data-open:slide-in-from-left md:hidden"
        >
          <Dialog.Title className="sr-only">Menu</Dialog.Title>
          <div className="flex items-center justify-between gap-2 p-4 pb-2">
            <Brand />
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="Close menu"><X aria-hidden /></Button>
            </Dialog.Close>
          </div>
          <NavLinks onNavigate={close} />
          {session ? (
            <div className="flex items-center justify-between gap-2 border-t border-sidebar-border p-4">
              <RoleBadge role={session.role} />
              <Button variant="ghost" size="sm" onClick={signOut}><LogOut aria-hidden /> Sign out</Button>
            </div>
          ) : null}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

/** New pages open at the top; Back and Forward keep the browser's own position, #links their target. */
function useScrollToTop() {
  const { pathname, hash } = useLocation()
  const type = useNavigationType()
  const shown = useRef(pathname)
  useEffect(() => {
    // Only a page change counts, not a filter or #link on the same page.
    if (shown.current === pathname) return
    shown.current = pathname
    if (type !== 'POP' && !hash) document.documentElement.scrollTop = 0
  }, [pathname, hash, type])
}

export function AppShell() {
  useScrollToTop()
  return (
    <div className="flex min-h-svh app-canvas text-foreground">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur-md sm:px-6 md:px-8">
          <MobileMenu />
          <Breadcrumbs />
          <CommandPalette />
          <HealthIndicator />
          <UserMenu />
        </header>
        <BackendWakingBanner />
        <main id="main" tabIndex={-1} className="min-w-0 flex-1 p-4 outline-none sm:p-6 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
