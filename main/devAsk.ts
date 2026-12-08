import { readFile } from 'node:fs/promises'
import { primaryModel, streamRound, toInput } from './openai'

/**
 * Dev only (debug:ask): one plain question to the ChatGPT plan with pictures from files, and none of Plotter's set-up,
 * so its answer can be set beside another AI's given the very same question and pictures (a blind comparison).
 * One model call (at the effort asked for, else the model's usual one): run it only when asked.
 */
export async function devAsk(text: string, files: string[], effortWanted?: string): Promise<{ model: string; effort: string; ms: number; text: string }> {
  const model = await primaryModel()
  const attachments = await Promise.all(
    files.map(async (f) => ({ kind: 'image' as const, name: f, data: `data:image/${/\.png$/i.test(f) ? 'png' : 'jpeg'};base64,${(await readFile(f)).toString('base64')}` }))
  )
  const effort = model.efforts.find((e) => e.effort === effortWanted)?.effort ?? model.defaultEffort
  const started = Date.now()
  let out = ''
  await streamRound(
    { model: model.slug, effort, instructions: 'Answer the user.', input: [toInput({ role: 'user', text, attachments } as Parameters<typeof toInput>[0])], tools: [], verbosity: 'medium', tag: 'dev-ask' },
    { onDelta: (t) => (out += t), onActivity: () => undefined, onSource: () => undefined },
    AbortSignal.timeout(180_000)
  )
  return { model: model.slug, effort, ms: Date.now() - started, text: out }
}
