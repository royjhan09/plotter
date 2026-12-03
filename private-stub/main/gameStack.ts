import type { StackPartState } from '../../shared/api'

/** Public stand-in for a game's stack (private add-on): switched off. */

export const stackState = (_projectId: string, _preset?: string): { folder: string | null; parts: StackPartState[] } => ({ folder: null, parts: [] })
export const stackKey = (_partId: string): string | null => null
export const saveStackKey = async (_partId: string, _key: string | null): Promise<void> => {
  throw new Error('The game stack is part of the private add-ons.')
}
export const setupStackPart = async (_projectId: string, _partId: string): Promise<void> => {
  throw new Error('The game stack is part of the private add-ons.')
}
