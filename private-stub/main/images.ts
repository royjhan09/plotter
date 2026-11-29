import type { ImageKeyStatus, ImageOptions, ImageProvider } from '../../shared/api'

/** Public stand-in for the image model (in Plotter's private folder): switched off. Drawn pictures still work. */
export const IMAGES = false

const OFF = 'The image model is not part of this build.'
const options: ImageOptions = { model: '', quality: 'medium' }

export const readImageOptions = (): ImageOptions => options
export const setImageOptions = (_patch: Partial<ImageOptions>): ImageOptions => options
export const imageKeyStatus = (): ImageKeyStatus => ({ set: false, on: false, keys: {}, checked: {}, providers: [], options, models: [], recommendedQuality: 'high' })
export const setImageOn = (_on: boolean): ImageKeyStatus => imageKeyStatus()
export async function setImageKey(_raw: string, _provider?: ImageProvider): Promise<ImageKeyStatus> {
  throw new Error(OFF)
}
export const clearImageKey = (_provider?: ImageProvider): ImageKeyStatus => imageKeyStatus()
export const imageKeyForRun = (): { key: string; provider: 'openai' | 'google' | 'custom'; model: string; baseUrl?: string } | null => null
export const imageModelLabel = (): string => ''
export const imageProviderIcons = async (): Promise<Record<ImageProvider, string>> => ({})
export const refreshImageModels = async (_force?: boolean): Promise<void> => undefined
export async function addCustomImageProvider(_p: { name: string; baseUrl: string; model: string; key: string; keyUrl?: string }): Promise<ImageKeyStatus> {
  throw new Error(OFF)
}
export const removeCustomImageProvider = (_id: string): ImageKeyStatus => imageKeyStatus()

export interface ImageAsk {
  prompt: string
  size?: string
  quality?: string
  transparent?: boolean
  /** Pictures (data URLs) the image model should follow. */
  references?: string[]
}

export async function generateWithKey(_ask: ImageAsk, _signal?: AbortSignal): Promise<string> {
  throw new Error(OFF)
}
