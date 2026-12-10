/** Public stand-in: release checks are in the private folder, so a project has no Release tab. */
export const RELEASE = false
export function ReleaseTab(_p: { projectId: string; onScope: () => void }): null {
  return null
}
