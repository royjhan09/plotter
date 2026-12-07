/**
 * A reply's ```ask block: the questions the AI needs the user to settle before it goes on, each with a few options to
 * click and its own pick. The answer goes back as the user's message, one line a question ("Mood: Sleepy boarding
 * house"), then anything they wrote themselves; the card reads its picks back from that message.
 */

export interface AskOption {
  label: string
  note?: string
}

export interface AskQuestion {
  q: string
  options: AskOption[]
  /** The option the AI would choose. */
  pick?: number
}

const clip = (v: unknown, n: number): string => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n)

/** The block's questions (up to 3, 2–4 options each), or null when it is not a list of them. */
export function parseAsk(src: string): AskQuestion[] | null {
  try {
    const raw: unknown = JSON.parse(src)
    const list: unknown[] = Array.isArray(raw) ? raw : Array.isArray((raw as { questions?: unknown })?.questions) ? (raw as { questions: unknown[] }).questions : []
    const out: AskQuestion[] = []
    for (const x of list) {
      if (!x || typeof x !== 'object') continue
      const r = x as Record<string, unknown>
      const q = clip(r['q'] ?? r['question'], 80).replace(/[?？]$/, '')
      const options = (Array.isArray(r['options']) ? r['options'] : [])
        .map((o): AskOption | null => {
          const label = clip(typeof o === 'string' ? o : (o as Record<string, unknown>)?.['label'], 80)
          const note = typeof o === 'object' && o ? clip((o as Record<string, unknown>)['note'], 120) : ''
          return label ? { label, ...(note ? { note } : {}) } : null
        })
        .filter((o): o is AskOption => !!o)
        .slice(0, 4)
      if (!q || options.length < 2) continue
      const pick = typeof r['pick'] === 'number' && r['pick'] >= 0 && r['pick'] < options.length ? Math.floor(r['pick']) : undefined
      out.push({ q, options, ...(pick !== undefined ? { pick } : {}) })
      if (out.length === 3) break
    }
    return out.length ? out : null
  } catch {
    return null
  }
}

/** The message the card sends: a line per answered question, then the user's own words. */
export function answerText(questions: AskQuestion[], picks: (number | null)[], said: string): string {
  const lines = questions.flatMap((q, i) => {
    const p = picks[i]
    return p != null && q.options[p] ? [`${q.q}: ${q.options[p]!.label}`] : []
  })
  return [lines.join('\n'), said.trim()].filter(Boolean).join('\n\n')
}

/** What a sent answer picked for each question (null: none) and what the user wrote besides. */
export function readAnswer(questions: AskQuestion[], answer: string): { picks: (number | null)[]; said: string } {
  const lines = answer.split('\n')
  const used = new Set<number>()
  const picks = questions.map((q) => {
    const at = lines.findIndex((l, i) => !used.has(i) && l.startsWith(`${q.q}: `))
    if (at < 0) return null
    used.add(at)
    const label = lines[at]!.slice(q.q.length + 2).trim()
    const i = q.options.findIndex((o) => o.label === label)
    return i < 0 ? null : i
  })
  return { picks, said: lines.filter((_, i) => !used.has(i)).join('\n').trim() }
}
