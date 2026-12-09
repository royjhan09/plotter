import { app } from 'electron'
import { join } from 'node:path'
import { callRecord } from './callRecord'
import type { UsageCall } from '../shared/api'

/**
 * Plotter's usage record: every ChatGPT call and Claude Code turn, with what it sent by part and what it used,
 * kept 28 days in detail (then daily totals by what it was for). Both copies of Plotter (the desktop app and the dev
 * view) write to it. The plan meter counts from it, and the usage page reads it; no model is asked.
 */
export const usageRecord = callRecord<UsageCall>(() => join(app.getPath('userData'), 'usage'), {
  key: (e) => `${e.who}:${e.tag}`,
  numbers: (e) => ({ calls: e.calls ?? 1, input: e.input, cached: e.cached, output: e.output, ...(e.costUsd ? { costUsd: e.costUsd } : {}) })
})
