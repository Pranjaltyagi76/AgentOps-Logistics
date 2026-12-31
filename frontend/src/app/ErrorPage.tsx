import { CircleAlert, RefreshCw, RotateCw } from 'lucide-react'
import { Link, useLocation, useRouteError } from 'react-router'

import { CopyButton } from '@/components/CopyButton'
import { Button } from '@/components/ui/button'

import { PageMessage } from './PageMessage'

/** Browsers word this differently: a page's code could not be fetched, usually because a new version replaced it. */
const STALE_CODE = /dynamically imported module|importing a module script failed|unable to preload css/i

/** Shown when a page crashes. The rest of the app keeps working, and opening another page clears it. */
export function ErrorPage() {
  const error = useRouteError()
  const { pathname } = useLocation()
  const message = error instanceof Error ? error.message : String(error)
  const reload = () => window.location.reload()
  const overview = <Button variant="outline" asChild><Link to="/dashboard">Go to the overview</Link></Button>

  if (STALE_CODE.test(message)) {
    return (
      <PageMessage icon={RefreshCw} title="Reload to continue" actions={<><Button onClick={reload}><RotateCw aria-hidden /> Reload page</Button>{overview}</>}>
        Part of this page could not be downloaded. The app was probably updated while you had it open, or your connection dropped.
      </PageMessage>
    )
  }
  const report = `${message}\nPage: ${pathname}\n${error instanceof Error ? (error.stack ?? '') : ''}`.trim()
  return (
    <PageMessage
      icon={CircleAlert}
      tone="danger"
      title="This page crashed"
      actions={<><Button onClick={reload}><RotateCw aria-hidden /> Reload page</Button>{overview}</>}
      details={
        <details className="w-full rounded-xl border bg-card text-left text-sm shadow-card">
          <summary className="cursor-pointer rounded-xl px-4 py-3 font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/60">Technical details</summary>
          <div className="flex items-start gap-2 border-t px-4 py-3">
            <pre className="max-h-56 min-w-0 flex-1 overflow-auto text-xs whitespace-pre-wrap wrap-anywhere text-muted-foreground">{report}</pre>
            <CopyButton text={report} what="error details" />
          </div>
        </details>
      }
    >
      Something in the app went wrong while showing it. Your stored runs and results are not affected.
    </PageMessage>
  )
}
