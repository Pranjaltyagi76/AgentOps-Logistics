import { Bot, FlaskConical, ListChecks, Loader2, PlayCircle, Plus, Search, type LucideIcon } from 'lucide-react'
import { Dialog } from 'radix-ui'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useNavigate } from 'react-router'

import { useAuth } from '@/app/auth/context'
import { useAgents } from '@/features/agents/api'
import { useSuiteRuns } from '@/features/benchmarks/api'
import { useRuns } from '@/features/runs/api'
import { useActiveScenarios } from '@/features/scenarios/api'
import { formatDateTime } from '@/lib/format'
import { cn } from '@/lib/utils'

import { NAV_GROUPS } from './nav'

interface Entry {
  id: string
  group: string
  label: string
  hint?: string
  keywords?: string
  icon: LucideIcon
  to: string
}

const MAX_PER_GROUP = 6
/** Shown before anything is typed; the rest appears once there is something to match. */
const INITIAL_GROUPS = new Set(['Actions', 'Pages', 'Latest runs'])
const INITIAL_RUNS = 4
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function useEntries() {
  const { isOwner } = useAuth()
  const agents = useAgents()
  const scenarios = useActiveScenarios()
  const runs = useRuns({})
  const suiteRuns = useSuiteRuns()

  const entries: Entry[] = [
    { id: 'new-run', group: 'Actions', label: 'New run', icon: Plus, to: '/runs/new', keywords: 'launch start evaluate' },
    ...(isOwner
      ? [
          { id: 'new-scenario', group: 'Actions', label: 'New scenario', icon: Plus, to: '/scenarios/new' },
          { id: 'new-agent', group: 'Actions', label: 'New agent', icon: Plus, to: '/agents/new' },
          { id: 'new-suite', group: 'Actions', label: 'New suite', icon: Plus, to: '/suites/new', keywords: 'benchmark' },
        ]
      : []),
    ...NAV_GROUPS.flatMap((g) => g.items).map((item) => ({
      id: `page-${item.to}`, group: 'Pages', label: item.label, icon: item.icon, to: item.to, keywords: item.keywords,
    })),
    ...(runs.data?.pages.flatMap((p) => p.items) ?? []).map((r) => ({
      id: `run-${r.id}`, group: 'Latest runs', label: r.scenario_key, icon: PlayCircle, to: `/runs/${r.id}`,
      hint: `${r.agent_name} v${r.agent_version} · ${formatDateTime(r.created_at)}`, keywords: `${r.id} ${r.verdict ?? r.status}`,
    })),
    ...(agents.data ?? []).map((a) => ({
      id: `agent-${a.id}`, group: 'Agents', label: `${a.name} v${a.version}`, icon: Bot, to: `/agents/${a.id}`,
      hint: a.model_id, keywords: a.provider,
    })),
    ...(scenarios.data ?? []).map((s) => ({
      id: `scenario-${s.id}`, group: 'Scenarios', label: s.title, icon: ListChecks, to: `/scenarios/${s.id}`,
      hint: s.scenario_key, keywords: s.category,
    })),
    ...(suiteRuns.data ?? []).map((r) => ({
      id: `suite-run-${r.id}`, group: 'Benchmark runs', label: `${r.agent_name} v${r.agent_version} on ${r.suite_name}`,
      icon: FlaskConical, to: `/suite-runs/${r.id}`, hint: formatDateTime(r.created_at), keywords: r.id,
    })),
  ]
  const queries = [agents, scenarios, runs, suiteRuns]
  return { entries, loading: queries.some((q) => q.isPending), failed: queries.some((q) => q.isError) }
}

function search(entries: Entry[], query: string): Entry[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const counts = new Map<string, number>()
  const found = entries.filter((e) => {
    if (!words.length && !INITIAL_GROUPS.has(e.group)) return false
    // "hub congestion" finds delay_hub_congestion_001 too.
    const text = `${e.label} ${e.hint ?? ''} ${e.keywords ?? ''} ${e.group}`.toLowerCase()
    if (!words.every((w) => text.includes(w))) return false
    const n = (counts.get(e.group) ?? 0) + 1
    counts.set(e.group, n)
    if (words.length) return n <= MAX_PER_GROUP
    return e.group !== 'Latest runs' || n <= INITIAL_RUNS
  })
  if (UUID.test(query.trim()) && !found.length) {
    const id = query.trim().toLowerCase()
    return [{ id: 'by-id', group: 'Open by ID', label: `Open run ${id}`, icon: PlayCircle, to: `/runs/${id}` }]
  }
  return found
}

