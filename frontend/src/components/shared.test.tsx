import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ChartCard } from '@/components/charts/ChartCard'
import { labelEvery, linePath, niceTicks } from '@/components/charts/scale'
import { DataTable } from '@/components/DataTable'
import { ErrorState } from '@/components/states'
import { Toaster } from '@/components/Toaster'
import { ApiError } from '@/lib/api'
import { matchesQuery, sortRows } from '@/lib/sort'
import { dismissToast, getToasts, toast } from '@/lib/toast'

describe('sorting and searching', () => {
  it('keeps unknown values last in both directions and orders v10 after v2', () => {
    const rows = [{ v: null }, { v: 2 }, { v: 10 }]
    expect(sortRows(rows, (r) => r.v, false).map((r) => r.v)).toEqual([2, 10, null])
    expect(sortRows(rows, (r) => r.v, true).map((r) => r.v)).toEqual([10, 2, null])
    expect(sortRows(['v10', 'v2'], (r) => r, false)).toEqual(['v2', 'v10'])
  })

  it('matches words in any order', () => {
    expect(matchesQuery('delay_hub_congestion_001', 'HUB delay')).toBe(true)
    expect(matchesQuery('delay_hub_congestion_001', 'hub weather')).toBe(false)
  })
})

describe('DataTable', () => {
  const data = Array.from({ length: 12 }, (_, i) => ({ id: `row-${i + 1}`, score: i === 0 ? null : i }))
  const table = (over: object = {}, onRowClick = vi.fn()) => (
    <DataTable
      label="things"
      query={{ data, isPending: false, error: null, ...over }}
      rowKey={(r) => r.id}
      onRowClick={onRowClick}
      searchText={(r) => r.id}
      pageSize={5}
      empty={<p>no things</p>}
      columns={[
        { id: 'id', header: 'ID', cell: (r) => <a href="#x">{r.id}</a>, sort: (r) => r.id },
        { id: 'score', header: 'Score', descFirst: true, cell: (r) => r.score ?? 'unknown', sort: (r) => r.score },
      ]}
    />
  )
  const firstCell = () => screen.getAllByRole('row')[1]!.querySelector('td')!.textContent

  it('sorts, pages and goes back to the first page on a search', () => {
    render(table())
    const header = () => screen.getByRole('columnheader', { name: 'Score' })
    fireEvent.click(screen.getByRole('button', { name: 'Score' }))
    expect(header()).toHaveAttribute('aria-sort', 'descending')
    expect(firstCell()).toBe('row-12')
    fireEvent.click(screen.getByRole('button', { name: 'Score' }))
    expect(header()).toHaveAttribute('aria-sort', 'ascending')

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('11–12 of 12')).toBeInTheDocument()
    expect(screen.getByText('unknown')).toBeInTheDocument()

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'row-1' } })
    expect(screen.getByRole('status')).toHaveTextContent('4 of 12')
    expect(firstCell()).toBe('row-10')
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'zzz' } })
    expect(screen.queryByText('no things')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }))
    expect(screen.getAllByRole('row')).toHaveLength(6)
  })

  it('opens a row on click, but leaves its links alone', () => {
    const open = vi.fn()
    render(table({}, open))
    fireEvent.click(screen.getByRole('link', { name: 'row-2' }))
    expect(open).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('link', { name: 'row-2' }).closest('tr')!.lastElementChild!)
    expect(open).toHaveBeenCalledWith(data[1])
  })

  it('tells empty, failed and stale apart', () => {
    const error = new ApiError({ code: 'x', message: 'Boom', status: 500 })
    const refetch = vi.fn()
    const { rerender } = render(table({ data: [] }))
    expect(screen.getByText('no things')).toBeInTheDocument()
    rerender(table({ data: undefined, error, refetch }))
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load things')
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(refetch).toHaveBeenCalledOnce()
    rerender(table({ error }))
    expect(screen.getByText(/Could not refresh/)).toBeInTheDocument()
    expect(firstCell()).toBe('row-1')
  })
})

describe('ErrorState', () => {
  it('offers no retry for something that does not exist', () => {
    render(<ErrorState error={new ApiError({ code: 'x', message: 'x', status: 404 })} what="run" onRetry={vi.fn()} />)
    expect(screen.getByRole('alert')).toHaveTextContent('Run not found')
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })
})

describe('toasts', () => {
  afterEach(() => act(() => getToasts().forEach((t) => dismissToast(t.id))))

  it('shows at most three, runs the action and can be dismissed', () => {
    render(<Toaster />)
    const undo = vi.fn()
    act(() => {
      toast.success('one')
      toast.success('two')
      toast.info('three')
      toast.error('four', { action: { label: 'Try again', onClick: undo } })
    })
    expect(getToasts().map((t) => t.title)).toEqual(['two', 'three', 'four'])
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(undo).toHaveBeenCalledOnce()
    expect(getToasts().map((t) => t.title)).toEqual(['two', 'three'])
    fireEvent.click(screen.getAllByRole('button', { name: 'Dismiss' })[0]!)
    expect(getToasts().map((t) => t.title)).toEqual(['three'])
  })
})

describe('charts', () => {
  it('picks clean axis steps that cover the data', () => {
    expect(niceTicks(1)).toEqual([0, 0.5, 1])
    expect(niceTicks(0.3)).toEqual([0, 0.1, 0.2, 0.3])
    expect(niceTicks(3, { integer: true })).toEqual([0, 1, 2, 3])
    expect(niceTicks(0)).toEqual([0, 1])
    expect(niceTicks(4200).at(-1)).toBeGreaterThanOrEqual(4200)
    expect(labelEvery(30, 300, 50)).toBe(5)
  })

  it('leaves a gap for an unknown value', () => {
    expect(linePath([{ x: 0, y: 1 }, null, { x: 2, y: 3 }, { x: 3, y: 4 }])).toBe('M0,1M2,3L3,4')
  })

  it('reads points with the arrow keys and shows the same numbers as a table', () => {
    render(
      <ChartCard kind="line" title="Pass rate" labelHeader="Day" labels={['Mon', 'Tue']} empty="none" format={(v) => `${v * 100}%`}
        series={[{ name: 'agent A', color: 'chart-1', values: [0.5, null] }, { name: 'agent B', color: 'chart-2', values: [0.2, 0.4] }]} />,
    )
    const chart = screen.getByRole('group', { name: 'Pass rate' })
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(within(chart).getByText('unknown')).toBeInTheDocument()
    fireEvent.keyDown(chart, { key: 'ArrowLeft' })
    expect(within(chart).queryByText('unknown')).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Legend' })).toHaveTextContent('agent A')

    fireEvent.click(screen.getByRole('button', { name: 'Show Pass rate as a table' }))
    expect(screen.getByRole('row', { name: 'Tue unknown 40%' })).toBeInTheDocument()
  })

  it('says so when there is nothing to plot', () => {
    render(<ChartCard kind="stacked" title="Runs" labelHeader="Day" labels={['Mon']} empty="Run something." series={[{ name: 'a', color: 'chart-1', values: [null] }]} />)
    expect(screen.getByText('Run something.')).toBeInTheDocument()
  })
})
