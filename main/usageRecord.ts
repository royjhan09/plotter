import { app } from 'electron'
import { existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { callRecord } from './callRecord'
import { rollUp, USAGE_DAY_VERSION, type UsageDay } from './usageSummary'
import { getChat, listChats } from './store'
import type { UsageCall } from '../shared/api'

/**
 * Plotter's usage record: every ChatGPT call and Claude Code turn, with what it sent by part and what it used,
 * kept 28 days in detail, and each finished day summed once into a rollup that stays. Both copies of Plotter (the
 * desktop app and the dev view) write to it. The plan meter and Settings › Analysis read the rollups and today's lines;
 * no model is asked.
 */
const dir = (): string => join(app.getPath('userData'), 'usage')
export const usageRecord = callRecord<UsageCall, UsageDay>(dir, { rollup: { version: USAGE_DAY_VERSION, make: rollUp } })

/**
 * Claude Code turns saved in chats before the record began (the last four weeks) go into it, once. A turn saved
 * before each answer showed its own cost carries its session's running total, so its own is the step from the turn
 * before it in that chat.
 */
export function seedClaudeTurns(): void {
  const done = join(dir(), 'claude-seeded')
  if (existsSync(done)) return
  const since = Date.now() - 28 * 86_400_000
  for (const c of listChats()) {
    if (c.updatedAt < since) continue
    const chat = getChat(c.id)
    if (!chat) continue
    const build = !!(chat.follow ?? (chat.parentId ? getChat(chat.parentId)?.follow : undefined))
    let before = 0
    for (const m of chat.messages) {
      const u = m.cc?.usage
      if (m.role !== 'assistant' || !u || u.costUsd === undefined) continue
      const own = u.sessionCostUsd !== undefined ? u.costUsd : u.costUsd >= before ? u.costUsd - before : u.costUsd
      if (u.sessionCostUsd === undefined) before = u.costUsd
      if (m.at < since) continue
      usageRecord.add({ at: m.at, who: 'claude', tag: build ? 'claude-code:build' : 'claude-code', chat: chat.id, reply: m.id, calls: u.calls, input: u.input, cached: u.cached, output: u.output, costUsd: own })
    }
  }
  usageRecord.flush()
  mkdirSync(dir(), { recursive: true })
  writeFileSync(done, '')
}
