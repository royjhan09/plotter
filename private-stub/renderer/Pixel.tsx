/** Public stand-in for the pixel editor (in Plotter's private folder): switched off. */
export const PIXEL = false

export function Pixel(_p: { start?: string | null; onClose: () => void; onLibrary: (page: 'assets' | 'sprites' | 'kits' | 'brands' | 'perf') => void }): React.JSX.Element | null {
  return null
}
