/**
 * What a chat keeps open between replies (web search, skills, plugins): sent already open while keeping it costs less
 * than opening it again, judged from the chat's own replies rather than a fixed number of them.
 */
import type { ToolRun } from '../shared/api'
import type { LocalTool } from './openai'

/** What the service's web search adds to every round it is offered, searched or not (debug:cacheProbe on the ChatGPT
 * plan: a round of 7.0k input tokens without it, 11.5k with it). */
export const SEARCH_TOOL_TOKENS = 4400
/** A new chat's round when no reply says how big its rounds are (measured: about 4.7k input tokens). */
const FIRST_ROUND_TOKENS = 4700

/** A reply as far as keeping things open goes: what it used (its cards, the web it cited) and what its calls took. */
interface Reply {
  role: string
  text?: string
  sources?: unknown[]
  toolRuns?: { kind: string; title: string; output?: string }[]
  usage?: { calls: number; input: number }
}

/**
 * A kept-open skill's (or plugin's) own tools: the first call in a reply shows its card again, so a reply that uses it
 * counts as using it (a skill in steady use closed mid-task and was opened again, a round of its own).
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

/**
 * Whether something the chat used stays open for the next reply. Open, every round of the reply carries it (its cost,
 * in tokens); closed, a reply that needs it pays one extra round to open it, as big as this chat's rounds. So it stays
 * open while
 *   p × (a round here) > cost × (rounds a reply here takes),
 * p being how likely the next reply is to use it: the share of replies since the chat first used it that used it,
 * each reply counting half as much as the one after it, so steady use counts strongly and a use long ago fades. A
 * round's size and the rounds a reply takes come from the replies' own usage. A short chat lets a big skill go soon
 * (opening it again is cheap); a long one keeps what it goes on using; a small skill stays cheaply.
 */
export function keepOpen(messages: Reply[], used: (m: Reply) => boolean, cost: number): boolean {
  const replies = messages.filter((m) => m.role === 'assistant')
  const first = replies.findIndex(used)
  if (first < 0) return false
  const since = replies.slice(first).reverse()
  let weight = 1
  let total = 0
  let uses = 0
  let rounds = 0
  for (const m of since) {
    total += weight
    if (used(m)) uses += weight
    rounds += weight * Math.max(1, m.usage?.calls ?? 1)
    weight /= 2
  }
  const last = since[0]!.usage
  const round = last?.calls ? last.input / last.calls : FIRST_ROUND_TOKENS + messages.reduce((n, m) => n + (m.text?.length ?? 0), 0) / 4
  return (uses / total) * round > cost * (rounds / total)
}

/** Whether the next reply starts with web search on (it was used when a reply cited the web). */
export const keepSearching = (messages: Reply[]): boolean => keepOpen(messages, (m) => !!m.sources?.length, SEARCH_TOOL_TOKENS)

/** The skills (or plugins) the chat's replies opened or used (their cards), newest first, each once. */
export function usedBefore(messages: Reply[], kind = 'skill', title = 'Followed a skill'): string[] {
  const out: string[] = []
  for (const m of messages.filter((x) => x.role === 'assistant').reverse())
    for (const r of m.toolRuns ?? []) if (r.kind === kind && r.title === title && r.output && !out.includes(r.output)) out.push(r.output)
  return out
}

/** Whether a reply opened or used one skill (or plugin): its card. */
export const usedIt =
  (name: string, kind = 'skill', title = 'Followed a skill') =>
  (m: Reply): boolean =>
    !!m.toolRuns?.some((r) => r.kind === kind && r.title === title && r.output === name)

/** What keeping something open adds to each round, in tokens: its text and its tools' specs (about 4 characters a token). */
export const tokensOf = (text: string, tools: LocalTool[] = []): number =>
  (text.length + tools.reduce((n, t) => n + t.name.length + t.description.length + JSON.stringify(t.parameters).length, 0)) / 4
