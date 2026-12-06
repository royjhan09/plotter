/** Public stand-in for asking for a capability and building it (private add-on): no tools. */
type Spec = { name: string; description: string; parameters: Record<string, unknown> }
type Out = { output: string; card?: { title: string; output: string } }
const OFF: Out = { output: JSON.stringify({ error: 'Capabilities are part of the private add-ons.' }) }
const spec = (name: string): Spec => ({ name, description: '', parameters: { type: 'object', properties: {} } })

export const WORKFLOW_SAVE = spec('workflow_save')
export const capabilitySpecs = (): { spec: Spec; run: (args: Record<string, unknown>, chatId?: string) => Promise<Out> | Out; label: string; final?: boolean }[] => []
export const runWorkflowSave = (_args: Record<string, unknown>, _chatId?: string): Out => OFF
export const piecesByName = (_args: Record<string, unknown>): { toolIds: string[]; skillIds: string[]; roleIds: string[]; workflowIds: string[] } => ({ toolIds: [], skillIds: [], roleIds: [], workflowIds: [] })
export const capabilityBuild = (_id: string): { folder: string; task: string } => {
  throw new Error('Capabilities are part of the private add-ons.')
}
