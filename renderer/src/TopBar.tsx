import { useEffect, useState } from 'react'
import type { ChatSummary, PluginInfo, Project } from '../../shared/api'
import { boardRows, buildRows, rowLine, workflowRows, type FeatureKind, type FeatureRow } from '../../shared/features'
import { useFeatures } from './features'
import { askPane } from './featureOpen'
import { HUE, HueIcon, LOOK, Tile, hueStyle, type Look } from './hue'
import { RailIcon, ThemeButton } from './RailIcon'
import type { Theme } from './theme'
import { ClaudeBuddy } from './ClaudeBuddy'
import { MapperAvatar } from './mapper'
import { BoardIcon } from './boardIcons'
import { BuildIcon } from './Build'
import { CLAUDE_CODE } from '@private/renderer/ClaudeCode'
import { BROWSER, BrowserIcon } from '@private/renderer/browserLink'
import { TERMINAL, TerminalIcon } from '@private/renderer/terminalLink'
import icon from '../../assets/sprout.svg'

const api = window.plotter

/** Which of each kind is open in the features column (a workflow's id; a board's or Build's chat). */
export interface OpenFeatures {
  workflow: string | null
  board: string | null
  build: string | null
}

const KINDS: { kind: FeatureKind; title: string; add: string; look: Look }[] = [
  { kind: 'workflow', title: 'Workflows', add: 'New workflow', look: LOOK.workflow },
  { kind: 'board', title: 'Brainstorms', add: 'New brainstorm', look: LOOK.idea },
  { kind: 'build', title: 'Builds', add: 'New build', look: LOOK.build }
]

/**
 * The one top bar over the chats and the features column, whatever is on screen (one chat or two): the new-chat pencil
 * and the project of the chat being worked in on the left; the project's features at the right, each kind opening a
 * menu of its items (several per project, each made in one of its chats) with + New; then the browser, the terminal
 * and the app's light or dark.
 */
/** The app panel's icon: a window with a play mark. */
function AppIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={17} height={17} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4.5 4.5h15A1.5 1.5 0 0 1 21 6v12a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V6a1.5 1.5 0 0 1 1.5-1.5zM3 8.5h18M10.5 11.5v5l4-2.5z" />
    </svg>
  )
}

