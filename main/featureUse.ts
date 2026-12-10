import type { Features, FeatureUse, FeaturesSummary, UsagePart } from '../shared/api'
import type { EventDay } from './eventSummary'

/**
 * Each built-in feature's use (Analysis › Features): the parts it adds to a ChatGPT call while on (from the usage
 * record: how many replies carried them, how many used them, their tokens) and the events that show it opened (from
 * the event record). The table is the one place that says which parts and events belong to which feature.
 */
const OWN: Record<keyof Features, { parts: string[]; events: string[] }> = {
  webSearch: { parts: ['web'], events: [] },
  memory: { parts: ['decide', 'decided-now'], events: ['open|settings:memory'] },
  python: { parts: ['python'], events: [] },
  canvas: { parts: ['canvas'], events: [] },
  mapper: { parts: ['guests', 'workflow', 'workflow-role', 'follow', 'follow-now', 'follow-check'], events: ['use|feature:workflow'] },
  prototypes: { parts: ['flow', 'prototype'], events: ['use|feature:build', 'use|feature:board'] },
  lab: { parts: ['lab'], events: ['open|settings:lab'] },
  pixel: { parts: ['pixel'], events: ['open|library:sprites'] },
  way: { parts: ['way'], events: ['use|feature:way'] }
}

export function featureUse(features: Features, parts: UsagePart[], events: EventDay, since?: string): FeaturesSummary {
  const byName = new Map(parts.map((p) => [p.name, p]))
  const rows: FeatureUse[] = (Object.keys(OWN) as (keyof Features)[]).map((key) => {
    const mine = OWN[key].parts.flatMap((n) => byName.get(n) ?? [])
    const seen = OWN[key].events.flatMap((k) => events[k] ?? [])
    const seenAt = Math.max(0, ...seen.map((e) => e.seenAt))
    return {
      key,
      on: features[key],
      // the parts ride on the same replies: the most any part was carried on, and the most any was used in
      replies: Math.max(0, ...mine.map((p) => p.replies)),
      used: Math.max(0, ...mine.map((p) => p.used ?? 0)),
      tokens: mine.reduce((n, p) => n + p.tokens, 0),
      opens: seen.reduce((n, e) => n + e.n, 0),
      ...(seenAt ? { seenAt } : {})
    }
  })
  const pages = Object.entries(events)
    .filter(([k]) => k.startsWith('open|') || k.startsWith('use|'))
    .map(([k, r]) => ({ kind: k.slice(0, k.indexOf('|')) as 'open' | 'use', name: k.slice(k.indexOf('|') + 1), n: r.n, seenAt: r.seenAt }))
    .sort((a, b) => b.n - a.n)
  return { features: rows, pages, ...(since ? { since } : {}) }
}
