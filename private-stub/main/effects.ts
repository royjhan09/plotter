import type { Effect, EffectDraft } from '../../shared/api'

/** Public stand-in for the effects library (in Plotter's private folder): empty. */
export const listEffects = (): Effect[] => []
export const removeEffect = (_id: string): void => undefined
export const removeWay = (_id: string, _wayId: string): void => undefined
export const frameData = (_name: string): string | null => null
export const setEffectsEmitter = (_f: () => void): void => undefined
export const effectIndex = (_cap?: number): string => ''
export const EFFECT_FIND = { name: 'effect_find', description: '', parameters: { type: 'object', properties: {} } }
export const runEffectFind = (_args: Record<string, unknown>): string => ''
export const saveEffect = (_draft: EffectDraft): Effect => {
  throw new Error('The effects library is not in this build.')
}
export const EFFECT_SAVE = { name: 'effect_save', description: '', parameters: { type: 'object', properties: {} } }
export const runEffectSave = (_args: Record<string, unknown>): string => ''
