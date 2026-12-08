/** Skills and plugins a chat keeps open between replies: sent already open while recent replies opened or used them. */
import type { ToolRun } from '../shared/api'
import type { LocalTool } from './openai'

/** How many replies a skill stays open for after the last one that opened or used it. */
const SKILL_KEEP_REPLIES = 4

/**
 * A kept-open skill's (or plugin's) own tools: the first call in a reply shows its card again, so it stays open for 4
 * replies from its last use rather than its opening (a skill in steady use closed mid-task and was opened again, a
 * round of its own). A skill with no tools of its own closes 4 replies after it was opened.
 */
export function markUse(tools: LocalTool[], card: Omit<ToolRun, 'id'>): LocalTool[] {
  let marked = false
  return tools.map((t) => ({
    ...t,
    run: async (args, signal, progress) => {
      const r = await t.run(args, signal, progress)
      if (marked) return r
      marked = true
      return { ...r, alsoRun: card }
    }
  }))
}

/** The skills the latest replies opened or used (their Followed a skill cards), newest first, each once. */
export function openedRecently(messages: { role: string; toolRuns?: { kind: string; title: string; output?: string }[] }[], kind = 'skill', title = 'Followed a skill'): string[] {
  const out: string[] = []
  for (const m of messages.filter((x) => x.role === 'assistant').slice(-SKILL_KEEP_REPLIES).reverse())
    for (const r of m.toolRuns ?? []) if (r.kind === kind && r.title === title && r.output && !out.includes(r.output)) out.push(r.output)
  return out.slice(0, 3)
}

/** Whether one of the latest replies searched the web (it cited sources): web search is then on from the next reply's
 * first round, as a kept-open skill is, rather than opened again with a round of its own. */
export function searchedRecently(messages: { role: string; sources?: unknown[] }[]): boolean {
  return messages.filter((x) => x.role === 'assistant').slice(-SKILL_KEEP_REPLIES).some((m) => !!m.sources?.length)
}
