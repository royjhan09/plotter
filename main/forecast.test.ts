import { describe, expect, it } from 'vitest'
import { chatgptForecast, claudeForecast } from './forecast'

const H = 3_600_000
const NOW = new Date(2026, 11, 9, 15, 0).getTime()

describe('plan forecast', () => {
  it('carries a Claude window on from its last report and says when it fills at the recent rate', () => {
    // reported at 14:00: 40% of a 5-hour window that began at 12:00, after 400k tokens (1% per 10k)
    const spent = (a: number, b: number): number => (b <= NOW - H ? 400_000 : a >= NOW - H ? 100_000 : 500_000)
    const f = claudeForecast('five_hour', { used: 0.4, resetsAt: NOW + 2 * H }, NOW - H, spent, 200_000, NOW)!
    expect(f.used).toBeCloseTo(0.5)
    // 50% left at 20% an hour: 2.5 hours, after the reset at 17:00
    expect(f.fullAt).toBeUndefined()
    expect(f.ahead).toBeCloseTo(0.9)
    const fast = claudeForecast('five_hour', { used: 0.4, resetsAt: NOW + 2 * H }, NOW - H, spent, 500_000, NOW)!
    expect(fast.fullAt).toBe(NOW + H)
  })

  it('leaves a reset window out and keeps an unknown one as reported', () => {
    expect(claudeForecast('five_hour', { used: 0.9, resetsAt: NOW - 1 }, NOW - H, () => 1, 1, NOW)).toBeUndefined()
    expect(claudeForecast('odd_window', { used: 0.3, resetsAt: NOW + H }, NOW - H, () => 1, 1, NOW)).toEqual({ who: 'claude', window: 'odd_window', used: 0.3, resetsAt: NOW + H })
  })

  it('learns the ChatGPT limit from past refusals, and a rate under it never fills a rolling window', () => {
    expect(chatgptForecast(100_000, { n: 0, sum: 0 }, 50_000, undefined, NOW).used).toBeUndefined()
    const f = chatgptForecast(600_000, { n: 2, sum: 2_000_000 }, 300_000, undefined, NOW)
    expect([f.limit, f.used, f.fullAt]).toEqual([1_000_000, 0.6, NOW + (400_000 / 300_000) * H])
    expect(chatgptForecast(600_000, { n: 2, sum: 2_000_000 }, 100_000, undefined, NOW).fullAt).toBeUndefined()
    expect(chatgptForecast(0, { n: 0, sum: 0 }, 0, NOW - H, NOW)).toMatchObject({ used: 1, fullAt: NOW - H })
  })
})
