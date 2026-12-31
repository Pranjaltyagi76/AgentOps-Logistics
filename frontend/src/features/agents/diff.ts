import type { AgentConfig } from './types'

/** What changes how an agent behaves. Name, version and description do not. */
export const CONFIG_FIELDS: { key: 'provider' | 'model_id' | 'temperature' | 'max_steps' | 'max_tool_calls' | 'timeout_s' | 'max_retries' | 'prompt_version'; label: string; unit?: string }[] = [
  { key: 'provider', label: 'Provider' },
  { key: 'model_id', label: 'Model or profile' },
  { key: 'temperature', label: 'Temperature' },
  { key: 'max_steps', label: 'Max steps' },
  { key: 'max_tool_calls', label: 'Max tool calls' },
  { key: 'timeout_s', label: 'Timeout', unit: ' s' },
  { key: 'max_retries', label: 'Model retries' },
  { key: 'prompt_version', label: 'Prompt version' },
]

export interface DiffLine {
  kind: 'same' | 'added' | 'removed'
  text: string
}

/** Line-by-line difference, keeping the longest run of unchanged lines. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = before ? before.split('\n') : []
  const b = after ? after.split('\n') : []
  // common[i][j] = length of the longest common part of a[i..] and b[j..]
  const common = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0))
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!)
    }
  }
  const lines: DiffLine[] = []
  let i = 0
  let j = 0
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push({ kind: 'same', text: a[i]! })
      i++
      j++
    } else if (i < a.length && (j === b.length || common[i + 1]![j]! >= common[i]![j + 1]!)) {
      lines.push({ kind: 'removed', text: a[i++]! })
    } else {
      lines.push({ kind: 'added', text: b[j++]! })
    }
  }
  return lines
}

export interface ConfigDiff {
  fields: { label: string; before: string; after: string }[]
  toolsAdded: string[]
  toolsRemoved: string[]
  /** null when the prompts are the same. */
  prompt: DiffLine[] | null
}

export function diffConfigs(before: AgentConfig, after: AgentConfig): ConfigDiff {
  return {
    fields: CONFIG_FIELDS.filter((f) => before[f.key] !== after[f.key]).map((f) => ({
      label: f.label, before: `${before[f.key]}${f.unit ?? ''}`, after: `${after[f.key]}${f.unit ?? ''}`,
    })),
    toolsAdded: after.tools.filter((t) => !before.tools.includes(t)),
    toolsRemoved: before.tools.filter((t) => !after.tools.includes(t)),
    prompt: (before.system_prompt ?? '') === (after.system_prompt ?? '') ? null : diffLines(before.system_prompt ?? '', after.system_prompt ?? ''),
  }
}
