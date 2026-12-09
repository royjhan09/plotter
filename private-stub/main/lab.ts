import type { LabIdea, LabResult, LabState } from '../../shared/api'

/** Public stand-in for the Lab's store (private add-on): keeps nothing, and chats are not asked to note ideas. */

const MOVED = 'The Lab is part of the private add-ons.'

export const readLab = (): LabState => ({ ideas: [], capture: false, joined: [] })
export const labCapture = (): boolean => false
export const setLabCapture = (_on: boolean): LabState => readLab()
export type IdeaNote = { title: string; claim: string } & Partial<Pick<LabIdea, 'consider' | 'source' | 'becomes' | 'how' | 'into'>>
export const noteIdea = (_idea: IdeaNote, _from: LabIdea['from']): string | undefined => undefined
export const markBuilt = (_id: string, _built: NonNullable<LabIdea['built']>): LabIdea | undefined => undefined
export const addIdea = (_idea: { title: string; claim: string; predicted?: LabIdea['predicted'] }): LabState => {
  throw new Error(MOVED)
}
export const updateIdea = (_id: string, _change: Partial<LabIdea>): LabState => {
  throw new Error(MOVED)
}
export const getIdea = (_id: string): LabIdea | undefined => undefined
export const removeIdea = (_id: string): LabState => readLab()
export const setLabResult = (_id: string, _result: LabResult): void => undefined
export const labResults = (): LabResult[] => []
