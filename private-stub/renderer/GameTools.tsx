/** The public build has no making tools: no tech stack board. */
export const TECH_STACK = false

/** Public stand-in for making tools (private add-on): no chip under the message box. */
export function TechStack(_p: { projectId: string; harness: { key: string; name: string; does: string; icon: React.ReactNode; on: boolean; onAdd: () => void }[] }): React.JSX.Element | null {
  return null
}
export function AskedTools(_p: { projectId: string; chatId: string; rev: string }): React.JSX.Element | null {
  return null
}