function Palette({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate()
  const { entries, loading, failed } = useEntries()
  const [query, setQuery] = useState('')
  const [activeId, setActiveId] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const results = search(entries, query)
  // Keep the highlight on the same entry when results arrive; fall back to the first.
  const active = Math.max(0, results.findIndex((r) => r.id === activeId))

  function open(entry: Entry | undefined) {
    if (!entry) return
    onClose()
    navigate(entry.to)
  }

  function move(step: number) {
    if (!results.length) return
    const next = (active + step + results.length) % results.length
    setActiveId(results[next]!.id)
    listRef.current?.querySelector(`[data-index="${next}"]`)?.scrollIntoView?.({ block: 'nearest' })
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'ArrowDown') move(1)
    else if (event.key === 'ArrowUp') move(-1)
    else if (event.key === 'Enter') open(results[active])
    else return
    event.preventDefault()
  }

  const groups = [...new Set(results.map((r) => r.group))]
  return (
    <>
      <div className="flex items-center gap-2.5 border-b px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-label="Search"
          aria-expanded
          aria-controls="palette-list"
          aria-autocomplete="list"
          aria-activedescendant={results[active] ? `palette-${results[active].id}` : undefined}
          placeholder="Search pages, runs, agents and scenarios"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveId(null)
            listRef.current?.scrollTo?.({ top: 0 })
          }}
          onKeyDown={onKeyDown}
          className="h-12 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
        />
        {loading ? <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label="Loading results" /> : null}
        <Dialog.Close className="rounded-md border px-1.5 py-0.5 text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60">
          Esc
        </Dialog.Close>
      </div>
      <div ref={listRef} id="palette-list" role="listbox" aria-label="Results" className="max-h-[min(26rem,60svh)] overflow-y-auto p-2">
        {groups.map((group) => (
          <div key={group} role="group" aria-label={group} className="pb-1.5">
            <p className="px-2 pt-1.5 pb-1 text-xs text-muted-foreground" aria-hidden>{group}</p>
            {results.map((entry, i) =>
              entry.group === group ? (
                <div
                  key={entry.id}
                  id={`palette-${entry.id}`}
                  data-index={i}
                  role="option"
                  aria-selected={i === active}
                  onMouseMove={() => setActiveId(entry.id)}
                  onClick={() => open(entry)}
                  className={cn('flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm', i === active && 'bg-accent text-accent-foreground')}
                >
                  <entry.icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{entry.label}</span>
                  {entry.hint ? <span className="hidden max-w-[45%] shrink-0 truncate text-xs text-muted-foreground sm:block">{entry.hint}</span> : null}
                </div>
              ) : null,
            )}
          </div>
        ))}
      </div>
      {!results.length ? (
        <p role="status" className="px-4 pb-8 text-center text-sm text-muted-foreground">
          {loading ? 'Loading…' : `Nothing matches “${query}”.`}
        </p>
      ) : null}
      {failed ? (
        <p role="status" className="border-t px-4 py-2 text-xs text-warning">Some results could not be loaded, so this list may be incomplete.</p>
      ) : (
        <p className="hidden border-t px-4 py-2 text-xs text-muted-foreground sm:block">
          ↑↓ to move, Enter to open. Runs cover the latest 25; paste a full run ID to open an older one.
        </p>
      )}
    </>
  )
}

const isMac = /mac|iphone|ipad/i.test(navigator.platform)

/** The top bar's search button and the Ctrl+K / ⌘K dialog it opens. */
export function CommandPalette() {
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setOpen((value) => !value)
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label="Search"
        aria-keyshortcuts="Control+K Meta+K"
        className="flex h-8 shrink-0 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60 md:w-56 md:border md:border-input md:bg-input/30 md:px-2.5"
      >
        <Search className="size-4" aria-hidden />
        <span className="hidden flex-1 text-left md:block">Search</span>
        <kbd className="hidden rounded border bg-background px-1.5 font-sans text-[11px] leading-5 md:block">{isMac ? '⌘K' : 'Ctrl K'}</kbd>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 data-open:animate-in data-open:fade-in-0" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[12svh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl bg-popover text-popover-foreground shadow-overlay ring-1 ring-border outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-98"
        >
          <Dialog.Title className="sr-only">Search</Dialog.Title>
          <Palette onClose={() => setOpen(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
