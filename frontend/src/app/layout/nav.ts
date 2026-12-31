import {
  Activity,
  Bot,
  ClipboardCheck,
  FileBarChart,
  FlaskConical,
  GitCompareArrows,
  LayoutDashboard,
  ListChecks,
  PlayCircle,
  Settings,
  TriangleAlert,
  type LucideIcon,
} from 'lucide-react'

export interface NavItem {
  label: string
  icon: LucideIcon
  to: string
  /** Other first path segments that belong to this item, e.g. /suite-runs/:id under Evaluations. */
  also?: string[]
  /** Extra words the search matches. */
  keywords?: string
}

export interface NavGroup {
  label: string
  items: NavItem[]
}

export const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Monitor',
    items: [
      { label: 'Overview', icon: LayoutDashboard, to: '/dashboard', keywords: 'dashboard kpi home trends' },
      { label: 'Runs', icon: PlayCircle, to: '/runs', keywords: 'traces executions' },
      { label: 'Failures', icon: TriangleAlert, to: '/failures', keywords: 'errors root cause analysis fixes diagnosis' },
    ],
  },
  {
    label: 'Evaluate',
    items: [
      { label: 'Evaluations', icon: ClipboardCheck, to: '/evaluations', also: ['suite-runs'], keywords: 'evaluate results history pass fail suite' },
      { label: 'Scenarios', icon: ListChecks, to: '/scenarios', keywords: 'test cases' },
      { label: 'Benchmarks', icon: FlaskConical, to: '/suites', keywords: 'suites ranking leaderboard best agent' },
      { label: 'Regressions', icon: GitCompareArrows, to: '/compare', keywords: 'compare baseline candidate worse' },
      { label: 'Reports', icon: FileBarChart, to: '/reports', keywords: 'export csv json pdf print' },
    ],
  },
  {
    label: 'Manage',
    items: [
      { label: 'Agents', icon: Bot, to: '/agents', keywords: 'versions configuration' },
      { label: 'Settings', icon: Settings, to: '/settings', keywords: 'limits gemini judge theme dark light preferences account' },
      { label: 'System status', icon: Activity, to: '/status', keywords: 'health database api' },
    ],
  },
]

/** The nav item a path belongs to, with its group; null for unknown pages. */
export function findNav(pathname: string): { group: NavGroup; item: NavItem } | null {
  const first = pathname.split('/')[1] ?? ''
  for (const group of NAV_GROUPS) {
    const item = group.items.find((i) => i.to === `/${first}` || i.also?.includes(first))
    if (item) return { group, item }
  }
  return null
}
