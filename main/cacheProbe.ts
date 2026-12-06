import { accessToken } from './auth'
import { primaryModel, toInput } from './openai'
import { buildSetup } from './assistant'

type Row = { label: string; input: number; cached: number }

/**
 * Dev only (debug:cacheProbe): what the ChatGPT-plan service really caches. Sends the chat set-up a fresh chat gets
 * (instructions and tools, from buildSetup) with a fixed conversation twice per variant, each variant changing one
 * thing about the request, and returns input and cached tokens per call. About 2 small model calls per variant
 * (lowest effort, a one-word answer): run it only when asked. `only` picks variants by name.
 */
export async function cacheProbe(only?: string[]): Promise<Row[]> {
  const model = await primaryModel()
  const effort = model.efforts.find((e) => e.effort === 'minimal' || e.effort === 'low')?.effort ?? model.defaultEffort
  const { parts, tools } = await buildSetup({ requestId: 'probe', chatId: '', model: model.slug, effort, history: [] })
  const instructions = parts.map((p) => p.text).join('\n\n')
  const fn = tools.map((t) => ({ type: 'function', name: t.name, description: t.description, parameters: t.parameters, strict: false }))
  const turn = (i: number): unknown[] =>
    [
      { role: 'user' as const, text: `Question ${i}: how should a small team plan step ${i} of moving a shop's orders from paper to a simple app? ${'Think about who does what, the order of the work, and what can go wrong. '.repeat(6)}` },
      { role: 'assistant' as const, text: `For step ${i}: ${'Write down who owns each part, keep the paper process running beside the app for a week, and check every order twice before trusting the app alone. '.repeat(8)}` }
    ].map(toInput)
  const history = Array.from({ length: 6 }, (_, i) => turn(i + 1)).flat()
  const ask = toInput({ role: 'user', text: 'Answer with the single word OK.' })
  const key = `probe:${Date.now().toString(36)}`
  const base = { model: model.slug, instructions, input: [...history, ask], tools: fn, tool_choice: 'none', reasoning: { effort }, text: { verbosity: 'low' }, include: ['reasoning.encrypted_content'], prompt_cache_key: key, store: false, stream: true }
  const variants: Record<string, Record<string, unknown>> = {
    plain: base,
    web: { ...base, tools: [{ type: 'web_search' }, ...fn] },
    // what web search's cached share belongs to: other instructions (is it ours?) and almost no request (its size alone)
    'web-other-instructions': { ...base, instructions: `Probe ${key}.\n\n${instructions}`, tools: [{ type: 'web_search' }, ...fn] },
    'web-bare': { ...base, instructions: 'Answer briefly.', input: [ask], tools: [{ type: 'web_search' }] },
    'no-key': { ...base, prompt_cache_key: undefined },
    'no-reasoning-include': { ...base, include: undefined },
    'no-tools': { ...base, tools: [], tool_choice: undefined },
    'instructions-as-developer-message': { ...base, instructions: undefined, input: [{ type: 'message', role: 'developer', content: [{ type: 'input_text', text: instructions }] }, ...history, ask] }
  }
  const out: Row[] = []
  for (const [name, body] of Object.entries(variants)) {
    if (only?.length && !only.includes(name)) continue
    for (const round of ['first', 'again']) {
      out.push({ label: `${name}: ${round}`, ...(await send(body)) })
      // give the service a moment to keep what it just read
      await new Promise((ok) => setTimeout(ok, 3000))
    }
  }
  return out
}

async function send(body: Record<string, unknown>): Promise<{ input: number; cached: number }> {
  const res = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify(body)
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}: ${await res.text()}`)
  const text = await res.text()
  for (const line of text.split('\n')) {
    if (!line.startsWith('data: ')) continue
    try {
      const ev = JSON.parse(line.slice(6)) as { type?: string; response?: { usage?: { input_tokens?: number; input_tokens_details?: { cached_tokens?: number } } } }
      if (ev.type === 'response.completed') return { input: ev.response?.usage?.input_tokens ?? 0, cached: ev.response?.usage?.input_tokens_details?.cached_tokens ?? 0 }
    } catch {
      // a partial line
    }
  }
  throw new Error('No response.completed')
}
