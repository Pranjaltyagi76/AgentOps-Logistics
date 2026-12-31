import { useState } from 'react'

import { ChartCard } from '@/components/charts/ChartCard'
import { Sparkline } from '@/components/charts/Sparkline'
import { DataTable } from '@/components/DataTable'
import { EmptyState, ErrorState, PageSkeleton } from '@/components/states'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Drawer, DrawerClose, DrawerContent, DrawerTrigger } from '@/components/ui/drawer'
import { ApiError } from '@/lib/api'
import { toast } from '@/lib/toast'

const DAYS = Array.from({ length: 14 }, (_, i) => `Day ${i + 1}`)
const A = [0.71, 0.74, 0.73, 0.78, 0.8, 0.79, null, 0.84, 0.86, 0.85, 0.88, 0.9, 0.89, 0.92]
const B = [0.6, 0.58, 0.63, 0.61, 0.55, 0.5, 0.52, 0.49, 0.47, 0.5, 0.44, 0.46, 0.41, 0.4]
const ROWS = Array.from({ length: 31 }, (_, i) => ({ id: `sample-${i + 1}`, score: i % 7 === 3 ? null : (i * 37) % 101 }))
const pct = (v: number) => `${Math.round(v * 100)}%`
const failed = new ApiError({ code: 'sample', message: 'This is a sample error.', status: 500, requestId: 'sample-request' })

/** Every shared part on one page. Development builds only (see router.tsx). */
export function ComponentsPage() {
  const [pending, setPending] = useState(false)
  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Components</h1>
      <Alert variant="warning"><AlertDescription>Sample data, development builds only. Nothing here comes from the backend.</AlertDescription></Alert>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={() => toast.success('Sample saved', { description: 'A confirmation with a second line.' })}>Success toast</Button>
        <Button variant="outline" onClick={() => toast.error('Sample failed', { action: { label: 'Try again', onClick: () => toast.info('Tried again') } })}>Error toast</Button>
        <Button variant="outline" onClick={() => setPending(!pending)}>Toggle loading</Button>
        <Drawer>
          <DrawerTrigger asChild><Button variant="outline">Open drawer</Button></DrawerTrigger>
          <DrawerContent title="Sample item" description="Details open beside the page." footer={<DrawerClose asChild><Button>Done</Button></DrawerClose>}>
            {Array.from({ length: 30 }, (_, i) => <p key={i} className="py-1.5">Sample line {i + 1}</p>)}
          </DrawerContent>
        </Drawer>
        <span className="flex items-center gap-2">72% <Sparkline values={A} max={1} label="Sample trend, rising" /></span>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard kind="line" title="Two lines" description="With a gap for an unknown day" labelHeader="Day" labels={DAYS} max={1} format={pct} pending={pending} empty=""
          series={[{ name: 'agent A', color: 'chart-1', values: A }, { name: 'agent B', color: 'chart-2', values: B }]} reference={{ label: 'Target', value: 0.7 }} />
        <ChartCard kind="line" title="One line" labelHeader="Day" labels={DAYS} pending={pending} empty="" series={[{ name: 'Latency', color: 'chart-1', values: B.map((v) => v * 4200) }]} />
        <ChartCard kind="stacked" title="Stacked columns" labelHeader="Day" labels={DAYS} integer pending={pending} empty=""
          series={[{ name: 'Pass', color: 'success', values: DAYS.map((_, i) => 4 + (i % 5)) }, { name: 'Fail', color: 'warning', values: DAYS.map((_, i) => i % 3) }, { name: 'Failed policy', color: 'danger', values: DAYS.map((_, i) => (i % 4 ? 0 : 3)) }]} />
        <ChartCard kind="columns" title="Side by side" labelHeader="Metric" labels={['Task success', 'Root cause', 'Evidence']} max={1} format={pct} pending={pending} empty=""
          series={[{ name: 'agent A', color: 'chart-1', values: [0.92, 0.88, 0.95] }, { name: 'agent B', color: 'chart-2', values: [0.4, 0.71, null] }]} />
        <ChartCard kind="line" title="No data" labelHeader="Day" labels={[]} series={[]} empty="Run a benchmark and the trend appears here." />
        <Card className="py-0"><EmptyState title="Nothing here yet" action={<Button size="sm">Do something</Button>}>An empty state with a next step.</EmptyState></Card>
      </div>
      <DataTable label="sample rows" rowKey={(r) => r.id} searchText={(r) => r.id} pageSize={8} initialSort={{ id: 'score', desc: true }}
        query={{ data: pending ? undefined : ROWS, isPending: pending, error: null }} empty={<EmptyState title="No rows" />}
        columns={[{ id: 'id', header: 'ID', cell: (r) => r.id, sort: (r) => r.id }, { id: 'score', header: 'Score', align: 'right', descFirst: true, cell: (r) => r.score ?? 'unknown', sort: (r) => r.score }]} />
      <ErrorState error={failed} what="sample" onRetry={() => toast.info('Retry clicked')} />
      <PageSkeleton tiles={4} />
    </div>
  )
}
