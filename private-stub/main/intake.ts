import { KEEP_KINDS, type BuildKind, type KeepKind } from '../../shared/kinds'

/** Public stand-in for the one intake of every library (in Plotter's private folder): nothing is kept in this build. */
type Spec = { name: string; description: string; parameters: Record<string, unknown> }
const OFF = 'The libraries are part of the private add-ons.'
const spec = (name: string): Spec => ({ name, description: '', parameters: { type: 'object', properties: {} } })

export const ALL_KINDS = Object.keys(KEEP_KINDS) as KeepKind[]
export const CHAT_KINDS = ALL_KINDS
export const LIBRARY_FIND = spec('library_find')
export const keepSpec = (_kinds: KeepKind[], _build?: BuildKind[]): Spec => spec('library_keep')
export const runFind = (_args: Record<string, unknown>): string => OFF
export const runKeep = async (_args: Record<string, unknown>, _ctx: unknown): Promise<{ output: string; card?: { title: string; output: string } }> => ({ output: JSON.stringify({ error: OFF }) })
export const librariesLine = (): string => ''
export const keepItems = async (_args: Record<string, unknown>, _ctx: unknown, _by?: string): Promise<{ kept: string[]; joined: string[]; waiting: string[]; suggested: string[]; already: string[]; errors: string[] }> => ({ kept: [], joined: [], waiting: [], suggested: [], already: [], errors: [OFF] })
export const keepWaiting = async (_id: string, _draft?: Record<string, unknown>): Promise<{ kept: string; where: string }> => {
  throw new Error(OFF)
}
export const keepByHand = async (_kind: KeepKind, _draft: Record<string, unknown>): Promise<{ kept: string; where: string }> => {
  throw new Error(OFF)
}
export const undoJoin = (_id: string): void => undefined
