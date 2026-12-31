import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, CircleDashed, KeyRound, LogOut, RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'

import { useAuth } from '@/app/auth/context'
import { RoleBadge } from '@/app/layout/UserMenu'
import { useSignOut } from '@/app/layout/useSignOut'
import { MeterBar } from '@/components/data-display'
import { Segmented } from '@/components/ScopeControls'
import { ErrorState } from '@/components/states'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { PERIODS } from '@/features/dashboard/api'
import { api } from '@/lib/api'
import type { components } from '@/lib/api-schema'
import { formatDateTime, humanize } from '@/lib/format'
import { resetPreferences, usePreference, type PreferenceValue } from '@/lib/preferences'
import { toast } from '@/lib/toast'

/** Generated from the API schema (npm run gen:api). */
export type SettingsStatus = components['schemas']['SettingsStatusOut']

const LIMIT_LABELS: Record<string, string> = {
  concurrent_runs: 'Rule-based runs at once',
  concurrent_llm_runs: 'Language-model runs at once',
  queued_runs: 'Queued and running, in total',
  run_launches_per_minute: 'Launches per minute',
  request_body_bytes: 'Largest request',
}

function Row({ label, note, children }: { label: string; note?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b py-3 first:pt-0 last:border-0 last:pb-0">
      <div className="min-w-0">
        <p className="font-medium">{label}</p>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
      </div>
      {children}
    </div>
  )
}

function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="flex flex-col text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between gap-4 border-b py-2 first:pt-0 last:border-0 last:pb-0">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

const Mono = ({ children }: { children: ReactNode }) => <span className="font-mono text-xs">{children}</span>

function Preferences() {
  const [theme, setTheme] = usePreference('theme')
  const [sidebar, setSidebar] = usePreference('sidebar')
  const [days, setDays] = usePreference('overviewDays')
  const [visitors, setVisitors] = usePreference('overviewVisitors')
  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-3">
        <div>
          <CardTitle>Preferences</CardTitle>
          <CardDescription>Saved in this browser as soon as you choose. They change nothing for anyone else.</CardDescription>
        </div>
        <Button size="sm" variant="ghost" onClick={() => { resetPreferences(); toast.success('Preferences reset') }}><RotateCcw aria-hidden /> Reset</Button>
      </CardHeader>
      <CardContent className="text-sm">
        <Row label="Theme" note="System follows your device.">
          <Segmented label="Theme" value={theme} onChange={setTheme} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} />
        </Row>
        <Row label="Sidebar" note="On wide screens.">
          <Segmented label="Sidebar" value={sidebar} onChange={setSidebar} options={[{ value: 'expanded', label: 'Expanded' }, { value: 'collapsed', label: 'Collapsed' }]} />
        </Row>
        <Row label="Overview period" note="What the Overview page opens with.">
          <Segmented label="Overview period" value={days} onChange={setDays} options={PERIODS.map((p) => ({ value: String(p.days) as PreferenceValue<'overviewDays'>, label: p.label }))} />
        </Row>
        <Row label="Visitor runs on Overview" note="Runs started by demo viewers.">
          <Segmented label="Visitor runs on Overview" value={visitors} onChange={setVisitors} options={[{ value: '0', label: 'Leave out' }, { value: '1', label: 'Include' }]} />
        </Row>
      </CardContent>
    </Card>
  )
}

function Account() {
  const { session } = useAuth()
  const signOut = useSignOut()
  if (!session) return null
  const owner = session.role === 'owner'
  return (
    <Card>
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <CardDescription>{owner ? 'You can run every agent and change everything.' : 'You can look at everything and run the rule-based agents. Only the owner can make changes.'}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <Facts rows={[
          ['Signed in as', <span key="a" className="wrap-anywhere">{session.email ?? 'Public demo session'}</span>],
          ['Role', <RoleBadge key="r" role={session.role} />],
          ['Signed in until', formatDateTime(session.expiresAt)],
        ]} />
        <Button size="sm" variant="outline" className="self-start" onClick={signOut}><LogOut aria-hidden /> Sign out</Button>
      </CardContent>
    </Card>
  )
}