export function TopBar(p: {
  side: 'left' | 'right'
  /** The chat being worked in (none: a new chat). */
  chat: ChatSummary | undefined
  project: Project | undefined
  chats: ChatSummary[]
  open: OpenFeatures
  onOpenProject: (id: string) => void
  onPick: (row: FeatureRow) => void
  onNew: (kind: FeatureKind) => void
  onClose: (kind: FeatureKind) => void
  browserOpen: boolean
  onToggleBrowser: () => void
  terminalOpen: boolean
  onToggleTerminal: () => void
  appOpen: boolean
  onToggleApp: () => void
  theme: Theme
  setTheme: (t: Theme) => void
}): React.JSX.Element {
  const feats = useFeatures()
  const [newMenu, setNewMenu] = useState(false)
  const [menu, setMenu] = useState<{ kind: FeatureKind; rows: FeatureRow[] } | null>(null)
  // plugins with a screen of their own: each gets a button that opens it in the features column
  const [screens, setScreens] = useState<PluginInfo[]>([])
  useEffect(() => {
    const load = (): void => void api.plugins.list().then((l) => setScreens(l.filter((x) => x.screen && x.enabled !== false)), () => setScreens([]))
    load()
    return api.plugins.onChanged(load)
  }, [])
  useEffect(() => {
    if (!newMenu && !menu) return
    const close = (): void => (setNewMenu(false), setMenu(null))
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', esc)
    }
  }, [newMenu, menu])

  const here = p.chat?.id ?? null
  const projectId = p.project?.id
  /** A kind's items: the project's, or only the chat's own outside a project. */
  const rowsOf = async (kind: FeatureKind): Promise<FeatureRow[]> => {
    if (!projectId && !here) return []
    const where = projectId ? { projectId } : { chatId: here! }
    if (kind === 'board') return boardRows(p.chats, projectId, here, await api.build.list(where).catch(() => []))
    if (kind === 'workflow') return workflowRows(await api.workflow.list(where).catch(() => []), here)
    return buildRows(await api.build.list(where).catch(() => []), p.chats, here)
  }
  /** A kind's icon: its menu (+ New alone while there is none yet); it never starts anything by itself. */
  const pressKind = async (kind: FeatureKind): Promise<void> => {
    if (menu?.kind === kind) return setMenu(null)
    setNewMenu(false)
    const rows = await rowsOf(kind)
    // one open that is not listed yet (a Build with nothing in it): the icon puts it away
    if (p.open[kind] && !rows.some((r) => p.open[r.kind] === r.id)) return p.onClose(kind)
    setMenu({ kind, rows })
  }
  const shown = KINDS.filter((k) => (k.kind === 'workflow' ? feats.mapper : k.kind === 'build' ? feats.prototypes : true))
  const iconOf = (kind: FeatureKind): React.JSX.Element => (kind === 'workflow' ? <MapperAvatar size={20} /> : kind === 'board' ? <BoardIcon /> : <BuildIcon />)
  const isOpen = (row: FeatureRow): boolean => p.open[row.kind] === row.id

  return (
    <header className="topbar">
      <div className="pop-anchor">
        <button
          className="topbar-new"
          title="New chat"
          onClick={(e) => {
            e.stopPropagation()
            if (!CLAUDE_CODE) return askPane(p.side, 'new-chatgpt') // only one kind of chat in this build
            setMenu(null)
            setNewMenu(!newMenu)
          }}
        >
          <RailIcon name="new" />
        </button>
        {newMenu && (
          <div className="pop new-menu" onClick={(e) => e.stopPropagation()}>
            <button className="pop-item" onClick={() => (setNewMenu(false), askPane(p.side, 'new-chatgpt'))}>
              <img src={icon} alt="" className="new-menu-icon" />
              <span className="new-menu-text">
                <b>New chat</b>
                <span>ChatGPT, on your ChatGPT plan</span>
              </span>
            </button>
            <button className="pop-item" onClick={() => (setNewMenu(false), askPane(p.side, 'new-claude'))}>
              <ClaudeBuddy size={26} />
              <span className="new-menu-text">
                <b>New Claude Code chat</b>
                <span>In a project folder</span>
              </span>
            </button>
          </div>
        )}
      </div>
      {p.project && (
        <button className="project-chip" title={`Open the project “${p.project.name}”`} onClick={() => p.onOpenProject(p.project!.id)}>
          <HueIcon look={LOOK.project} />
          <span>{p.project.name}</span>
        </button>
      )}
      <div className="topbar-tools">
        {shown.map((k) => (
          <div key={k.kind} className="pop-anchor">
            <button
              className={`theme-btn topbar-icon ${p.open[k.kind] ? 'on' : ''} ${menu?.kind === k.kind ? 'pressed' : ''}`}
              style={hueStyle(k.look.hue)}
              title={k.title}
              aria-expanded={menu?.kind === k.kind}
              onClick={(e) => (e.stopPropagation(), void pressKind(k.kind))}
            >
              {iconOf(k.kind)}
            </button>
            {menu?.kind === k.kind && (
              <div className="pop feature-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                {menu.rows.map((r) => (
                  <button key={r.id} className={`pop-item feature-row ${isOpen(r) ? 'on' : ''}`} role="menuitem" title={isOpen(r) ? 'Put it away' : undefined} onClick={() => (setMenu(null), isOpen(r) ? p.onClose(r.kind) : p.onPick(r))}>
                    <Tile look={k.look} size="sm" />
                    <span className="feature-row-text">
                      <b>{r.title}</b>
                      <span>{rowLine(r)}</span>
                    </span>
                    {r.here && <i className="feature-here" aria-label="In this chat" />}
                  </button>
                ))}
                <button className="pop-item accent feature-new" role="menuitem" onClick={() => (setMenu(null), p.onNew(k.kind))}>
                  <span className="feature-plus">+</span>
                  <span>{k.add}</span>
                </button>
              </div>
            )}
          </div>
        ))}
        {screens.map((s) => (
          <button key={s.id} className="theme-btn topbar-icon plugin-screen-btn" title={s.screen!.title} onClick={() => window.dispatchEvent(new CustomEvent('plotter-plugin-screen', { detail: { pluginId: s.id, ...(here ? { chatId: here } : {}) } }))}>
            {s.icon ? <img src={s.icon} alt="" /> : <span className="plugin-screen-initial">{s.name.slice(0, 1)}</span>}
          </button>
        ))}
        {BROWSER && (
          <button className={`theme-btn topbar-icon ${p.browserOpen ? 'on' : ''}`} style={hueStyle(HUE.blue)} title={p.browserOpen ? 'Close the browser' : 'Open the browser'} onClick={p.onToggleBrowser}>
            <BrowserIcon />
          </button>
        )}
        {TERMINAL && (
          <button className={`theme-btn topbar-icon ${p.terminalOpen ? 'on' : ''}`} style={hueStyle(HUE.grey)} title={p.terminalOpen ? 'Close the terminal' : 'Open a terminal'} onClick={p.onToggleTerminal}>
            <TerminalIcon />
          </button>
        )}
        <button className={`theme-btn topbar-icon ${p.appOpen ? 'on' : ''}`} style={hueStyle(HUE.purple)} title={p.appOpen ? 'Close the app panel' : 'The app: start it, what is ready'} onClick={p.onToggleApp}>
          <AppIcon />
        </button>
        <ThemeButton theme={p.theme} onChange={p.setTheme} />
      </div>
    </header>
  )
}
