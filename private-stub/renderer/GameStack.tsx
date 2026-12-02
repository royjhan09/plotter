import type { Project } from '../../shared/api'

/** Public stand-in for a game's stack (in Plotter's private folder): switched off. */
export const GAME_STACK = false

export function GameStack(_p: { project: Project }): React.JSX.Element | null {
  return null
}
