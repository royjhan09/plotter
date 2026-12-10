import { describe, expect, it } from 'vitest'
import { costsOf, withFound } from './costs'
import { rollEvents } from './eventSummary'

describe('costs', () => {
  it('sums paid calls by service, with dollars only where they were given, and per day', () => {
    const one = rollEvents([
      { at: 1, kind: 'paid', name: 'pixellab', ms: 4000, ok: true, usd: 0.01 },
      { at: 2, kind: 'paid', name: 'pixellab', ms: 8000, ok: false },
      { at: 3, kind: 'paid', name: 'elevenlabs', ms: 2000, ok: true },
      { at: 4, kind: 'open', name: 'market' }
    ])
    const two = rollEvents([{ at: 5, kind: 'paid', name: 'elevenlabs', ms: 6000, ok: true }])
    const s = costsOf([{ day: '2026-12-08', r: one }, { day: '2026-12-09', r: two }], ['2026-12-07', '2026-12-08', '2026-12-09'], (id) => ({ name: id.toUpperCase(), ...(id === 'pixellab' ? { site: 'https://p' } : {}) }), { usd: 42, tokens: 9 })
    expect(s.services).toEqual([
      { id: 'pixellab', name: 'PIXELLAB', site: 'https://p', calls: 2, fails: 1, ms: 6000, slowest: 8000, usd: 0.01 },
      { id: 'elevenlabs', name: 'ELEVENLABS', calls: 2, fails: 0, ms: 4000, slowest: 6000, usd: 0 }
    ])
    expect(s.perDay).toEqual([
      { day: '2026-12-07', calls: 0, usd: 0 },
      { day: '2026-12-08', calls: 3, usd: 0.01 },
      { day: '2026-12-09', calls: 1, usd: 0 }
    ])
    expect(s.claude).toEqual({ usd: 42, tokens: 9 })
  })

  it('lists the paid services found in its code: joined to what was recorded, else with no calls yet', () => {
    const recorded = { services: [{ id: 'openai', name: 'openai', calls: 3, fails: 0, ms: 900, slowest: 1200, usd: 0 }], perDay: [], claude: { usd: 0, tokens: 0 } }
    const found = [
      { id: 'openai', name: 'OpenAI', site: 'https://openai.com/api/pricing', where: ['server/ai.ts'], server: true },
      { id: 'elevenlabs', name: 'ElevenLabs', site: 'https://elevenlabs.io/pricing', where: ['src/voice.ts'], server: false }
    ]
    expect(withFound(recorded, found).services).toEqual([
      { ...recorded.services[0], where: ['server/ai.ts'], site: 'https://openai.com/api/pricing' },
      { id: 'elevenlabs', name: 'ElevenLabs', site: 'https://elevenlabs.io/pricing', calls: 0, fails: 0, ms: 0, slowest: 0, usd: 0, where: ['src/voice.ts'] }
    ])
  })
})
