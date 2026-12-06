import type { ReplyUsage } from '../../shared/api'

/** A token count as people read it: 840, 12.4k, 1.3M. */
export function tokenCount(n: number): string {
  if (n < 1000) return String(Math.round(n))
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}k`
  return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
}

/** A cost estimate in dollars: $0.04, $1.23, $12. */
export const dollars = (usd: number): string => (usd < 10 ? `$${usd.toFixed(2)}` : `$${Math.round(usd)}`)

/** What a reply or run took, in words for its tooltip: its calls, input (how much was cached) and output, and whose
 *  money it is. */
export function usageTitle(u: ReplyUsage, who: 'chatgpt' | 'claude'): string {
  const input = `input ${tokenCount(u.input)}${u.cached ? ` (${tokenCount(u.cached)} cached)` : ''}`
  const head = who === 'claude' ? `${u.calls} turn${u.calls === 1 ? '' : 's'}` : `${u.calls} call${u.calls === 1 ? '' : 's'}`
  const whose =
    who === 'claude'
      ? u.costUsd !== undefined
        ? `Claude Code’s estimate at API prices: ${dollars(u.costUsd)}. On a Claude plan it counts toward the plan’s limits instead.`
        : 'On a Claude plan it counts toward the plan’s limits.'
      : 'On your ChatGPT plan: counts toward its limits, no charge per token.'
  return `${head} · ${input} · output ${tokenCount(u.output)}\n${whose}`
}
