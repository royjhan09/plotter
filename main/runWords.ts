import { app } from 'electron'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { RunStory, RunWords } from '../shared/api'
import { writeAtomic } from './files'

/**
 * A run in plain words (Analysis › Runs, a run opened): what was asked and what came of it, and each thing asked for
 * met or not, with how we know. One small call, only when the user presses for it, kept per run and made again only
 * after a later turn; it reads the run's story as a short brief (the ask, the report, verdicts, failed checks), never
 * the steps or the chat.
 */

/** The brief's parts, cut to these many characters. */
const ASKED_CHARS = 1500
const REPORT_CHARS = 1800
/** At most this many points, and failed commands named per turn. */
export const WORDS_POINTS = 6
const FAILS_NAMED = 3

/** For the model only: what to write and the JSON it answers with. */
export const WORDS_GUIDE = `Explain one AI coding run to someone who never saw the code. Plain words; no file names, code, flags, ids or hashes.
Answer JSON only: {"asked": str, "outcome": str, "points": [{"asked": str, "status": "met"|"not_met"|"unclear", "why": str, "basis": "checked"|"verdict"|"own_word"}]}
- asked: one sentence, what it was asked to do. outcome: one sentence, what came of it.
- points: each separate thing asked for (at most ${WORDS_POINTS}), in the order asked; asked: a few words; why: at most 15 words.
- status: met only if the report or a check shows it; not_met if it did not or said it could not; unclear if nothing shows.
- basis: verdict when a reviewer's verdict covers it (a reviewer's not_yet outweighs the run's own checks); checked when a check the run wrote shows it; own_word when only its report says so.`

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)

/** The brief the model reads: the ask, the report, then each turn's verdict, outcome and failed checks in a line or two. */
export function wordsBrief(s: RunStory): string {
  const turns = s.turns.map((t, i) => {
    const runs = t.moments.filter((m) => m.kind === 'run')
    const failed = runs.filter((m) => m.ok === false)
    const parts = [
      `Turn ${i + 1}: ${t.ask}`,
      `ended ${t.state}`,
      t.check ? `reviewer: ${t.check.verdict} (${t.check.why})` : '',
      runs.length ? `checks and commands: ${runs.length - failed.length} passed, ${failed.length} failed${failed.length ? ` (${failed.slice(0, FAILS_NAMED).map((m) => m.text).join('; ')})` : ''}` : ''
    ]
    return parts.filter(Boolean).join(' · ')
  })
  return [`ASKED:\n${cut(s.goal, ASKED_CHARS)}`, `ITS REPORT (${s.result.state}):\n${cut(s.result.answer, REPORT_CHARS)}`, `TURNS:\n${turns.join('\n')}`].join('\n\n')
}

/** The model's answer as RunWords, or null when it is not one (nothing half-made is kept). */
export function wordsOf(raw: Record<string, unknown>, forTurn: number): RunWords | null {
  const text = (v: unknown, n: number): string => (typeof v === 'string' ? cut(v.trim(), n) : '')
  const asked = text(raw['asked'], 300)
  const outcome = text(raw['outcome'], 300)
  if (!asked || !outcome || !Array.isArray(raw['points'])) return null
  const points = (raw['points'] as Record<string, unknown>[])
    .map((p) => ({
      asked: text(p?.['asked'], 120),
      status: (['met', 'not_met', 'unclear'].includes(p?.['status'] as string) ? p['status'] : 'unclear') as RunWords['points'][number]['status'],
      why: text(p?.['why'], 200),
      basis: (['checked', 'verdict', 'own_word'].includes(p?.['basis'] as string) ? p['basis'] : 'own_word') as RunWords['points'][number]['basis']
    }))
    .filter((p) => p.asked)
    .slice(0, WORDS_POINTS)
  return { asked, outcome, points, for: forTurn }
}

const wordsPath = (chatId: string): string => join(app.getPath('userData'), 'run-words', `${chatId.replace(/[^\w-]/g, '')}.json`)

/** The kept words for a run, while they are still for its last turn. */
export function keptWords(chatId: string, forTurn: number): RunWords | null {
  try {
    const w = JSON.parse(readFileSync(wordsPath(chatId), 'utf8')) as RunWords
    return w.for === forTurn ? w : null
  } catch {
    return null
  }
}

/** Writes the run's words with one small call and keeps them. */
export async function makeWords(chatId: string, story: RunStory): Promise<RunWords> {
  const forTurn = story.turns.at(-1)?.at ?? 0
  const { oneJson } = await import('./openai')
  const w = wordsOf(await oneJson(WORDS_GUIDE, wordsBrief(story), 'analysis:words'), forTurn)
  if (!w) throw new Error('Could not put this run in plain words. Try again.')
  writeAtomic(wordsPath(chatId), JSON.stringify(w))
  return w
}
