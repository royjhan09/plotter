/** Public stand-in for design kits (in Plotter's private folder): switched off. */
export const KITS = false

export function Kits(_p: { onClose: () => void; start?: { kitId?: string; brandId?: string; perf?: boolean } }): React.JSX.Element | null {
  return null
}
