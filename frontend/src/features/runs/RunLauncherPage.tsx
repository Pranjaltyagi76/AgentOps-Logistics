import { Link, useSearchParams } from 'react-router'

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

import { RunForm } from './RunForm'

export function RunLauncherPage() {
  const [params] = useSearchParams()
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">New run</h1>
        <p className="text-sm text-muted-foreground">
          Run one agent on one scenario and watch its trace live. To run a whole suite, use{' '}
          <Link to="/evaluations" className="text-foreground underline underline-offset-4">Evaluations</Link>.
        </p>
      </div>
      <Card>
        <CardHeader><CardTitle>What to run</CardTitle></CardHeader>
        <CardContent>
          <RunForm scenario={params.get('scenario') ?? ''} agent={params.get('agent') ?? ''} />
        </CardContent>
      </Card>
    </div>
  )
}
