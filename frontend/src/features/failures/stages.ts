/** The agent's pipeline in the order it runs, as the diagnosis rules name it. */
export const STAGES = ['planning', 'retrieval', 'tool_use', 'decision', 'policy', 'response', 'execution', 'unknown']

export const STAGE_HINT: Record<string, string> = {
  planning: 'choosing what to look up or do',
  retrieval: 'fetching the evidence',
  tool_use: 'calling tools and handling their errors',
  decision: 'choosing the cause and whether to escalate',
  policy: 'staying within the safety rules',
  response: 'writing and citing the answer',
  execution: 'finishing the run',
}
