import { createContext, useContext } from 'react'
import type { CanvasDoc } from '../../shared/api'

/**
 * What the chats need from the panels beside them, without the panels: which chat a piece of the screen belongs to,
 * and how to open a canvas or a diagram beside it. The panels themselves load the first time one opens.
 */

/** Which chat a piece of the screen belongs to (left or right), so what it opens beside keeps that chat on screen. */
export const PaneSideContext = createContext<'left' | 'right' | undefined>(undefined)
export const CanvasContext = createContext<{ open: (doc: CanvasDoc, side?: 'left' | 'right') => void; current: CanvasDoc | null }>({ open: () => undefined, current: null })
export type WorkflowTarget = { id: string; copyId?: string }

type WorkflowApi = { open: (id: string, copyId?: string, side?: 'left' | 'right') => void; close: () => void; current: WorkflowTarget | null }
export const WorkflowContext = createContext<WorkflowApi>({ open: () => undefined, close: () => undefined, current: null })
/** Opening a diagram from a chat keeps that chat on screen beside it (its side comes with the open, unless given). */
export function useWorkflow(): WorkflowApi {
  const w = useContext(WorkflowContext)
  const side = useContext(PaneSideContext)
  return { ...w, open: (id, copyId, s) => w.open(id, copyId, s ?? side) }
}
