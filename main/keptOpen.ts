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

/** What the service's web search adds to every round it is offered, searched or not (debug:cacheProbe on the ChatGPT
 * plan: a round of 7.0k input tokens without it, 11.5k with it). */
export const SEARCH_TOOL_TOKENS = 4400
/** A new chat's round when no reply says how big its rounds are (measured: about 4.7k input tokens). */
const FIRST_ROUND_TOKENS = 4700

/** A reply as far as keeping web search on goes: whether it cited the web, and what its calls took. */
interface Reply {
  role: string
  text?: string
  sources?: unknown[]
  usage?: { calls: number; input: number }
}

/**
 * Whether the next reply starts with web search on, from what each choice costs in this chat rather than a fixed
 * number of replies. On, every round of the reply carries the search tool (SEARCH_TOOL_TOKENS); off, a reply that
 * does search pays one extra round to open it, as big as this chat's rounds. So it stays on while
 *   p × (a round here) > SEARCH_TOOL_TOKENS × (rounds a reply here takes),
 * p being how likely the next reply is to search: the share of replies since the chat's first search that searched,
 * each reply counting half as much as the one after it, so a run of searches counts strongly and one long ago fades.
 * A round's size and the rounds a reply takes come from the replies' own usage. A short chat lets it go soon after a
 * search (opening it again is cheap); a long one keeps it while searches go on.
 */
export function keepSearching(messages: Reply[]): boolean {
  const replies = messages.filter((m) => m.role === 'assistant')
  const first = replies.findIndex((m) => !!m.sources?.length)
  if (first < 0) return false
  const since = replies.slice(first).reverse()
  let weight = 1
  let total = 0
  let searched = 0
  let rounds = 0
  for (const m of since) {
    total += weight
    if (m.sources?.length) searched += weight
    rounds += weight * Math.max(1, m.usage?.calls ?? 1)
    weight /= 2
  }
  const last = since[0]!.usage
  const round = last?.calls ? last.input / last.calls : FIRST_ROUND_TOKENS + messages.reduce((n, m) => n + (m.text?.length ?? 0), 0) / 4
  return (searched / total) * round > SEARCH_TOOL_TOKENS * (rounds / total)
}
