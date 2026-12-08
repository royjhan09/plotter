import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'

const dir = mkdtempSync(join(tmpdir(), 'plan-usage-'))
const shown: string[] = []
vi.mock('electron', () => ({
  app: { getPath: () => dir },
  BrowserWindow: { getAllWindows: () => [] },
  Notification: class {
    static isSupported = (): boolean => true
    constructor(private o: { title: string }) {}
    on(): void {}
    show(): void {
      shown.push(this.o.title)
    }
  }
}))
const chats = vi.hoisted(() => ({ list: [] as { id: string; updatedAt: number }[], byId: {} as Record<string, unknown> }))
vi.mock('./store', () => ({ listChats: () => chats.list, getChat: (id: string) => chats.byId[id] ?? null }))

const fresh = async (): Promise<typeof import('./planUsage')> => {
  vi.resetModules()
  return import('./planUsage')
}

beforeEach(() => {
  rmSync(join(dir, 'plan-usage.json'), { force: true })
  shown.length = 0
  chats.list = []
  chats.byId = {}
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('plan usage', () => {
  it('starts the week from the ChatGPT replies saved in chats, leaving Claude Code’s out', async () => {
    const now = Date.now()
    chats.list = [{ id: 'a', updatedAt: now }]
    chats.byId.a = {
      messages: [
        { role: 'assistant', at: now - 60 * 60_000, usage: { calls: 3, input: 1000, cached: 0, output: 50 } },
        { role: 'assistant', at: now - 30 * 60_000, usage: { calls: 9, input: 9000, cached: 0, output: 10, costUsd: 0.2 } },
        { role: 'assistant', at: now - 6 * 3_600_000, usage: { calls: 1, input: 200, cached: 0, output: 0 } }
      ]
    }
    const p = await fresh()
    expect(p.planUsage().chatgpt).toEqual({ spent5h: 1050, spentWeek: 1250 })
  })

  it('keeps a ChatGPT limit until a call goes through, telling the desktop once', async () => {
    const p = await fresh()
    p.chatgptLimit()
    p.chatgptLimit()
    expect(p.planUsage().chatgpt.limitAt).toBeTypeOf('number')
    expect(shown).toEqual(['ChatGPT plan limit reached'])
    p.chatgptSpent(500)
    p.chatgptSpent(300)
    expect(p.planUsage().chatgpt).toEqual({ spent5h: 800, spentWeek: 800 })
  })

  it('reads Claude Code’s windows, keeping one it did not report until it resets', async () => {
    const p = await fresh()
    const soon = Math.floor(Date.now() / 1000) + 3600
    p.claudeLimits({ status: 'allowed', rateLimitType: 'five_hour', resetsAt: soon, utilization: 0.4 })
    p.claudeLimits({ status: 'allowed_warning', rateLimitType: 'seven_day', unifiedWindows: { seven_day: { utilization: 0.81, resetsAt: soon + 86400, status: 'allowed_warning' } } })
    const c = p.planUsage().claude
    expect(c.status).toBe('allowed_warning')
    expect(c.windows.five_hour).toEqual({ used: 0.4, resetsAt: soon * 1000, status: 'allowed' })
    expect(c.windows.seven_day).toEqual({ used: 0.81, resetsAt: (soon + 86400) * 1000, status: 'allowed_warning' })
    expect(shown).toEqual([])
    p.claudeLimits({ status: 'rejected', rateLimitType: 'five_hour', resetsAt: soon, utilization: 1 })
    expect(shown).toEqual(['Claude plan limit reached'])
  })

  it('reads what the other copy of Plotter wrote', async () => {
    const a = await fresh()
    a.chatgptSpent(100)
    const b = await fresh()
    expect(b.planUsage().chatgpt.spentWeek).toBe(100)
  })
})
