import { SearchX } from 'lucide-react'
import { Link, useLocation } from 'react-router'

import { Button } from '@/components/ui/button'

import { PageMessage } from './PageMessage'

export function NotFoundPage() {
  const { pathname } = useLocation()
  return (
    <PageMessage
      icon={SearchX}
      title="Page not found"
      actions={
        <>
          <Button asChild><Link to="/dashboard">Go to the overview</Link></Button>
          <Button variant="outline" asChild><Link to="/runs">See all runs</Link></Button>
        </>
      }
    >
      Nothing is at <code className="wrap-anywhere text-foreground">{pathname}</code>. Check the link, or search for the page at the top.
    </PageMessage>
  )
}
