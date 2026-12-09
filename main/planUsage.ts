import { app, BrowserWindow, Notification } from 'electron'
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { writeAtomic } from './files'
import { getChat, listChats } from './store'
import { usageRecord } from './usageRecord'
import { dayOf } from './callRecord'
import type { PlanUsage, PlanWho, PlanWindow } from '../shared/api'

/**
 * How much of the user's plans is used, as far as Plotter can know it.
 * - Claude: Claude Code reports each limit window (used, resets at) with every run (stream-json `rate_limit_event`).
 * - ChatGPT: plan sharing reports no usage (developers.openai.com/siwc), only an error when the limit is hit; so
 *   Plotter keeps when that happened, and counts what it sent itself in the last 5 hours and 7 days from its usage
 *   record (usageRecord.ts).
 * Kept in one small file both copies of Plotter (the desktop app and the dev view) share.
 */

const HOUR = 3_600_000
const WEEK = 7 * 24 * HOUR
interface Stored {
  chatgpt: { limitAt?: number }
  claude: PlanUsage['claude']
}

let emitter: (u: PlanUsage) => void = () => undefined
export const setPlanEmitter = (fn: (u: PlanUsage) => void): void => {
  emitter = fn
}

const file = (): string => join(app.getPath('userData'), 'plan-usage.json')
let state: Stored = { chatgpt: {}, claude: { windows: {} } }
let stamp = ''

/** The file as the other copy may have left it (read again only when its time or size changed). */
function load(): Stored {
  try {
    const st = statSync(file())
    const now = `${st.mtimeMs}:${st.size}`
    if (now !== stamp) {
      const read = JSON.parse(readFileSync(file(), 'utf8')) as Partial<Stored> & { chatgpt?: { calls?: [number, number][] } }
      const { calls, ...chatgpt } = read.chatgpt ?? {}
      state = { chatgpt, claude: { windows: {}, ...read.claude } }
      stamp = now
      // the week the file counted itself (a minute to an entry) moves into the usage record, once
      if (calls) {
        for (const [at, tokens] of calls) usageRecord.add({ at, who: 'chatgpt', tag: 'earlier', input: tokens, cached: 0, output: 0 })
        usageRecord.flush()
        save(state)
      }
    }
  } catch {
    // none yet: the week so far comes from the replies saved in chats, once
    if (!stamp) seedFromChats()
  }
  return state
}

/** The ChatGPT replies saved in this week's chats (Claude Code's carry a cost estimate) go into the usage record, once. */
function seedFromChats(): void {
  stamp = 'seeded'
  const since = Date.now() - WEEK
  if (usageRecord.since(since).some((e) => e.who === 'chatgpt')) return
  for (const c of listChats()) {
    if (c.updatedAt < since) continue
    for (const m of getChat(c.id)?.messages ?? []) {
      if (m.role !== 'assistant' || !m.usage || m.usage.costUsd !== undefined || m.at < since) continue
      usageRecord.add({ at: m.at, who: 'chatgpt', tag: 'earlier', chat: c.id, calls: m.usage.calls, input: m.usage.input, cached: m.usage.cached, output: m.usage.output })
    }
  }
  usageRecord.flush()
}

function save(next: Stored): void {
  state = next
  writeAtomic(file(), JSON.stringify(next))
  try {
    const st = statSync(file())
    stamp = `${st.mtimeMs}:${st.size}`
  } catch {
    // written next time
  }
  emitter(planUsage())
}

export function planUsage(): PlanUsage {
  const s = load()
  const now = Date.now()
  let spent5h = 0
  for (const e of usageRecord.since(now - 5 * HOUR)) if (e.who === 'chatgpt') spent5h += e.input + e.output
  // the week by the hour from each day's rollup (the hour it began in counts whole), so no week of lines is read
  let spentWeek = 0
  for (const { day, r } of usageRecord.rollups(dayOf(now - WEEK))) {
    const [y, m, d] = day.split('-').map(Number)
    r.hours.chatgpt?.tokens.forEach((t, h) => {
      if (new Date(y!, m! - 1, d!, h + 1).getTime() > now - WEEK) spentWeek += t
    })
  }
  return { chatgpt: { ...(s.chatgpt.limitAt ? { limitAt: s.chatgpt.limitAt } : {}), spent5h, spentWeek }, claude: s.claude }
}

/** Shown on the desktop when the window is not in front, so a limit hit in a chat nobody watches is still seen. */
function tell(who: PlanWho): void {
  if (!Notification.isSupported()) return
  const win = BrowserWindow.getAllWindows()[0]
  if (win?.isFocused()) return
  const name = who === 'chatgpt' ? 'ChatGPT' : 'Claude'
  const note = new Notification({ title: `${name} plan limit reached`, body: `${who === 'chatgpt' ? 'Replies' : 'Claude Code'} in Plotter stop until it resets.` })
  note.on('click', () => {
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  note.show()
}

/** A call on the ChatGPT plan went through (its tokens are in the usage record): the limit is not hit (any more). */
export function chatgptSpent(): void {
  const s = load()
  if (s.chatgpt.limitAt) save({ ...s, chatgpt: {} })
  else emitter(planUsage())
}

/** The ChatGPT plan refused a call for its usage limit. */
export function chatgptLimit(): void {
  const s = load()
  if (s.chatgpt.limitAt) return
  save({ ...s, chatgpt: { ...s.chatgpt, limitAt: Date.now() } })
  tell('chatgpt')
}

/** Claude Code's `rate_limit_event` (its rate_limit_info): each window it reported, and the plan's status. */
export function claudeLimits(info: unknown): void {
  if (!info || typeof info !== 'object') return
  const i = info as { status?: string; rateLimitType?: string; resetsAt?: number; utilization?: number; unifiedWindows?: Record<string, { utilization?: number; resetsAt?: number; status?: string }> }
  const s = load()
  const windows: Record<string, PlanWindow> = {}
  // a window it did not report this time keeps what it last said, until that window resets
  for (const [k, w] of Object.entries(s.claude.windows)) if (!w.resetsAt || w.resetsAt > Date.now()) windows[k] = w
  const put = (k: string, w: { utilization?: number; resetsAt?: number; status?: string }): void => {
    if (typeof w.utilization !== 'number') return
    windows[k] = { used: w.utilization, ...(w.resetsAt ? { resetsAt: w.resetsAt * 1000 } : {}), ...(w.status ? { status: w.status } : {}) }
  }
  for (const [k, w] of Object.entries(i.unifiedWindows ?? {})) put(k, w)
  if (i.rateLimitType && !i.unifiedWindows?.[i.rateLimitType]) put(i.rateLimitType, i)
  const was = s.claude.status
  save({ ...s, claude: { at: Date.now(), ...(i.status ? { status: i.status } : {}), windows } })
  if (i.status === 'rejected' && was !== 'rejected') tell('claude')
}
