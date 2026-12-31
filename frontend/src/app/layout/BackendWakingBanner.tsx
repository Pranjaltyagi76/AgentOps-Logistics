import { Loader2 } from 'lucide-react'

import { useSlowRequests } from '@/lib/slowRequests'

/** Shown while any API request has been waiting more than 5 s (free hosts cold-start). */
export function BackendWakingBanner() {
  const slow = useSlowRequests()
  if (slow === 0) return null
  return (
    <div role="status" className="flex items-center gap-2 border-b border-warning/25 bg-warning/10 px-4 py-2 text-sm text-warning sm:px-6 md:px-8">
      <Loader2 className="size-4 animate-spin" aria-hidden />
      The backend is waking up (free hosting sleeps when idle). This can take a minute or two.
    </div>
  )
}
