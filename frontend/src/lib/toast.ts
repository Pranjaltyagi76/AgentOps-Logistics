/** Short confirmations for finished actions. Call only after the server has answered. */
export interface Toast {
  id: number
  tone: 'success' | 'error' | 'info'
  title: string
  description?: string
  action?: { label: string; onClick: () => void }
}

type Options = Pick<Toast, 'description' | 'action'>

const MAX_VISIBLE = 3
let toasts: Toast[] = []
let nextId = 1
const listeners = new Set<() => void>()

function set(next: Toast[]) {
  toasts = next
  listeners.forEach((listener) => listener())
}

function add(tone: Toast['tone'], title: string, options: Options = {}) {
  set([...toasts, { id: nextId++, tone, title, ...options }].slice(-MAX_VISIBLE))
}

export const toast = {
  success: (title: string, options?: Options) => add('success', title, options),
  error: (title: string, options?: Options) => add('error', title, options),
  info: (title: string, options?: Options) => add('info', title, options),
}

export const dismissToast = (id: number) => set(toasts.filter((t) => t.id !== id))
export const getToasts = () => toasts
export function subscribeToasts(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
