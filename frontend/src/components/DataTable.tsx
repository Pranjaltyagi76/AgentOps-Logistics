import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Search } from 'lucide-react'
import { useState, type MouseEvent, type ReactNode } from 'react'

import { EmptyState, ErrorState } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { matchesQuery, sortRows, type SortValue } from '@/lib/sort'
import { cn } from '@/lib/utils'

export interface Column<T> {
  id: string
  header: string
  cell: (row: T) => ReactNode
  /** Makes the column sortable. Return null for "unknown"; those rows stay last. */
  sort?: (row: T) => SortValue
  /** Numbers read best from the high end first. */
  descFirst?: boolean
  align?: 'right'
  /** Header and cells. */
  className?: string
  cellClassName?: string
}

interface Query<T> {
  data: readonly T[] | undefined
  isPending: boolean
  error: unknown
  isFetching?: boolean
  refetch?: () => unknown
}

interface DataTableProps<T> {
  /** Accessible name, also used in messages: "agents" -> "Could not load agents". */
  label: string
  query: Query<T>
  columns: Column<T>[]
  rowKey: (row: T) => string
  /** Clicking a row does the same as its main link or button; keep that in a cell for keyboards. */
  onRowClick?: (row: T) => void
  rowClassName?: (row: T) => string | undefined
  /** Text the search box looks through. Without it there is no search box. */
  searchText?: (row: T) => string
  searchPlaceholder?: string
  /** Extra filters, shown beside the search box. */
  toolbar?: ReactNode
  initialSort?: { id: string; desc: boolean }
  pageSize?: number
  /** Shown when there are no rows at all (not when the search finds none). */
  empty: ReactNode
}

/**
 * Table over rows that are already loaded: sorts, searches and pages in the browser. For lists the
 * server pages (runs), filter on the server instead, or a search would miss the unloaded rows.
 */
export function DataTable<T>({
  label, query, columns, rowKey, onRowClick, rowClassName, searchText, searchPlaceholder, toolbar, initialSort,
  pageSize = 25, empty,
}: DataTableProps<T>) {
  const [sort, setSort] = useState(initialSort ?? null)
  const [text, setText] = useState('')
  const [page, setPage] = useState(0)

  const all = query.data ?? []
  const q = text.trim()
  const found = q && searchText ? all.filter((row) => matchesQuery(searchText(row), q)) : all
  const sortValue = columns.find((c) => c.id === sort?.id)?.sort
  const rows = sort && sortValue ? sortRows(found, sortValue, sort.desc) : found
  const pages = Math.max(1, Math.ceil(rows.length / pageSize))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * pageSize, (current + 1) * pageSize)

  function toggle(column: Column<T>) {
    const first = column.descFirst ?? false
    setSort(sort?.id === column.id ? { id: column.id, desc: !sort.desc } : { id: column.id, desc: first })
    setPage(0)
  }

  function clickRow(event: MouseEvent, row: T) {
    // Links and buttons in the row act for themselves; dragging to select text is not a click.
    if ((event.target as HTMLElement).closest('a, button, input, label')) return
    if (window.getSelection()?.toString()) return
    onRowClick?.(row)
  }

  if (query.error && !query.data) {
    return <ErrorState error={query.error} what={label} onRetry={query.refetch && (() => void query.refetch?.())} retrying={query.isFetching} />
  }

  return (
    <div className="flex flex-col gap-3">
      {searchText || toolbar ? (
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {searchText ? (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input
                type="search"
                aria-label={`Search ${label}`}
                placeholder={searchPlaceholder ?? `Search ${label}`}
                className="pl-8"
                value={text}
                onChange={(e) => {
                  setText(e.target.value)
                  setPage(0)
                }}
              />
            </div>
          ) : null}
          {toolbar}
          {q && query.data ? (
            <span role="status" className="text-sm text-muted-foreground tabular-nums">{found.length} of {all.length}</span>
          ) : null}
        </div>
      ) : null}

      {query.error ? <p role="status" className="text-sm text-warning">Could not refresh. This is the last list that loaded.</p> : null}
      <div className="overflow-hidden rounded-xl border bg-card shadow-card">
        <Table aria-label={label.charAt(0).toUpperCase() + label.slice(1)} aria-busy={query.isPending}>
          <TableHeader>
            <TableRow>
              {columns.map((c) => {
                const active = sort?.id === c.id
                const Icon = !active ? ChevronsUpDown : sort.desc ? ArrowDown : ArrowUp
                return (
                  <TableHead
                    key={c.id}
                    className={cn(c.align === 'right' && 'text-right', c.className)}
                    aria-sort={active ? (sort.desc ? 'descending' : 'ascending') : undefined}
                  >
                    {c.sort ? (
                      <button
                        type="button"
                        onClick={() => toggle(c)}
                        className={cn(
                          'group/sort -mx-1 inline-flex min-h-7 items-center gap-1 rounded-md px-1 text-left outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60',
                          active && 'text-foreground',
                        )}
                      >
                        {c.header}
                        <Icon className={cn('size-3.5', !active && 'opacity-40 group-hover/sort:opacity-100')} aria-hidden />
                      </button>
                    ) : c.header}
                  </TableHead>
                )
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {query.isPending
              ? Array.from({ length: 4 }, (_, i) => (
                  <TableRow key={i} className="hover:bg-transparent">
                    {columns.map((c) => <TableCell key={c.id}><Skeleton className="h-5 w-full" /></TableCell>)}
                  </TableRow>
                ))
              : visible.map((row) => (
                  <TableRow
                    key={rowKey(row)}
                    onClick={onRowClick && ((event) => clickRow(event, row))}
                    className={cn(onRowClick && 'cursor-pointer', rowClassName?.(row))}
                  >
                    {columns.map((c) => (
                      <TableCell key={c.id} className={cn(c.align === 'right' && 'text-right tabular-nums', c.className, c.cellClassName)}>{c.cell(row)}</TableCell>
                    ))}
                  </TableRow>
                ))}
          </TableBody>
        </Table>
        {!query.isPending && !rows.length ? (
          q ? (
            <EmptyState
              title={`Nothing matches “${q}”`}
              action={<Button variant="outline" size="sm" onClick={() => setText('')}>Clear search</Button>}
            />
          ) : empty
        ) : null}
        {pages > 1 ? (
          <div className="flex items-center justify-between gap-3 border-t px-3 py-2 text-xs text-muted-foreground">
            <span className="tabular-nums">
              {current * pageSize + 1}–{Math.min(rows.length, (current + 1) * pageSize)} of {rows.length}
            </span>
            <div className="flex gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Previous page" disabled={current === 0} onClick={() => setPage(current - 1)}>
                <ChevronLeft aria-hidden />
              </Button>
              <Button variant="ghost" size="icon-sm" aria-label="Next page" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
