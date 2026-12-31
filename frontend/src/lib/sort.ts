export type SortValue = string | number | null | undefined

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
const isUnknown = (v: SortValue) => v === null || v === undefined || Number.isNaN(v)

/** Sorted copy. Unknown values go last in both directions, so they never look like the best or worst. */
export function sortRows<T>(rows: readonly T[], value: (row: T) => SortValue, desc: boolean): T[] {
  return [...rows].sort((a, b) => {
    const x = value(a)
    const y = value(b)
    if (isUnknown(x) || isUnknown(y)) return Number(isUnknown(x)) - Number(isUnknown(y))
    const order = typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y))
    return desc ? -order : order
  })
}

/** True when every word of the query appears somewhere in the text. */
export function matchesQuery(text: string, query: string): boolean {
  const haystack = text.toLowerCase()
  return query.toLowerCase().split(/\s+/).every((word) => haystack.includes(word))
}
