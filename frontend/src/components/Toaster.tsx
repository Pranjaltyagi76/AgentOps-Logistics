import { CheckCircle2, CircleAlert, Info, X } from 'lucide-react'
import { Toast as ToastPrimitive } from 'radix-ui'
import { useSyncExternalStore } from 'react'

import { dismissToast, getToasts, subscribeToasts } from '@/lib/toast'

const ICON = {
  success: <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />,
  error: <CircleAlert className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden />,
  info: <Info className="mt-0.5 size-4 shrink-0 text-info" aria-hidden />,
}

/** Shows what lib/toast collects. Hover or focus pauses the timer; F8 moves focus here. */
export function Toaster() {
  const toasts = useSyncExternalStore(subscribeToasts, getToasts)
  return (
    <ToastPrimitive.Provider swipeDirection="right">
      {toasts.map((t) => (
        <ToastPrimitive.Root
          key={t.id}
          duration={t.tone === 'error' || t.action ? 10_000 : 5_000}
          type={t.tone === 'error' ? 'foreground' : 'background'}
          onOpenChange={(open) => {
            if (!open) dismissToast(t.id)
          }}
          className="flex items-start gap-2.5 rounded-xl bg-popover p-3.5 text-sm text-popover-foreground shadow-overlay ring-1 ring-border outline-none data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-2 focus-visible:ring-3 focus-visible:ring-ring/60 data-[swipe=move]:translate-x-(--radix-toast-swipe-move-x)"
        >
          {ICON[t.tone]}
          <div className="min-w-0 flex-1">
            <ToastPrimitive.Title className="font-medium">{t.title}</ToastPrimitive.Title>
            {t.description ? (
              <ToastPrimitive.Description className="mt-0.5 break-words text-muted-foreground">{t.description}</ToastPrimitive.Description>
            ) : null}
            {t.action ? (
              <ToastPrimitive.Action
                altText={t.action.label}
                onClick={t.action.onClick}
                className="mt-1.5 rounded-sm font-medium text-info outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/60"
              >
                {t.action.label}
              </ToastPrimitive.Action>
            ) : null}
          </div>
          <ToastPrimitive.Close aria-label="Dismiss" className="-m-1 rounded-md p-1 text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/60">
            <X className="size-4" aria-hidden />
          </ToastPrimitive.Close>
        </ToastPrimitive.Root>
      ))}
      <ToastPrimitive.Viewport className="fixed right-4 bottom-4 z-[60] flex w-88 max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none" />
    </ToastPrimitive.Provider>
  )
}
