import { describe, expect, it, vi } from 'vitest'

vi.mock('./auth', () => ({ accessToken: async () => 'token' }))
vi.mock('./planUsage', () => ({ chatgptLimit: vi.fn(), chatgptSpent: vi.fn() }))
vi.mock('@private/shared/costumes', () => ({ wardrobeBrief: () => '' }))

const { runConversation, SEEN_BEFORE } = await import('./openai')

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
