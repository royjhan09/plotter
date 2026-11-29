import type { Project } from '../../shared/api'

/** Public stand-in for a project's copy of its design kit (in Plotter's private folder): switched off. */
export function ProjectKit(_p: { project: Project; onOpenKit: (scopedId: string) => void }): React.JSX.Element | null {
  return null
}
