import { Copy } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { toast } from '@/lib/toast'

/** Copies text; `what` names it in the message ("run ID"). */
export function CopyButton({ text, what }: { text: string; what: string }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      toast.success(`Copied ${what}`)
    } catch {
      toast.error(`Could not copy ${what}`, { description: 'The browser did not allow it. Select the text instead.' })
    }
  }
  return (
    <Button type="button" variant="ghost" size="icon-xs" aria-label={`Copy ${what}`} title={`Copy ${what}`} onClick={() => void copy()}>
      <Copy aria-hidden />
    </Button>
  )
}
