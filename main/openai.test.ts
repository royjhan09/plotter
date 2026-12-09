import { describe, expect, it, vi } from 'vitest'

vi.mock('./auth', () => ({ accessToken: async () => 'token' }))
vi.mock('./planUsage', () => ({ chatgptLimit: vi.fn(), chatgptSpent: vi.fn() }))
const recorded = vi.hoisted(() => [] as Record<string, unknown>[])
vi.mock('./usageRecord', () => ({ usageRecord: { add: (e: Record<string, unknown>) => recorded.push(e) } }))
vi.mock('@private/shared/costumes', () => ({ wardrobeBrief: () => '' }))

const { oneJson, runConversation, SEEN_BEFORE } = await import('./openai')

/** One streamed response: its output items, as the plan's endpoint ends a stream. */
const sse = (output: unknown[]): Response =>
  new Response(`data: ${JSON.stringify({ type: 'response.completed', response: { output, usage: { input_tokens: 1, output_tokens: 1 } } })}\n\n`, { status: 200 })
const call = (id: string): unknown => ({ type: 'function_call', name: 'look', arguments: '{}', call_id: id })

describe('a reply with tool rounds', () => {
  it('sends only the newest round’s tool pictures, older ones as a line', async () => {
    const bodies: { input: { role?: string; content?: { type: string; text?: string }[] }[] }[] = []
    const answers = [sse([call('a')]), sse([call('b')]), sse([{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Done' }] }])]
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return answers.shift()!
    })
    let n = 0
    const look = { name: 'look', description: '', parameters: {}, label: () => 'Looking', run: async () => ({ output: 'seen', images: [`data:image/jpeg;base64,${++n}`, `data:image/jpeg;base64,${++n}b`] }) }
    await runConversation(
      { model: 'm', effort: 'low', instructions: 'i', history: [{ role: 'user', text: 'play' }], webSearch: false, tools: [look] },
      { onDelta: () => undefined, onActivity: () => undefined, onSource: () => undefined, onToolRun: () => undefined },
      new AbortController().signal
    )
    expect(bodies).toHaveLength(3)
    const pictures = (b: (typeof bodies)[number]): string[] => b.input.flatMap((m) => (m.content ?? []).filter((c) => c.type === 'input_image').map((c) => (c as unknown as { image_url: string }).image_url))
    expect(pictures(bodies[1]!)).toEqual(['data:image/jpeg;base64,1', 'data:image/jpeg;base64,2b'])
    // the third round carries the second round's pictures only, and a line where the first round's were
    expect(pictures(bodies[2]!)).toEqual(['data:image/jpeg;base64,3', 'data:image/jpeg;base64,4b'])
    expect(bodies[2]!.input.some((m) => m.content?.[0]?.text === SEEN_BEFORE)).toBe(true)
  })
})

describe('web search opened mid-reply', () => {
  it('is offered from the round after the tool that opens it, not before', async () => {
    const bodies: { tools: { type: string }[] }[] = []
    const answers = [sse([call('a')]), sse([{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Found it' }] }])]
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push(JSON.parse(String(init.body)))
      return answers.shift()!
    })
    const open = { name: 'look', description: '', parameters: {}, label: () => 'Opening', run: async () => ({ output: 'open', addWebSearch: true }) }
    await runConversation(
      { model: 'm', effort: 'low', instructions: 'i', history: [{ role: 'user', text: 'latest news?' }], webSearch: false, tools: [open] },
      { onDelta: () => undefined, onActivity: () => undefined, onSource: () => undefined, onToolRun: () => undefined },
      new AbortController().signal
    )
    expect(bodies.map((b) => b.tools.filter((t) => t.type === 'web_search').length)).toEqual([0, 1])
  })
})

describe('the usage record', () => {
  it('keeps each round with what it sent by part, its tools by pack and what it used', async () => {
    recorded.length = 0
    const opener = { type: 'function_call', name: 'open_capability', arguments: '{"name":"browser"}', call_id: 'o' }
    const answers = [sse([opener]), sse([{ type: 'function_call', name: 'browser_open', arguments: '{}', call_id: 'b' }]), sse([{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'Read it' }] }])]
    vi.stubGlobal('fetch', async () => answers.shift()!)
    const browse = { name: 'browser_open', description: 'Open a page', parameters: {}, label: () => 'Opening', run: async () => ({ output: 'page' }) }
    const cap = { name: 'open_capability', description: 'Open one', parameters: {}, pack: 'capabilities', label: () => 'Opening', run: async () => ({ output: 'ok', addTools: [browse] }) }
    await runConversation(
      { model: 'm', effort: 'low', instructions: 'i', history: [{ role: 'user', text: 'read it' }], webSearch: false, tools: [cap], tag: 'chat', measure: { reply: 'r1', chat: 'c1', parts: { base: 100, history: 7 } } },
      { onDelta: () => undefined, onActivity: () => undefined, onSource: () => undefined, onToolRun: () => undefined },
      new AbortController().signal
    )
    expect(recorded.map((e) => e['used'])).toEqual([['capabilities.open_capability:browser'], ['browser.browser_open'], []])
    expect(recorded.map((e) => Object.keys(e['tools'] as object))).toEqual([['capabilities'], ['capabilities', 'browser'], ['capabilities', 'browser']])
    expect(recorded[0]).toMatchObject({ who: 'chatgpt', tag: 'chat', reply: 'r1', chat: 'c1', input: 1, output: 1, parts: { base: 100, history: 7 } })
  })
})

describe('a tool that ends the reply', () => {
  const save = (fails: number): { name: string; description: string; parameters: Record<string, unknown>; final: boolean; ends: boolean; label: () => string; run: () => Promise<{ output: string; say?: string }> } => ({
    name: 'look', description: '', parameters: {}, final: true, ends: true, label: () => 'Saving',
    run: async () => (fails-- > 0 ? { output: '{"error":"no name"}' } : { output: '{"ok":true}', say: 'Saved it.' })
  })
  const run = async (fails: number): Promise<{ calls: number; said: string }> => {
    let calls = 0
    const answers = [sse([call('a')]), sse([call('b')]), sse([{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'late' }] }])]
    vi.stubGlobal('fetch', async () => (calls++, answers.shift()!))
    let said = ''
    await runConversation(
      { model: 'm', effort: 'low', instructions: 'i', history: [{ role: 'user', text: 'save' }], webSearch: false, tools: [save(fails)] },
      { onDelta: (t: string) => void (said += t), onActivity: () => undefined, onSource: () => undefined, onToolRun: () => undefined },
      new AbortController().signal
    )
    return { calls, said }
  }
  it('ends in the round it was called, with its reply', async () => {
    expect(await run(0)).toEqual({ calls: 1, said: 'Saved it.' })
  })
  it('goes one more round when it failed, rather than end with nothing said', async () => {
    expect(await run(1)).toEqual({ calls: 2, said: 'Saved it.' })
  })
})

