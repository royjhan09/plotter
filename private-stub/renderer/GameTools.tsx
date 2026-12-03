/** The public build has no making tools: no tech stack board. */
export const TECH_STACK = false

/** Public stand-in for making tools (private add-on): no chip under the message box. */
export function ToolsChip(_p: { projectId: string; rev: string }): React.JSX.Element | null {
  return null
}
export function TechStack(_p: { projectId: string; harness: { key: string; name: string; icon: React.ReactNode }[] }): React.JSX.Element | null {
  return null
}
export function AskedTools(_p: { projectId: string; rev: string }): React.JSX.Element | null {
  return null
}
