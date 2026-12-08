import type { LabIdea } from '../../shared/api'

/** Public stand-in for building the Lab's suggestions (private add-on): no tools. */
type Spec = { name: string; description: string; parameters: Record<string, unknown> }
type Out = { output: string; card?: { title: string; output: string } }
const OFF: Out = { output: JSON.stringify({ error: 'The Lab is part of the private add-ons.' }) }
const spec = (name: string): Spec => ({ name, description: '', parameters: { type: 'object', properties: {} } })

export const IDEA_BUILT = spec('idea_mark_built')
export const runIdeaBuilt = (_args: Record<string, unknown>, _chatId?: string): Out => OFF
export const whatTheUserHas = (): string => ''
export const buildBrief = (_idea: LabIdea): string => ''
export const startProject = (_id: string): string => {
  throw new Error('The Lab is part of the private add-ons.')
}
