import { Download } from 'lucide-react'
import { useState } from 'react'

import { Button } from '@/components/ui/button'
import { downloadFile, toApiError } from '@/lib/api'
import { toast } from '@/lib/toast'

/** JSON and CSV downloads for a run or benchmark report (FR-10.2). `compact` fits a table cell. */
export function ExportButtons({ path, basename, compact = false }: { path: string; basename: string; compact?: boolean }) {
  const [busy, setBusy] = useState<string | null>(null)

  async function download(format: 'json' | 'csv') {
    setBusy(format)
    try {
      await downloadFile(path, { format }, `${basename}.${format}`)
      toast.success(`Exported ${format.toUpperCase()}`, { description: `${basename}.${format}` })
    } catch (err) {
      toast.error(`Could not export ${format.toUpperCase()}`, { description: toApiError(err).message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      {(['json', 'csv'] as const).map((format) => (
        <Button
          key={format}
          variant={compact ? 'ghost' : 'outline'}
          size="sm"
          disabled={busy !== null}
          aria-label={compact ? `Export ${basename} as ${format.toUpperCase()}` : undefined}
          onClick={() => void download(format)}
        >
          <Download aria-hidden /> {busy === format ? 'Preparing…' : compact ? format.toUpperCase() : `Export ${format.toUpperCase()}`}
        </Button>
      ))}
    </div>
  )
}
