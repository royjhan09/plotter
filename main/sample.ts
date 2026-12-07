import { app } from 'electron'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { writeAtomic } from './files'
import { sampleChanged } from './appEvents'
import { joinProject } from './build'
import type { LocalTool } from './openai'
import type { Sample } from '../shared/api'

/**
 * A chat's playable sample: one page of HTML (as a ```ui block would be) that shows what is being made, kept beside
 * the chat in the Build panel's Prototype step, never in a reply. One per chat: a new one replaces it.
 * Stored as userData/samples/<chatId>.html (the page itself, which Claude Code reads to build the real thing) and
 * <chatId>.json (its name and time).
 */

export const samplesDir = (): string => join(app.getPath('userData'), 'samples')
const safe = (chatId: string): string => chatId.replace(/[^\w-]/g, '')
const metaOf = (chatId: string): string => join(samplesDir(), `${safe(chatId)}.json`)
/** The sample's page as a file of its own. */
export const sampleFile = (chatId: string): string => join(samplesDir(), `${safe(chatId)}.html`)

/** Pages past this are refused: a sample is a sketch to try, not the app. */
export const SAMPLE_MAX = 200_000

export function getSample(chatId: string): Sample | null {
  if (!chatId) return null
  try {
    const meta = JSON.parse(readFileSync(metaOf(chatId), 'utf8')) as Omit<Sample, 'html'>
    return { ...meta, chatId, html: readFileSync(sampleFile(chatId), 'utf8') }
  } catch {
    return null
  }
}

/** Keeps the chat's sample (replacing the one before) and tells the window. */
export function saveSample(chatId: string, title: string, html: string): Sample {
  const page = html.trim()
  if (!chatId) throw new Error('A sample belongs to a chat.')
  if (!page) throw new Error('The sample is empty: send the whole page in html.')
  if (page.length > SAMPLE_MAX) throw new Error(`The sample is too long (${page.length} characters, at most ${SAMPLE_MAX}): keep it to one screen or a short loop.`)
  const before = getSample(chatId)
  const s: Sample = { chatId, title: title.trim() || before?.title || 'Sample', html: page, updatedAt: Date.now() }
  mkdirSync(samplesDir(), { recursive: true })
  writeAtomic(sampleFile(chatId), page)
  writeAtomic(metaOf(chatId), JSON.stringify({ chatId, title: s.title, updatedAt: s.updatedAt }))
  sampleChanged(chatId)
  return s
}

const GUIDE = `A playable sample (a screen, a short loop of the game, a clickable page) goes to the Build panel with sample_save, never into your reply: the reply says in a line what to try in it. ui blocks in a reply are only for small visuals (a palette, a comparison). sample_save replaces the chat's sample, so send the whole page each time (read it first with sample_read to change it).`

/** The sample tools, with the one line that says how to use them and what the chat has now. */
export function sampleGuide(chatId: string): string {
  const s = getSample(chatId)
  return s ? `${GUIDE}\nThis chat's sample now: "${s.title}" (${s.html.length} characters).` : GUIDE
}

export function sampleTools(chatId: string): LocalTool[] {
  return [
    {
      name: 'sample_save',
      description: "Keeps a playable sample of what is being made (one self-contained HTML page with its CSS and JS, no network) beside the chat in the Build panel, replacing the chat's sample. Use it in place of a ```ui block for any screen or playable sample.",
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string', description: 'What it is, in a few words (e.g. the game’s name)' },
          html: { type: 'string', description: 'The whole page' }
        },
        required: ['title', 'html']
      },
      label: () => 'Making the sample…',
      run: async (args) => {
        try {
          const s = saveSample(chatId, String(args['title'] ?? ''), String(args['html'] ?? ''))
          // making something to try: the chat joins a project named after it when it is in none
          joinProject(chatId, s.title)
          return { output: JSON.stringify({ saved: true, shown: 'in the Build panel; do not repeat it in the reply' }), run: { kind: 'sample', title: `Sample: ${s.title}`, code: chatId } }
        } catch (e) {
          return { output: JSON.stringify({ error: e instanceof Error ? e.message : String(e) }) }
        }
      }
    },
    {
      name: 'sample_read',
      description: "The chat's playable sample as it stands (its whole HTML), to change it.",
      parameters: { type: 'object', properties: {} },
      label: () => 'Reading the sample…',
      run: async () => {
        const s = getSample(chatId)
        return { output: s ? JSON.stringify({ title: s.title, html: s.html }) : JSON.stringify({ error: 'This chat has no sample yet.' }) }
      }
    }
  ]
}
