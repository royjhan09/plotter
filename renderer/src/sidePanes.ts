import { createContext, useContext } from 'react'
import type { CanvasDoc } from '../../shared/api'

/** What the chats need from the panels beside them, without the panels: how to open a canvas or a diagram. The panels themselves load the first time one opens. */
export const CanvasContext = createContext<{ open: (doc: CanvasDoc) => void; current: CanvasDoc | null }>({ open: () => undefined, current: null })
export type WorkflowTarget = { id: string; copyId?: string }

type WorkflowApi = { open: (id: string, copyId?: string) => void; close: () => void; current: WorkflowTarget | null }
export const WorkflowContext = createContext<WorkflowApi>({ open: () => undefined, close: () => undefined, current: null })
export function useWorkflow(): WorkflowApi {
  return useContext(WorkflowContext)
}
