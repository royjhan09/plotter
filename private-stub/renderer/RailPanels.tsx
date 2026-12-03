import type { ChatSummary, Project } from '../../shared/api'
import type { AssetKind } from '../../shared/assets'
import type { Tab as SettingsTab } from '../../renderer/src/Settings'

/** Public stand-in for the rail's hover panels (in Plotter's private folder): the icons open their pages only. */
export const RAIL_PANELS = false
export type PagePanel = 'market' | 'company' | 'lab' | 'pixel' | 'assets' | 'roles' | 'kits' | 'settings'
export const PAGE_TITLE: Record<PagePanel, string> = { market: 'Market', company: 'My company', lab: 'Lab', pixel: 'Pixel editor', assets: 'Assets', roles: 'Roles', kits: 'Design kits', settings: 'Settings' }
export interface PanelGo {
  market: (open: { page?: 'plugins' | 'skills' | 'abilities'; pluginId?: string; toolId?: string; gameTool?: string }) => void
  company: (tab?: 'company' | 'companies') => void
  project: (id: string) => void
  chat: (id: string) => void
  lab: () => void
  pixel: (path?: string) => void
  assets: (kind?: AssetKind) => void
  role: (id?: string) => void
  kits: (open: { kitId?: string; brandId?: string; perf?: boolean }) => void
  settings: (tab: SettingsTab) => void
}
export function RailPanel(_p: { kind: PagePanel; open: boolean; projects: Project[]; chats: ChatSummary[]; go: PanelGo }): React.JSX.Element | null {
  return null
}
