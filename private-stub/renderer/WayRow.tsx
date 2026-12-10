import type { WayStep } from '../../shared/api'

/** Public stand-in for Plotter's way (private add-on): no row over the chat. */
export function WayRow(_p: { projectId: string; busy: boolean; onAsk: (s: WayStep) => void; onOpenMap?: (workflowId: string) => void; onRelease?: () => void }): React.JSX.Element | null {
  return null
}
