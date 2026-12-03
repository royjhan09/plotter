import type { LabIdea } from '../../shared/api'

/** Public stand-in for the Lab page (in Plotter's private folder): switched off. */
export const LAB = false

export function Lab(_p: { onClose: () => void; onOpenChat: (chatId: string) => void; onBuild: (idea: LabIdea) => void; embedded?: boolean }): React.JSX.Element | null {
  return null
}
