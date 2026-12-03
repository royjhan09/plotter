import type { LabIdea } from '../../shared/api'

/** Public stand-in for learning from a source and building suggestions (private add-on): no tools. */
type Spec = { name: string; description: string; parameters: Record<string, unknown> }
type Out = { output: string; card?: { title: string; output: string } }
const OFF: Out = { output: JSON.stringify({ error: 'The Lab is part of the private add-ons.' }) }
const spec = (name: string): Spec => ({ name, description: '', parameters: { type: 'object', properties: {} } })

export const IDEA_SAVE = spec('idea_save')
export const IDEA_BUILT = spec('idea_mark_built')
export const MARKET_ADD = spec('market_add')
export const ROLE_SAVE = spec('role_save')
export const runIdeaSave = (_args: Record<string, unknown>, _chatId?: string, _by?: string): Out => OFF
export const runIdeaBuilt = (_args: Record<string, unknown>, _chatId?: string): Out => OFF
export const runMarketAdd = (_args: Record<string, unknown>): Out => OFF
export const whatTheUserHas = (): string => ''
export const buildBrief = (_idea: LabIdea): string => ''
export const startProject = (_id: string): string => {
  throw new Error('The Lab is part of the private add-ons.')
}