describe('one call for a JSON answer', () => {
  it('sends its pictures with the text, at the effort asked for', async () => {
    const bodies: { effort?: string; reasoning?: { effort?: string }; input: { content?: { type: string; text?: string; image_url?: string }[] }[] }[] = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if (String(url).endsWith('/models')) return new Response(JSON.stringify({ models: [{ slug: 'm', supported_reasoning_levels: [{ effort: 'low' }, { effort: 'high' }] }] }), { status: 200 })
      bodies.push(JSON.parse(String(init!.body)))
      const text = '{"effects":[]}'
      return new Response(`data: ${JSON.stringify({ type: 'response.output_text.delta', delta: text })}

` + (await sse([{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }]).text()), { status: 200 })
    })
    const j = await oneJson('i', 'the moments', 'study-interpret', false, { images: ['data:image/jpeg;base64,AA', 'data:image/jpeg;base64,BB'], effort: 'high' })
    expect(j).toEqual({ effects: [] })
    const parts = bodies[0]!.input[0]!.content ?? []
    expect(parts.filter((c) => c.type === 'input_image').map((c) => c.image_url)).toEqual(['data:image/jpeg;base64,AA', 'data:image/jpeg;base64,BB'])
    expect(parts.some((c) => c.type === 'input_text' && c.text === 'the moments')).toBe(true)
    expect(bodies[0]!.reasoning?.effort ?? bodies[0]!.effort).toBe('high')
  })
})
