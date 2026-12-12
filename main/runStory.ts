import type { Chat, ChatMessage, ClaudeCodeStep, RunPhase, RunStory, RunTurn } from '../shared/api'
import type { StepCheck } from '../shared/workflow'

/**
 * A run told whole for Analysis › Runs: its goal (the first ask), its result (the last answer and how it ended) and
 * each turn on the way, worked out from what the chats already keep (each reply's steps, commands and their results),
 * with no model call. Kept small, so a removed chat's story can be kept beside its cost.
 */

/** How much of each text is kept. */
const GOAL_CHARS = 1500
const RESULT_CHARS = 1500
const ASK_CHARS = 240
const ANSWER_CHARS = 400
const MOMENT_CHARS = 140
/** The newest this many turns, and at most this many moments a turn (failures first, then commands, then the rest). */
export const STORY_TURNS = 30
export const TURN_MOMENTS = 40

/** Text as plain words: a reply's Markdown marks (bold, code, headings, list dashes, link brackets) left out. */
export const plain = (s: string): string =>
  s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(#{1,6}|[-*+]|\d+\.)\s+/gm, '')
    .replace(/(\*\*|__|`)/g, '')

/** A text cut to n characters on one line; prose loses its Markdown marks, a command or path keeps every character. */
const cut = (s: string, n: number, prose = true): string => {
  const t = (prose ? plain(s) : s).replace(/\s+/g, ' ').trim()
  return t.length > n ? `${t.slice(0, n - 1)}…` : t
}

/**
 * Prose kept with its shape, for a goal or a result: a line a paragraph, a list item as "- " and its words, Markdown
 * marks and code blocks left out, cut to n characters at a line where it can be.
 */
export function lines(s: string, n: number): string {
  const out: string[] = []
  let size = 0
  for (const line0 of s.replace(/```[\s\S]*?```/g, '').split(/\r?\n/)) {
    // a numbered point written in bold (**1. Title:** …) is a point too
    const raw = line0.replace(/^(\s*)(\*\*|__)(?=(\d+[.)]|[-*+])\s)/, '$1')
    const item = /^\s*([-*+]|\d+[.)])\s+/.test(raw)
    const text = plain(raw.replace(/^\s*([-*+]|\d+[.)])\s+/, '')).replace(/\s+/g, ' ').trim()
    if (!text) continue
    const line = item ? `- ${text}` : text
    if (size + line.length > n) {
      if (!out.length) out.push(`${line.slice(0, n - 1)}…`)
      break
    }
    out.push(line)
    size += line.length + 1
  }
  return out.join('\n')
}

/** A command or path without the project's folder (as Windows, forward slashes or Git Bash write it), and a leading cd into it. */
export function withoutFolder(text: string, folders: string[]): string {
  let t = text
  for (const f of folders.filter(Boolean)) {
    const fwd = f.replace(/\\/g, '/').replace(/\/+$/, '')
    const bash = fwd.replace(/^([A-Za-z]):/, (_, d: string) => `/${d.toLowerCase()}`)
    for (const v of [f.replace(/[\\/]+$/, ''), fwd, bash]) t = t.replace(new RegExp(`${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}[\\\\/]?`, 'gi'), '')
  }
  return t.replace(/^cd\s+("[^"]*"|\S*)\s*(&&|;)\s*/, '').replace(/(^|\s)-C\s+(?=\s)/, '$1').replace(/\s{2,}/g, ' ').trim() || text
}

/** What a step was doing, from how Plotter describes it (describeTool). */
export function phaseOf(s: Pick<ClaudeCodeStep, 'kind' | 'text'>): RunPhase {
  if (s.kind === 'image') return 'look'
  if (s.kind === 'text') return 'say'
  const t = s.text
  if (/^(Read|Search for|Find files|Look up its tools|Open|Search the web)\b/.test(t)) return 'read'
  if (/^(Edit|Write)\b/.test(t)) return 'edit'
  if (/^Run\b/.test(t)) return 'run'
  if (/^Used tool: (play|look|screenshot|view)/i.test(t)) return 'look'
  return 'other'
}

/** One turn's steps as time by kind (in order, runs of one kind merged), counts and the moments that mattered. */
export function turnSteps(steps: ClaudeCodeStep[], endedAt: number, folders: string[] = []): Pick<RunTurn, 'phases' | 'counts' | 'moments'> {
  const phases: RunTurn['phases'] = []
  const counts: RunTurn['counts'] = {}
  const edits = new Map<string, { at: number; n: number }>()
  const runs: RunTurn['moments'] = []
  let pictures: { at: number; n: number } | null = null
  steps.forEach((s, i) => {
    const kind = phaseOf(s)
    counts[kind] = (counts[kind] ?? 0) + 1
    const ms = Math.max(0, (steps[i + 1]?.at ?? endedAt) - s.at)
    const last = phases[phases.length - 1]
    if (last?.kind === kind) last.ms += ms
    else phases.push({ kind, ms })
    if (kind === 'edit') {
      const file = s.text.replace(/^(Edit|Write) /, '')
      const e = edits.get(file)
      if (e) e.n++
      else edits.set(file, { at: s.at, n: 1 })
    } else if (kind === 'run') runs.push({ at: s.at, kind, text: cut(withoutFolder(s.text.replace(/^Run /, ''), folders), MOMENT_CHARS, false), ...(s.result ? { ok: s.result.ok } : {}) })
    else if (kind === 'look') pictures = pictures ? { at: pictures.at, n: pictures.n + 1 } : { at: s.at, n: 1 }
  })
  const changed: RunTurn['moments'] = [...edits].map(([file, e]) => ({ at: e.at, kind: 'edit' as const, text: cut(withoutFolder(file, folders), MOMENT_CHARS, false), ...(e.n > 1 ? { n: e.n } : {}) }))
  const look = pictures as { at: number; n: number } | null
  const all = [...runs, ...changed, ...(look ? [{ at: look.at, kind: 'look' as const, text: 'Looked at it', n: look.n }] : [])]
  // past the cap: failed runs first, then runs, then the rest, shown in time order
  const rank = (m: RunTurn['moments'][number]): number => (m.ok === false ? 0 : m.kind === 'run' ? 1 : 2)
  const kept = all.length > TURN_MOMENTS ? [...all].sort((a, b) => rank(a) - rank(b)).slice(0, TURN_MOMENTS) : all
  return { phases: phases.filter((p) => p.ms > 0 || phases.length === 1), counts, moments: kept.sort((a, b) => a.at - b.at) }
}

const stateOf = (m: ChatMessage): RunTurn['state'] =>
  m.blocked ? 'blocked' : m.cc ? (m.cc.state === 'done' ? 'done' : m.cc.state) : m.error ? (m.error === 'Stopped.' ? 'stopped' : 'failed') : m.partial ? 'stopped' : 'done'

/** A chat's turns: each reply with the ask before it (a reply whose steps another chat keeps is that chat's). */
export function chatTurns(chat: Chat, checkOf: (step: string) => StepCheck | undefined = () => undefined): RunTurn[] {
  const out: RunTurn[] = []
  let ask: ChatMessage | null = null
  for (const m of chat.messages) {
    if (m.event) continue
    if (m.role === 'user') {
      ask = m
      continue
    }
    if (m.role !== 'assistant' || m.log) continue
    const startedAt = m.cc?.startedAt ?? ask?.at ?? m.at
    const endedAt = m.cc?.endedAt ?? m.at
    const step = ask?.step
    const usage = m.cc?.usage ?? m.usage
    const check = step ? checkOf(step.label) : undefined
    out.push({
      at: startedAt,
      ask: step ? `Step ${step.n} of ${step.of}: ${step.label}${step.again ? ' (again)' : ''}` : cut(ask?.text ?? '', ASK_CHARS),
      answer: cut(m.blocked ? `${m.blocked}` : m.text || m.error || '', ANSWER_CHARS),
      state: stateOf(m),
      ms: Math.max(0, endedAt - startedAt),
      ...(usage?.costUsd !== undefined ? { costUsd: usage.costUsd } : {}),
      ...(usage ? { calls: usage.calls } : {}),
      ...(check ? { check: { verdict: check.verdict, why: cut(check.why, ANSWER_CHARS) } } : {}),
      ...turnSteps(m.cc?.steps ?? [], endedAt, chat.cc?.folder ? [chat.cc.folder] : [])
    })
  }
  return out
}

/** A run's story: the chat and the chats under it that count as it (Claude Code's logs), turns in time order. */
export function storyOf(head: Chat, under: Chat[], checkOf?: (step: string) => StepCheck | undefined): RunStory {
  const turns = [head, ...under].flatMap((c) => chatTurns(c, checkOf)).sort((a, b) => a.at - b.at)
  const firstAsk = [head, ...under].flatMap((c) => c.messages.filter((m) => m.role === 'user' && !m.event)).sort((a, b) => a.at - b.at)[0]
  const last = turns[turns.length - 1]
  const lastReply = [head, ...under].flatMap((c) => c.messages.filter((m) => m.role === 'assistant' && !m.event && !m.log)).sort((a, b) => a.at - b.at).at(-1)
  return {
    chatId: head.id,
    title: head.title,
    goal: lines(firstAsk?.text ?? '', GOAL_CHARS),
    result: { answer: lastReply ? lines(lastReply.blocked ?? (lastReply.text || lastReply.error || ''), RESULT_CHARS) : '', state: last?.state ?? 'done' },
    turns: turns.slice(-STORY_TURNS)
  }
}