function DailyLimit({ label, used, limit }: { label: string; used: number | undefined; limit: number }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <div className="flex justify-between gap-3">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums">{used === undefined ? limit : `${used} of ${limit} used today`}</span>
      </div>
      {used === undefined ? null : <MeterBar value={used} max={limit} label={`${label}: ${used} of ${limit} used`} />}
    </div>
  )
}

function Server({ s }: { s: SettingsStatus }) {
  const { llm_runs_per_day, judge_calls_per_day, ...other } = s.limits
  const used = s.usage_today
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Gemini</CardTitle>
            <CardDescription>The language model that agents can use.</CardDescription>
          </div>
          {s.gemini.configured
            ? <Badge variant="success"><KeyRound aria-hidden /> Key configured</Badge>
            : <Badge variant="outline"><KeyRound aria-hidden /> No key</Badge>}
        </CardHeader>
        <CardContent>
          <Facts rows={[
            ['Model', <Mono key="m">{s.gemini.model}</Mono>],
            ['Thinking', humanize(s.gemini.thinking_level)],
            ['Requests per minute', s.gemini.requests_per_minute],
            ['Request timeout', `${s.gemini.request_timeout_s} s`],
          ]} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Language-model judge</CardTitle>
            <CardDescription>A second opinion on replies. It never changes a verdict.</CardDescription>
          </div>
          {s.judge.enabled
            ? <Badge variant="success"><CheckCircle2 aria-hidden /> On</Badge>
            : <Badge variant="outline"><CircleDashed aria-hidden /> Off</Badge>}
        </CardHeader>
        <CardContent>
          <Facts rows={[
            ['Model', <Mono key="m">{s.judge.model}</Mono>],
            ['Prompt', <Mono key="p">{s.judge.prompt_version}</Mono>],
            ['Who can use it', 'Owner, one run at a time'],
          ]} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Limits</CardTitle>
          <CardDescription>They keep the app within its free hosting and model quotas.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col gap-3">
            <DailyLimit label="Language-model runs per day" used={used?.llm_runs} limit={llm_runs_per_day} />
            <DailyLimit label="Judge calls per day" used={used?.judge_calls} limit={judge_calls_per_day} />
            <p className="text-xs text-muted-foreground">{used ? 'Resets at 00:00 UTC.' : 'Only the owner sees how much is used.'}</p>
          </div>
          <Facts rows={Object.entries(other).map(([k, v]) => [LIMIT_LABELS[k] ?? humanize(k), k === 'request_body_bytes' ? `${v / 1_000_000} MB` : v])} />
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Versions</CardTitle>
          <CardDescription>Recorded with every result, so it can be reproduced.</CardDescription>
        </CardHeader>
        <CardContent>
          <Facts rows={[
            ['App', `${s.app_version} (${s.environment})`],
            ...Object.entries(s.versions).map(([k, v]): [string, ReactNode] => [humanize(k), <Mono key={k}>{v}</Mono>]),
          ]} />
        </CardContent>
      </Card>
    </div>
  )
}

/** Your own choices for this browser, and a read-only view of the server. Keys are never shown. */
export function SettingsPage() {
  const status = useQuery({
    queryKey: ['settings', 'status'],
    queryFn: async () => (await api.get<SettingsStatus>('/settings/status')).data,
  })
  return (
    <div className="flex flex-col gap-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">How the app looks for you, and how the server is set up.</p>
      </header>
      <div className="grid items-start gap-4 lg:grid-cols-[3fr_2fr]">
        <Preferences />
        <Account />
      </div>
      <section className="flex flex-col gap-4" aria-labelledby="server">
        <div>
          <h2 id="server" className="text-lg font-semibold">Server</h2>
          <p className="text-sm text-muted-foreground">Read-only. These come from the server&apos;s environment variables and are changed there.</p>
        </div>
        {status.isPending ? (
          <div role="status" aria-label="Loading server settings" className="grid gap-4 lg:grid-cols-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-52 rounded-xl" />)}
          </div>
        ) : status.isError ? (
          <ErrorState error={status.error} what="server settings" onRetry={() => void status.refetch()} retrying={status.isFetching} />
        ) : <Server s={status.data} />}
      </section>
    </div>
  )
}
