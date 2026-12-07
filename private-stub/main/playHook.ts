import type { LocalTool } from '../../main/openai'

/** Public stand-in for the Overseer playing a build (private add-on): switched off. */

export const playTools = (_folder: string, _chatId: string, _saw: string[]): LocalTool[] => []
export const keepShots = (_pictures: string[], _checkId: string): { seen: string[]; shots: string[] } => ({ seen: [], shots: [] })
export const endPlay = (_folder: string): void => undefined
export const endAllPlays = (): void => undefined
export const debugPlay = async (_folder: string, _actions: unknown): Promise<{ text: string; images: string[] }> => {
  throw new Error('Playing a build is part of the private add-ons.')
}
