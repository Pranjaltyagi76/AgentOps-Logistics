import type { LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/utils'

/** A page that only has something to say: what happened and where to go next. */
export function PageMessage({ icon: Icon, tone, title, children, actions, details }: {
  icon: LucideIcon
  tone?: 'danger'
  title: string
  children: ReactNode
  actions: ReactNode
  details?: ReactNode
}) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-col items-center gap-5 py-16 text-center sm:py-24">
      <span className={cn('flex size-12 items-center justify-center rounded-xl bg-muted text-muted-foreground', tone === 'danger' && 'bg-danger/12 text-danger')}>
        <Icon className="size-6" aria-hidden />
      </span>
      <div className="flex flex-col gap-2" role={tone === 'danger' ? 'alert' : undefined}>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <div className="text-sm text-pretty text-muted-foreground">{children}</div>
      </div>
      <div className="flex flex-wrap justify-center gap-2">{actions}</div>
      {details}
    </div>
  )
}
