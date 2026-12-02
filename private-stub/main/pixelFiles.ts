import type { PixelExport, PixelFile } from '../../shared/api'

/** Public stand-in for the pixel editor's files (private add-on): switched off. */

const MOVED = 'The pixel editor is part of the private add-ons.'

export const listSprites = (): { files: PixelFile[]; folders: string[] } => ({ files: [], folders: [] })
export const openSprite = (_path: string): { data: string; modified: number } => {
  throw new Error(MOVED)
}
export const saveSpriteBytes = (_path: string, _data: string): { modified: number } => {
  throw new Error(MOVED)
}
export const newSpritePath = (_folder: string | null, _name: string): string => {
  throw new Error(MOVED)
}
export const exportSpriteFile = async (_path: string, _o: PixelExport): Promise<string[]> => {
  throw new Error(MOVED)
}
export const revealFile = (_path: string): void => undefined
export const watchSprite = (_path: string | null, _onChange: (e: { path: string; modified: number }) => void): void => undefined
