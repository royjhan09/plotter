/** Public stand-in for played studies (in Plotter's private folder): no windows to play. */
export const listWindows = async (): Promise<{ title: string; app: string }[]> => []
export const startStudyPlay = (_window: string): { folder: string; task: string } => {
  throw new Error('Played studies are not in this version of Plotter.')
}
export const interpretStudy = async (_id: string): Promise<void> => undefined
