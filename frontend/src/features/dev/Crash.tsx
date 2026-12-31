/** Throws while rendering, for checking the error page by eye. Only routed in development. */
export function Crash(): never {
  throw new Error('Crashed on purpose')
}
