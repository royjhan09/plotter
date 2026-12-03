import { useSyncExternalStore } from 'react'
import { DEFAULT_FEATURES, type Features } from '../../shared/api'

/**
 * The feature switches, kept in one place for the screens that hide what is switched off (Plotter's built-in
 * plugins: the Workflow mapper, Prototypes, the Lab, Pixel art). Read once, and changed only through setFeatures,
 * so every screen follows at once.
 */
let current: Features = DEFAULT_FEATURES
let loaded = false
const listeners = new Set<() => void>()
const tell = (): void => listeners.forEach((l) => l())

function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (!loaded) {
    loaded = true
    void window.plotter.features.get().then((f) => ((current = f), tell()))
  }
  return () => void listeners.delete(l)
}

export const useFeatures = (): Features => useSyncExternalStore(subscribe, () => current)

export async function setFeatures(patch: Partial<Features>): Promise<Features> {
  current = await window.plotter.features.set(patch)
  tell()
  return current
}
