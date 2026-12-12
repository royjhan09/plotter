import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { SignInAgainProvider, useSignInAgain } from './SignInAgain'
import { PageAgent } from './PageAgent'
import { IDEA_BECOMES, recipeNeedsCode, type PageKind, type AuthState, type CanvasDoc, type ChatKind, type ChatMetaPatch, type ChatSummary, type HandOff, type LabIdea, type Model, type Project, type BesideChat, type RoleEntity, type TeamSetup } from '../../shared/api'
import { useThemeSetting } from './theme'
import { CanvasContext, WorkflowContext, type WorkflowTarget } from './sidePanes'
import { PluginScreen, type PluginScreenTarget } from './PluginScreen'
import { useFeatures } from './features'
import { setFeatureSlot } from './paneSlot'
import { keptCanvasWidth, keptFeatureShares, SideEdge } from './SplitHandle'
import { TopBar } from './TopBar'
import { askFeature, askPane } from './featureOpen'
import type { FeatureKind, FeatureRow } from '../../shared/features'
import { CustomizePanel, type Tab as SettingsTab } from './settingsRail'
import { PDF_EXPORT, PdfPreview } from '@private/renderer/PdfPreview'
import { ChatList, CompanySwitcher } from './ChatList'
import { ClaudeBuddy } from './ClaudeBuddy'
import { CLAUDE_CODE } from '@private/renderer/ClaudeCode'
import { ChatPane, announceRename, cleanError, type ChatFeature } from './ChatPane'
import { RailIcon } from './RailIcon'
// the Market, Company and Lab pages load the first time they open (not with the app)
import { COMPANY, MARKET, Company, Kits, Market, Pixel } from '@private/renderer/pages'
import { ApprovalPrompt } from '@private/renderer/Approvals'
import { BROWSER, queueBrowserOpen } from '@private/renderer/browserLink'
import { TERMINAL, TERMINAL_ASK, TERMINAL_LEAVE_PAGE } from '@private/renderer/terminalLink'
import { RolesContext } from './roles'
import { PAGE_TITLE, RAIL_PANELS, RailPanel, type PagePanel, type PanelGo } from '@private/renderer/RailPanels'
import icon from '../../assets/sprout.svg'
import type { AssetKind } from '../../shared/assets'
import type { LibraryPage } from './LibraryTitles'
import { warmMarkdown } from './LazyMarkdown'
import { track } from './track'
import { onClaudeProgress } from './ccLive'
// the asset library's page loads the first time it opens
const AssetsPage = lazy(() => import('./AssetsPage').then((m) => ({ default: m.AssetsPage })))
const ReferencesPage = lazy(() => import('./ReferencesPage').then((m) => ({ default: m.ReferencesPage })))
const Settings = lazy(() => import('./Settings').then((m) => ({ default: m.Settings })))
const BrowserPane = lazy(() => import('@private/renderer/Browser').then((m) => ({ default: m.BrowserPane })))
// the terminal panel and xterm.js: loaded the first time it opens
const TerminalPane = lazy(() => import('@private/renderer/Terminal').then((m) => ({ default: m.TerminalPane })))
const AppPane = lazy(() => import('./AppPane').then((m) => ({ default: m.AppPane })))
const ProjectPage = lazy(() => import('./Projects').then((m) => ({ default: m.ProjectPage })))
const CanvasPanel = lazy(() => import('./Canvas').then((m) => ({ default: m.CanvasPanel })))
const WorkflowPanel = lazy(() => import('./Workflow').then((m) => ({ default: m.WorkflowPanel })))

const api = window.plotter
const EFFORT_KEY = 'plotter.effort'
/** Where the user was: the chats on screen and the feature open beside them, so a restart opens there again. */
const PLACE_KEY = 'plotter.place'
type Place = { left?: string; right?: string; split?: boolean; feature?: ChatFeature }
function keptPlace(): Place {
  try {
    return JSON.parse(localStorage.getItem(PLACE_KEY) ?? '{}') as Place
  } catch {
    return {}
  }
}

type SignedIn = Extract<AuthState, { signedIn: true }>

export function App(): React.JSX.Element {
  const [auth, setAuth] = useState<AuthState | null>(null)
  // the sign-in this window was opened on: when it ends by itself (not by Sign out) the chats stay on screen
  const [last, setLast] = useState<SignedIn | null>(null)
  useEffect(() => {
    void api.auth.state().then(setAuth)
    // the reply renderer loads once the first screen is up, while nothing else is happening
    warmMarkdown()
    return api.auth.onChanged(setAuth)
  }, [])
  useEffect(() => {
    if (auth?.signedIn) setLast(auth)
  }, [auth])
  const signedOut = useCallback((s: AuthState): void => {
    if (!s.signedIn) setLast(null)
    setAuth(s)
  }, [])
  if (!auth) return <div className="boot" />
  const shown = auth.signedIn ? auth : last
  if (!shown) return <SignIn onSignedIn={setAuth} />
  return (
    <SignInAgainProvider ended={!auth.signedIn} onState={setAuth}>
      <ChatApp auth={shown} setAuth={signedOut} />
    </SignInAgainProvider>
  )
}

// ---------------------------------------------------------------- sign in

function SignIn({ onSignedIn }: { onSignedIn: (s: AuthState) => void }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const go = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    try {
      onSignedIn(await api.auth.signIn())
    } catch (e) {
      setError(cleanError(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="signin">
      <div className="signin-card">
        <img src={icon} alt="" className="signin-logo" />
        <h1>Plotter</h1>
        <p className="muted">Your own chat app, running on your ChatGPT plan.</p>
        {busy ? (
          <>
            <p className="hint">Finish signing in in your browser…</p>
            <button className="btn ghost" onClick={() => void api.auth.cancelSignIn()}>
              Cancel
            </button>
          </>
        ) : (
          <button className="btn primary big" onClick={() => void go()}>
            Continue with ChatGPT
          </button>
        )}
        {error && <p className="error">{error}</p>}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------- chat

function ChatApp({ auth, setAuth }: { auth: SignedIn; setAuth: (s: AuthState) => void }): React.JSX.Element {
  const [chats, setChats] = useState<ChatSummary[]>([])
  const [model, setModel] = useState<Model | null>(null)
  const [modelError, setModelError] = useState<string | null>(null)
  const [effort, setEffortState] = useState<string>('')
  const [toast, setToast] = useState<string | null>(null)
  const [pdf, setPdf] = useState<{ bytes: Uint8Array | null; name: string; error?: string } | null>(null)
  const pdfJob = useRef(0)
  const [deleting, setDeleting] = useState<{ id: string; title: string } | null>(null)
  const [deletingAll, setDeletingAll] = useState(false)
  const [showWelcome, setShowWelcome] = useState(auth.planUsage && !auth.welcomeSeen)
  const [theme, setTheme] = useThemeSetting()
  useEffect(
    () =>
      window.plotter.page.onActed(({ action, args }) => {
        if (action === 'theme:set' && (args[0] === 'light' || args[0] === 'dark')) setTheme(args[0])
        if (/^(features|memory|connectors|market|plugins|skills|images|theme):/.test(action)) setPageRev((n) => n + 1)
      }),
    []
  )
  const [accountMenu, setAccountMenu] = useState(false)

  // Two sides: the left chat always; the right one when split. Each can show any chat, of either kind.
  const place = useMemo(keptPlace, [])
  const [leftId, setLeftId] = useState<string | null>(place.left ?? null)
  const [rightId, setRightId] = useState<string | null>(place.split ? (place.right ?? null) : null)
  const [split, setSplit] = useState(!!place.split && !!place.right)
  const [focus, setFocus] = useState<'left' | 'right'>('left')
  const [dropSide, setDropSide] = useState<'left' | 'right' | 'side' | null>(null)
  const side = split ? focus : 'left'
  const setSideId = (s: 'left' | 'right', id: string | null): void => (s === 'left' ? setLeftId(id) : setRightId(id))
  // What a side's *new* chat is (a ChatGPT chat, or a Claude Code chat), and text to start its message box with.
  type NewChat = { kind: ChatKind; seed?: string; projectId?: string; roleId?: string; team?: TeamSetup; build?: string; send?: boolean; map?: boolean; n: number }
  const [leftNew, setLeftNew] = useState<NewChat>({ kind: 'chatgpt', n: 0 })
  const [rightNew, setRightNew] = useState<NewChat>({ kind: 'chatgpt', n: 0 })
  const setSideNew = (s: 'left' | 'right', kind: ChatKind, seed?: string, projectId?: string, roleId?: string, team?: TeamSetup, build?: { ideaId?: string; send?: boolean; map?: boolean; folder?: string }): void =>
    (s === 'left' ? setLeftNew : setRightNew)((prev) => ({ kind, seed, projectId, roleId, team, ...(build?.ideaId ? { build: build.ideaId } : {}), ...(build?.send ? { send: true } : {}), ...(build?.map ? { map: true } : {}), ...(build?.folder ? { folder: build.folder } : {}), n: prev.n + 1 }))
  // Which kind of chat each side shows (a side's new chat may have been switched from its own menu).
  const [paneKind, setPaneKind] = useState<Record<'left' | 'right', ChatKind>>({ left: 'chatgpt', right: 'chatgpt' })
  const onLeftKind = useCallback((k: ChatKind) => setPaneKind((p) => (p.left === k ? p : { ...p, left: k })), [])
  const onRightKind = useCallback((k: ChatKind) => setPaneKind((p) => (p.right === k ? p : { ...p, right: k })), [])
  // What one side's chat sent to the other (that side answers it right away).
  const [leftIn, setLeftIn] = useState<{ from: HandOff; n: number; attach?: boolean } | undefined>(undefined)
  const [rightIn, setRightIn] = useState<{ from: HandOff; n: number; attach?: boolean } | undefined>(undefined)
  useEffect(
    () =>
      api.onSideDelivery((d) => {
        const set = d.pane === 'left' ? setLeftIn : setRightIn
        set((prev) => ({ from: d.from, n: (prev?.n ?? 0) + 1 }))
      }),
    []
  )
  const onLeftId = useCallback((id: string | null) => setLeftId(id), [])
  const onRightId = useCallback((id: string | null) => setRightId(id), [])

  // Rail panels: hovering an icon slides its own panel out (Chats, Customize, and each page's sections and items,
  // as ChatGPT's rail does); leaving closes it a moment later. "Docked" keeps Chats or Customize open beside the chat.
  type PanelKind = 'chats' | 'customize' | PagePanel
  const [panel, setPanel] = useState<PanelKind | null>(null)
  const [pinned, setPinned] = useState(() => localStorage.getItem('plotter.sidebarPinned') === '1')
  const [dockedPanel, setDockedPanel] = useState<'chats' | 'customize'>(() => (localStorage.getItem('plotter.dockedPanel') === 'customize' ? 'customize' : 'chats'))
  const shownPanel: PanelKind | null = panel ?? (pinned ? dockedPanel : null)
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const hoverIn = (kind: PanelKind): void => {
    // a page's panel only where the panels are built in (the public build's icons just open their pages)
    if (!RAIL_PANELS && kind !== 'chats' && kind !== 'customize') return
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => {
      setPanel(kind)
      hoverOpened.current = kind
    }, panel ? 0 : 120)
  }
  // the panel the pointer opened by resting on its icon: a click there then keeps it open rather than closing it
  const hoverOpened = useRef<PanelKind | null>(null)
  const hoverKeep = (): void => clearTimeout(hoverTimer.current)
  // While a chat is dragged out of the panel, the panel must stay (hiding the dragged row cancels the drag).
  const [dragging, setDragging] = useState(false)
  const draggingRef = useRef(false)
  /** The chat being dragged from the list (kept here, so the drop never depends on what the browser passes along). */
  const dragChat = useRef<string | null>(null)
  const hoverOut = (): void => {
    if (draggingRef.current) return
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => {
      setPanel(null)
      hoverOpened.current = null
    }, 300)
  }
  const clickPanel = (kind: 'chats' | 'customize'): void => {
    clearTimeout(hoverTimer.current)
    if (pinned) {
      setDockedPanel(kind)
      localStorage.setItem('plotter.dockedPanel', kind)
      setPanel(null)
    } else {
      const byHover = hoverOpened.current === kind
      hoverOpened.current = null
      setPanel((p) => (p === kind && !byHover ? null : kind))
    }
  }
  const togglePin = (): void => {
    const kind = shownPanel === 'customize' ? 'customize' : 'chats'
    setDockedPanel(kind)
    localStorage.setItem('plotter.dockedPanel', kind)
    setPinned((p) => {
      localStorage.setItem('plotter.sidebarPinned', p ? '0' : '1')
      return !p
    })
    setPanel(null)
  }
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('account')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [marketOpen, setMarketOpen] = useState(false)
  const [kitsOpen, setKitsOpen] = useState(false)
  // where the Market opens when another page sends you there (a service's page, or a search)
  // a Market page opened from somewhere else (a project's board, a chat's card): where its path leads back to
  const [marketBack, setMarketBack] = useState<{ project?: string; chat?: string } | null>(null)
  const [marketStart, setMarketStart] = useState<{ workflowId?: string; popularId?: string; query?: string; page?: 'plugins' | 'skills' | 'abilities' | 'workflows'; pluginId?: string; toolId?: string; gameTool?: string; skill?: { id: string; kitId: string } } | null>(null)
  // a role or kit to open at, when a rail panel's item was clicked
  const [roleStart, setRoleStart] = useState<string | null>(null)
  const [kitsStart, setKitsStart] = useState<{ kitId?: string; brandId?: string; perf?: boolean; partId?: string; studyId?: string; effectId?: string; ideaId?: string; view?: 'kits' | 'brands' | 'perf' | 'parts' | 'studies' | 'effects' | 'inbox' } | null>(null)
  const [companyOpen, setCompanyOpen] = useState(false)
  // which tab the Company page opens at: the open company, or all companies
  // the Company icon opens the list of companies; a company opens from there (or from the rail's panel)
  const [companyTab, setCompanyTab] = useState<'company' | 'companies'>('companies')
  // the pixel editor: sprites drawn by hand and by Claude Code
  const [pixelOpen, setPixelOpen] = useState(false)
  // a sprite to open at, when one was picked in the rail's panel (null: the list of sprites)
  const [pixelStart, setPixelStart] = useState<{ path: string | null; n: number }>({ path: null, n: 0 })
  // the asset library: everything to build with, opened at a kind when one was picked in the rail's panel
  const [assetsOpen, setAssetsOpen] = useState(false)
  // every reference a research kept (a page of the Library)
  const [refsOpen, setRefsOpen] = useState(false)
  const [assetsStart, setAssetsStart] = useState<{ kind: AssetKind | null; n: number }>({ kind: null, n: 0 })
  // the chat beside a page: open or not, the chat it shows, and its "new chat" signal
  const [pageChatOpen, setPageChatOpen] = useState(false)
  const [pageChatId, setPageChatId] = useState<string | null>(null)
  const [pageChatNew, setPageChatNew] = useState<NewChat>({ kind: 'chatgpt', n: 0 })
  // bumped when the chat beside a page changed something the page keeps its own copy of (it then reloads)
  const [pageRev, setPageRev] = useState(0)
  const [browserOpen, setBrowserOpen] = useState(() => BROWSER && localStorage.getItem('plotter-browser-open') === '1')
  useEffect(() => localStorage.setItem('plotter-browser-open', browserOpen ? '1' : '0'), [browserOpen])
  // a chat opens an address while the pane is closed: open the pane with it (an open pane takes it itself)
  const browserOpenRef = useRef(browserOpen)
  browserOpenRef.current = browserOpen
  useEffect(() => {
    if (!BROWSER) return
    const offOpen = api.browser.onOpen((url, chat) => {
      if (browserOpenRef.current) return
      queueBrowserOpen(url, chat)
      setBrowserOpen(true)
    })
    // the dev browser mode: a chat opened a page off screen; the pane opens on its tab
    const offMirror = api.browser.onMirror((m) => void (m.opened && !browserOpenRef.current && setBrowserOpen(true)))
    return () => {
      offOpen()
      offMirror()
    }
  }, [])
  // the terminal beside the chat: opened by its top bar button or a reply's Run button (it takes their asks itself)
  const [terminalOpen, setTerminalOpen] = useState(false)
  const [appOpen, setAppOpen] = useState(() => localStorage.getItem('plotter-app-open') === '1')
  useEffect(() => localStorage.setItem('plotter-app-open', appOpen ? '1' : '0'), [appOpen])
  useEffect(() => {
    if (!TERMINAL) return
    const open = (): void => setTerminalOpen(true)
    window.addEventListener(TERMINAL_ASK, open)
    return () => window.removeEventListener(TERMINAL_ASK, open)
  }, [])
  const [roles, setRoles] = useState<RoleEntity[]>([])
  useEffect(() => {
    const load = (): void => void api.roles.list().then(setRoles, () => setRoles([]))
    load()
    return api.roles.onChanged(load)
  }, [])
  // Projects: groups of chats with one shared Decided list; one project's page can be open instead of the chats.
  const [projects, setProjects] = useState<Project[]>([])
  const [projectOpen, setProjectOpen] = useState<string | null>(null)
  const refreshProjects = useCallback(() => void api.projects.list().then(setProjects), [])
  useEffect(() => {
    refreshProjects()
    return api.projects.onChanged(refreshProjects)
  }, [refreshProjects])
  const openSettings = (tab: SettingsTab): void => {
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(null)
    setSettingsTab(tab)
    setSettingsOpen(true)
    setPanel(null)
  }
  const [canvas, setCanvas] = useState<CanvasDoc | null>(null)
  const canvasApi = useMemo(() => ({ open: (doc: CanvasDoc) => (setWorkflow(null), setCanvas(doc)), current: canvas }), [canvas])
  // The features column, right of the chats (one or two) under the top bar: one feature at a time (a workflow diagram, a
  // plugin's screen, or a chat's brainstorm board or Build), then the browser and the terminal below it.
  // a workflow diagram (the Workflow mapper's, or one opened from a project or the top bar)
  const [workflow, setWorkflow] = useState<WorkflowTarget | null>(null)
  // a chat's board or Build: drawn by that chat, in the column's slot
  const [feature, setFeature] = useState<ChatFeature | null>(null)
  const onFeature = useCallback((f: ChatFeature | null) => {
    setFeature(f)
    if (f) (setWorkflow(null), setPluginScreen(null), setCanvas(null))
  }, [])
  const featureShares = useMemo(keptFeatureShares, [])
  // the workflow diagram in full screen (the chat steps aside until it is closed or shrunk again)
  const [sideFull, setSideFull] = useState(false)
  useEffect(() => {
    if (!workflow) setSideFull(false)
  }, [workflow])
  // the document canvas's kept share (a chat's diagram sits in its features column, which keeps its own)
  const sideWidth = useMemo(() => keptCanvasWidth(), [])
  const workflowApi = useMemo(
    () => ({ open: (id: string, copyId?: string) => (setCanvas(null), setFeature(null), setPluginScreen(null), setWorkflow((w) => (w?.id === id && !copyId ? w : { id, ...(copyId ? { copyId } : {}) }))), close: () => setWorkflow(null), current: workflow }),
    [workflow]
  )
  /** A workflow from the top bar or a project or company page: its chat on screen, with the diagram beside it. */
  const openWorkflow = (w: { id: string; chatId?: string }): void => {
    if (w.chatId && chats.some((c) => c.id === w.chatId)) showChat(w.chatId)
    else closePages()
    setCanvas(null)
    setFeature(null)
    setPluginScreen(null)
    setWorkflow({ id: w.id })
  }
  // a plugin's own screen (opened and put away from the top bar; one feature at a time)
  const [pluginScreen, setPluginScreen] = useState<PluginScreenTarget | null>(null)
  useEffect(() => {
    const toggle = (e: Event): void => {
      const t = (e as CustomEvent<PluginScreenTarget>).detail
      setPluginScreen((cur) => (cur?.pluginId === t.pluginId && cur.chatId === t.chatId ? null : t))
      setWorkflow(null)
      setFeature(null)
      setCanvas(null)
    }
    window.addEventListener('plotter-plugin-screen', toggle)
    return () => window.removeEventListener('plotter-plugin-screen', toggle)
  }, [])
  useEffect(() => {
    if (canvas) setPluginScreen(null)
  }, [canvas])
  const setWorkflowCopy = useCallback((copyId: string) => setWorkflow((w) => (w ? { ...w, copyId } : w)), [])

  const refreshList = useCallback(() => void api.chats.list().then(setChats), [])
  // a chat moved into a project by the main process (a Claude Code chat placed in one on its first run)
  useEffect(() => api.projects.onChanged(refreshList), [refreshList])
  // a chat the main process started (a code study's reader, nested under its lead) joins the list on its first progress
  const listed = useRef(new Set<string>())
  useEffect(() => void (listed.current = new Set(chats.map((c) => c.id))), [chats])
  useEffect(
    () =>
      onClaudeProgress((p) => {
        if (listed.current.has(p.chatId)) return
        listed.current.add(p.chatId)
        refreshList()
      }),
    [refreshList]
  )
  // a followed step waits for you (a dot on its chat); its notification clicked: open that chat
  const openChatRef = useRef<(id: string) => void>(() => undefined)
  useEffect(
    () =>
      api.chats.onNeedsYou((e) => {
        setChats((list) => list.map((c) => (c.id !== e.chatId ? c : e.needs ? { ...c, needsYou: e.needs } : (({ needsYou: _n, ...rest }) => rest)(c))))
        if (e.open) openChatRef.current(e.chatId)
      }),
    []
  )
  const openProject = projectOpen ? projects.find((p) => p.id === projectOpen) : undefined
  // the page on screen (the one in front, as the pages are drawn), for the chat beside it
  const pageOn: PageKind | null = settingsOpen
    ? 'settings'
    : marketOpen
      ? 'market'
      : kitsOpen
        ? 'kits'
        : openProject
            ? 'project'
            : companyOpen
              ? 'company'
                : pixelOpen
                  ? 'pixel'
                  : assetsOpen
                    ? 'assets'
                    : null
  /** Closes every full page and the hover panel (before opening one). */
  const closePages = (): void => {
    setMarketBack(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(null)
    setPanel(null)
  }
  // the Library's pages (one rail icon): opened at one, the last one opened next time (Sprites only while Pixel art is on)
  const feats = useFeatures()
  const lastLibrary = (): LibraryPage => {
    const kept = localStorage.getItem('plotter.library.page')
    return (kept === 'sprites' && feats.pixel) || kept === 'kits' || kept === 'brands' || kept === 'perf' || kept === 'parts' || kept === 'studies' || kept === 'effects' || kept === 'inbox' || kept === 'refs' ? kept : 'assets'
  }
  const openLibrary = (page: LibraryPage): void => {
    closePages()
    localStorage.setItem('plotter.library.page', page)
    if (page === 'assets') (setAssetsStart((x) => ({ kind: null, n: x.n + 1 })), setAssetsOpen(true))
    else if (page === 'sprites') (setPixelStart((x) => ({ path: null, n: x.n + 1 })), setPixelOpen(true))
    else if (page === 'refs') setRefsOpen(true)
    else (setKitsStart({ view: page }), setKitsOpen(true))
  }
  // where an item in a rail panel leads: its page, opened at that item
  const panelGo: PanelGo = {
    market: (open) => (closePages(), setMarketStart(open), setMarketOpen(true)),
    company: (tab?: 'company' | 'companies') => (closePages(), setCompanyTab(tab === 'company' ? 'company' : 'companies'), setCompanyOpen(true)),
    project: (id) => (closePages(), setProjectOpen(id)),
    chat: (id) => (closePages(), openChat(id)),
    lab: () => (setPanel(null), openSettings('lab')),
    pixel: (path) => (closePages(), setPixelStart((s) => ({ path: path ?? null, n: s.n + 1 })), setPixelOpen(true)),
    assets: (kind) => (closePages(), setAssetsStart((s) => ({ kind: kind ?? null, n: s.n + 1 })), setAssetsOpen(true)),
    refs: () => (closePages(), setRefsOpen(true)),
    role: (id) => (closePages(), setRoleStart(id ?? null), setCompanyTab('company'), setCompanyOpen(true)),
    kits: (open) => (closePages(), setKitsStart(open), setKitsOpen(true)),
    settings: (tab) => (setPanel(null), openSettings(tab))
  }
  // the page on screen, and each rail panel and the terminal opened, in the event record (Settings › Analysis)
  const pageNow = settingsOpen
    ? `settings:${settingsTab}`
    : marketOpen
      ? 'market'
      : kitsOpen
        ? `library:${kitsStart?.view ?? 'kits'}`
        : companyOpen
          ? 'company'
          : pixelOpen
            ? 'library:sprites'
            : assetsOpen
              ? 'library:assets'
              : refsOpen
                ? 'library:refs'
                : projectOpen
                  ? 'project'
                  : 'chat'
  useEffect(() => track('open', pageNow), [pageNow])
  useEffect(() => void (panel && track('use', `panel:${panel}`)), [panel])
  useEffect(() => void (terminalOpen && track('use', 'terminal')), [terminalOpen])
  useEffect(() => void (appOpen && track('use', 'app-panel')), [appOpen])
  const showToast = useCallback((m: string) => setToast(m), [])
  const backProject = marketBack?.project ? projects.find((x) => x.id === marketBack.project) : undefined
  const backChat = marketBack?.chat ? chats.find((x) => x.id === marketBack.chat) : undefined
  const marketBackTo = backProject
    ? { label: backProject.name, onGo: () => (closePages(), setProjectOpen(backProject.id)) }
    : backChat
      ? { label: backChat.title || 'the chat', onGo: () => (closePages(), openChat(backChat.id)) }
      : null
  // a page asks for the Market open at one of its plugins (a game project's tool to set up)
  useEffect(() => {
    const on = (e: Event): void => {
      const d = (e as CustomEvent<{ gameTool?: string; from?: { project?: string; chat?: string } }>).detail ?? {}
      panelGo.market(d.gameTool ? { gameTool: d.gameTool } : {})
      setMarketBack(d.from ?? null)
    }
    window.addEventListener('plotter-open-market', on)
    return () => window.removeEventListener('plotter-open-market', on)
  })
  // a page asks for the terminal (a tool's Install): it gives way to the chat it came from, else to the chats, where the panel is
  useEffect(() => {
    if (!TERMINAL) return
    const leave = (): void => (closePages(), backChat && openChat(backChat.id))
    window.addEventListener(TERMINAL_LEAVE_PAGE, leave)
    return () => window.removeEventListener(TERMINAL_LEAVE_PAGE, leave)
  })
  // the plan meter's See usage: Settings › Analysis
  useEffect(() => {
    const on = (): void => panelGo.settings('analysis')
    window.addEventListener('plotter-open-usage', on)
    return () => window.removeEventListener('plotter-open-usage', on)
  })
  // a chat's Recipe card asks to build: Library › Inbox opens at that suggestion with its Build sheet
  useEffect(() => {
    const on = (e: Event): void => {
      const id = String((e as CustomEvent<string>).detail ?? '')
      if (id) panelGo.kits({ view: 'inbox', ideaId: id })
    }
    window.addEventListener('plotter-open-inbox', on)
    return () => window.removeEventListener('plotter-open-inbox', on)
  })

  const loadModel = useCallback(() => {
    setModelError(null)
    api
      .model()
      .then((m) => {
        setModel(m)
        const saved = localStorage.getItem(EFFORT_KEY)
        const has = (e: string | null): e is string => !!e && m.efforts.some((l) => l.effort === e)
        setEffortState(has(saved) ? saved : has('medium') ? 'medium' : m.defaultEffort)
      })
      .catch((e) => setModelError(cleanError(e)))
  }, [])

  useEffect(() => {
    refreshList()
    loadModel()
  }, [refreshList, loadModel])
  // the place kept from last time: a chat deleted since is let go once the list is in, and the feature that was open
  // beside a chat opens again in it (Build at its best step, the brainstorm)
  useEffect(() => {
    void api.chats.list().then((list) => {
      const gone = (id?: string): boolean => !!id && !list.some((c) => c.id === id)
      if (gone(place.left)) setLeftId((id) => (id === place.left ? null : id))
      if (gone(place.right)) (setRightId((id) => (id === place.right ? null : id)), setSplit(false))
      const f = place.feature
      if (f && (f.key === place.left || f.key === place.right) && !gone(f.key)) askFeature(f.key, { kind: f.kind }, true)
    })
  }, [place])
  useEffect(() => {
    const kept: Place = { ...(leftId ? { left: leftId } : {}), ...(split && rightId ? { right: rightId, split: true } : {}), ...(feature && !feature.key.startsWith('new:') ? { feature } : {}) }
    localStorage.setItem(PLACE_KEY, JSON.stringify(kept))
  }, [leftId, rightId, split, feature])

  const setEffort = (e: string): void => {
    setEffortState(e)
    localStorage.setItem(EFFORT_KEY, e)
  }

  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 6000)
    return () => clearTimeout(t)
  }, [toast])

  /** Opens a chat on a side (the focused one unless given). Already open on the other side: just go there. */
  // the latest openChat, for the notification above (called only after this render, once openChat exists)
  openChatRef.current = (x) => openChat(x)
  const openChat = (id: string, where: 'left' | 'right' = side): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(null)
    if (where === 'right') setSplit(true)
    const other = where === 'left' ? rightId : leftId
    if (split && other === id && where !== side) return setFocus(where === 'left' ? 'right' : 'left')
    if (split && other === id) {
      // dropped on the other side: swap the two
      setSideId(where === 'left' ? 'right' : 'left', where === 'left' ? leftId : rightId)
    }
    setSideId(where, id)
    setFocus(where)
  }

  /** A new chat on this side; seed: a message put ready in its box (Analysis' Look into this). */
  const newChat = (seed?: string): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(null)
    setSideNew(side, 'chatgpt', seed)
    setSideId(side, null)
  }

  /** Opens a new Claude Code chat right away (on this side, or beside it). */
  const newClaudeChat = (beside: boolean): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(null)
    const where: 'left' | 'right' = beside ? (side === 'left' ? 'right' : 'left') : side
    if (where === 'right') setSplit(true)
    setSideNew(where, 'claude')
    setSideId(where, null)
    setFocus(where)
  }

  const closeRight = (): void => {
    setSplit(false)
    setRightId(null)
    setFocus('left')
  }
  /** A chat brought to the front: already on screen, it takes the focus; else it opens on the side worked in. */
  const showChat = (id: string): void => {
    if (leftId === id) return (closePages(), setFocus('left'))
    if (split && rightId === id) return (closePages(), setFocus('right'))
    openChat(id)
  }
  // what is on screen, by the key a chat's feature names it with (a new chat: its side)
  const onScreen = [leftId ?? 'new:left', ...(split ? [rightId ?? 'new:right'] : [])]
  const onScreenRef = useRef(onScreen)
  onScreenRef.current = onScreen
  // a chat's feature goes when its chat leaves the screen (opened again from the top bar's menu)
  useEffect(() => {
    setFeature((f) => (f && !onScreenRef.current.includes(f.key) ? null : f))
    setPluginScreen((t) => (t?.chatId && !onScreenRef.current.includes(t.chatId) ? null : t))
    const open = workflow?.id
    if (open)
      void api.workflow.get(open).then((w) => {
        if (w?.chatId && !onScreenRef.current.includes(w.chatId)) setWorkflow((cur) => (cur?.id === open ? null : cur))
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leftId, rightId, split])

  // The top bar: the chat being worked in, its project, and the project's features.
  const workedIn = side === 'left' ? leftId : rightId
  const workedChat = workedIn ? chats.find((c) => c.id === workedIn) : undefined
  const workedProject = projects.find((x) => x.id === (workedIn ? workedChat?.projectId : (side === 'left' ? leftNew : rightNew).projectId))
  /** An item picked in a feature's menu: its chat on screen, and the item open in the column. */
  const pickFeature = (row: FeatureRow): void => {
    if (row.kind === 'workflow') return openWorkflow({ id: row.id, ...(row.chatId ? { chatId: row.chatId } : {}) })
    if (!row.chatId) return
    askFeature(row.chatId, { kind: row.kind })
    showChat(row.chatId)
  }
  /**
   * + New in a feature's menu: started in the chat being worked in when it has none of that kind yet (and can have
   * one), else in a new chat in the same project.
   */
  const newFeature = async (kind: FeatureKind): Promise<void> => {
    const c = workedChat
    const kindHere = c?.kind ?? paneKind[side]
    const has = !c ? false : kind === 'board' ? c.board !== undefined : kind === 'workflow' ? !!c.workflows : (await api.build.list({ chatId: c.id }).catch(() => [])).some((i) => i.kind !== 'research')
    const can = kindHere !== 'claude' && (kind === 'board' || !c?.teamMembers)
    if (can && !has) return askFeature(workedIn ?? `new:${side}`, { kind })
    closePages()
    setSideNew(side, 'chatgpt', undefined, workedProject?.id)
    setSideId(side, null)
    askFeature(`new:${side}`, { kind })
  }

  /** Converts a whole chat, or one reply with its question, to a PDF and shows it; Download in the preview saves it. */
  const savePdf = useCallback((messageId: string | undefined, target: { id: string; title: string }): void => {
    const job = ++pdfJob.current
    setPdf({ bytes: null, name: target.title || 'Plotter chat' }) // the preview opens at once, saying Converting…
    api.pdf.make(target.id, messageId).then(
      (bytes) => {
        if (pdfJob.current === job) setPdf((p) => p && { ...p, bytes })
        else void api.pdf.discard() // closed while converting
      },
      (e: unknown) => {
        if (pdfJob.current === job) setPdf((p) => p && { ...p, error: e instanceof Error ? e.message : String(e) })
      }
    )
  }, [])
  const closePdf = (): void => {
    pdfJob.current++
    setPdf(null)
    void api.pdf.discard()
  }

  /** Rename, pin or archive from the chat list's ⋯ menu; a renamed open chat shows its new name at once. */
  const updateChat = useCallback((id: string, patch: ChatMetaPatch): void => {
    void api.chats.update(id, patch).then((list) => {
      setChats(list)
      if (patch.projectId !== undefined) refreshProjects()
    })
    if (patch.title) announceRename(id, patch.title)
    if (patch.projectId !== undefined) window.dispatchEvent(new CustomEvent('plotter-chat-project', { detail: { id, projectId: patch.projectId } }))
  }, [refreshProjects])

  /** A new project (with a chat moved into it, when given); its page opens. */
  const newProject = async (chatId?: string, name?: string): Promise<void> => {
    const from = chatId ? chats.find((c) => c.id === chatId) : undefined
    const p = await api.projects.create(name ?? from?.title ?? 'New project')
    if (chatId) updateChat(chatId, { projectId: p.id })
    refreshProjects()
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setProjectOpen(p.id)
  }
  /** A new team chat (roles working on one purpose together), on the focused side, its purpose typed in. */
  const newTeamChat = (team: TeamSetup): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setSideNew(side, 'chatgpt', team.purpose, undefined, undefined, team)
    setSideId(side, null)
  }
  /** A new chat with a role, on the focused side. */
  const newRoleChat = (roleId: string, projectId?: string, seed?: string): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    // a Claude Code role works in a Claude Code chat (in a project folder); the others in a ChatGPT chat
    const engine = roles.find((r) => r.id === roleId)?.engine === 'claude' && CLAUDE_CODE ? 'claude' : 'chatgpt'
    setSideNew(side, engine, seed, projectId, roleId)
    setSideId(side, null)
  }
  /** A new chat of a kind inside a project, on the focused side. */
  const newChatInProject = (kind: ChatKind, projectId: string, seed?: string): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    setSideNew(side, kind, seed, projectId)
    setSideId(side, null)
  }
  /**
   * Build on a Lab suggestion, as the user chose on its sheet: ChatGPT adds a line or makes a skill, role, tool or
   * plugin, or compares buying with building (its first message goes at once, and the chat carries the suggestion:
   * its plan and tools come with each reply); Claude Code a plugin with a screen or a project change (its message
   * waits in the box, for its folder); a workflow is mapped by the Workflow mapper in a new chat; a project is made.
   */
  const buildIdea = (idea: LabIdea): void => {
    const plan = idea.plan
    if (!plan) return
    // a project is made at once, with the suggestion as its notes, and its page opens
    if (plan.becomes === 'project')
      return void api.lab.startProject(idea.id).then(async (id) => {
        // the new project joins the list first, so its page has it
        setProjects(await api.projects.list())
        closePages()
        setProjectOpen(id)
      })
    closePages()
    // a workflow: a new chat with the Workflow mapper called in, mapping it from the suggestion
    if (plan.becomes === 'workflow') {
      setSideNew(side, 'chatgpt', `${plan.name}: ${plan.how}`, plan.projectId, undefined, undefined, { ideaId: idea.id, map: true })
      return setSideId(side, null)
    }
    // a capability whose pieces include code or a screen: Claude Code builds it as a plugin in a new folder of its own
    if (plan.becomes === 'capability' && CLAUDE_CODE && recipeNeedsCode(idea.recipe))
      return void api.lab.buildFolder(idea.id).then(({ folder, task }) => (setSideNew(side, 'claude', task, plan.projectId, undefined, undefined, { folder }), setSideId(side, null)))
    const what = `“${plan.name}” (${IDEA_BECOMES[plan.becomes].label.toLowerCase()})`
    if ((plan.becomes === 'screen' || plan.becomes === 'change') && CLAUDE_CODE) {
      setSideNew(side, 'claude', `Build ${what} from my Lab suggestion “${idea.title}” (id ${idea.id}): ${plan.how}

First tell me exactly what you will make and wait for my yes; when it is done, call idea_mark_built.`, plan.projectId)
    } else setSideNew(side, 'chatgpt', plan.becomes === 'decide' ? `Help me decide: ${plan.name}.` : plan.becomes === 'line' ? `Add “${plan.name}” to ${plan.into} from my Lab.` : `Build ${what} from my Lab.`, plan.projectId, undefined, undefined, { ideaId: idea.id, send: true })
    setSideId(side, null)
  }
  const sideInfo = (s: 'left' | 'right'): BesideChat => {
    const id = s === 'left' ? leftId : rightId
    const c = id ? chats.find((x) => x.id === id) : undefined
    return { pane: s, chatId: id, kind: c?.kind ?? paneKind[s], title: c?.title ?? '' }
  }

  /** Every chat goes (only the chats: diagrams, projects, to-dos, what was decided, roles and code stay); both panes start fresh. */
  const removeAllChats = async (): Promise<void> => {
    setChats(await api.chats.removeAll())
    setLeftId(null)
    setRightId(null)
  }

  const removeChat = async (id: string): Promise<void> => {
    await api.chats.remove(id)
    if (leftId === id) setLeftId(null)
    if (rightId === id) setRightId(null)
    refreshList()
  }

  const signOut = async (): Promise<void> => {
    setAuth(await api.auth.signOut())
  }

  // Dragging a chat from the list: drop it on the right half to open it beside, or the left half to open it there.
  /** A drag from the Chats panel began: a chat (its id) or a new chat ('new:chatgpt' / 'new:claude'). */
  const beginDrag = (what: string): void => {
    dragChat.current = what
    draggingRef.current = true
    clearTimeout(hoverTimer.current)
    // after the drag has begun: let it pass through the panel to the chat area beneath
    setTimeout(() => setDragging(true), 0)
  }
  const startDrag = (e: React.DragEvent, what: string, label: string): void => {
    e.dataTransfer.setData('application/x-plotter-chat', what)
    e.dataTransfer.setData('text/plain', label)
    e.dataTransfer.effectAllowed = 'move'
    beginDrag(what)
  }
  const lastDrag = useRef(0)
  const endDrag = (): void => {
    lastDrag.current = Date.now() // a drag never also counts as a click
    setTimeout(() => (dragChat.current = null), 0)
    draggingRef.current = false
    setDragging(false)
    setDropSide(null)
    if (!pinned) setPanel(null)
  }
  /** A new chat of a kind dropped on a side. */
  const openNew = (kind: ChatKind, where: 'left' | 'right'): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setCompanyOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setRefsOpen(false)
    if (where === 'right') setSplit(true)
    setProjectOpen(null)
    setSideNew(where, kind)
    setSideId(where, null)
    setFocus(where)
  }

  const chatDrag = (e: React.DragEvent): boolean => !!dragChat.current || e.dataTransfer.types.includes('application/x-plotter-chat')
  const sideAt = (e: React.DragEvent<HTMLDivElement>): 'left' | 'right' => {
    const r = e.currentTarget.getBoundingClientRect()
    return e.clientX - r.left > r.width / 2 ? 'right' : 'left'
  }
  const onPanesDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!chatDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    setDropSide(sideAt(e))
  }
  const onPanesDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!chatDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    const id = dragChat.current ?? (e.dataTransfer.getData('application/x-plotter-chat') || null)
    dragChat.current = null
    setDropSide(null)
    if (id?.startsWith('new:')) openNew(id === 'new:claude' ? 'claude' : 'chatgpt', sideAt(e))
    else if (id) openChat(id, sideAt(e))
  }

  // While a chat is dragged, the whole screen takes it: the chat (or the page, which a dropped chat replaces) and the
  // panel beside it (a diagram, a document), or two chats side by side. Dropped on a side, it replaces what is there.
  // A page is never beside anything: while one is open, the panel waits until the chats are back.
  type DropKey = 'left' | 'right' | 'side'
  const pageOpen = settingsOpen || marketOpen || kitsOpen || companyOpen || pixelOpen || assetsOpen || refsOpen || !!openProject
  // a plugin screen shows while its chat is on screen
  const screenOn = !!pluginScreen && !workflow && !pageOpen && (!pluginScreen.chatId || onScreen.includes(pluginScreen.chatId))
  const [dropZones, setDropZones] = useState<{ key: DropKey; x1: number; x2: number; label: string }[] | null>(null)
  useLayoutEffect(() => {
    if (!dragging) return setDropZones(null)
    const mainEl = document.querySelector(pageOpen ? '.shell > .market-page, .shell > .settings-page' : '.shell > .panes')
    if (!mainEl) return setDropZones(null)
    const m = mainEl.getBoundingClientRect()
    const s = document.querySelector('.shell > .canvas-panel')?.getBoundingClientRect()
    const mid = m.left + m.width / 2
    const what = workflow ? 'the diagram' : 'the document'
    const zones: { key: DropKey; x1: number; x2: number; label: string }[] = pageOpen
      ? [{ key: 'left', x1: m.left, x2: mid, label: 'Open here' }, { key: 'right', x1: mid, x2: m.right, label: 'Open side by side' }]
      : s
        ? [
            { key: 'left', x1: m.left, x2: m.right, label: 'Open here' },
            { key: 'side', x1: s.left, x2: s.right, label: `Open here instead of ${what}` }
          ]
        : [
            { key: 'left', x1: m.left, x2: mid, label: split ? 'Open on the left' : 'Open here' },
            { key: 'right', x1: mid, x2: m.right, label: split ? 'Open on the right' : 'Open side by side' }
          ]
    setDropZones(zones)
  }, [dragging])
  const zoneAt = (x: number): DropKey | null => dropZones?.find((z) => x >= z.x1 && x < z.x2)?.key ?? null
  const dropOn = (key: DropKey, id: string): void => {
    if (key === 'side') {
      setWorkflow(null)
      setCanvas(null)
    }
    const where = key === 'side' ? 'right' : key
    if (id.startsWith('new:')) openNew(id === 'new:claude' ? 'claude' : 'chatgpt', where)
    else openChat(id, where)
  }
  const onLayerDragOver = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!chatDrag(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const key = zoneAt(e.clientX)
    setDropSide(key)
  }
  const onLayerDrop = (e: React.DragEvent<HTMLDivElement>): void => {
    if (!chatDrag(e)) return
    e.preventDefault()
    e.stopPropagation()
    const id = dragChat.current ?? (e.dataTransfer.getData('application/x-plotter-chat') || null)
    const key = zoneAt(e.clientX)
    dragChat.current = null
    setDropSide(null)
    if (id && key) dropOn(key, id)
  }

  const paneProps = {
    model,
    modelError,
    loadModel,
    effort,
    setEffort,
    planUsage: auth.planUsage,
    refreshList,
    toast: showToast,
    savePdf,
    pdfBusy: !!pdf
  }

  const rightPane = (
          <ChatPane
            {...paneProps}
            chatId={rightId}
            onChatId={onRightId}
            side="right"
            split
            focused={focus === 'right'}
            onFocus={() => setFocus('right')}
            onClose={closeRight}
            newChat={rightNew}
            beside={sideInfo('left')}
            incoming={rightIn}
            projects={projects}
            feature={feature}
            onFeature={onFeature}
            onKind={onRightKind}
            sendBeside={(from) => setLeftIn((prev) => ({ from, attach: true, n: (prev?.n ?? 0) + 1 }))}
          />
  )

  return (
    <RolesContext.Provider value={roles}>
    <CanvasContext.Provider value={canvasApi}>
    <WorkflowContext.Provider value={workflowApi}>
    <div className={`shell ${canvas && !workflow && !pageOpen ? 'with-canvas' : ''} ${(workflow && !pageOpen) || screenOn ? 'with-workflow' : ''} ${pinned ? 'pinned' : ''} ${workflow && sideFull && !pageOpen ? 'side-full' : ''}`} style={sideWidth}>
      {/* The rail: always there. Hovering an icon slides its panel out (Chats, Customize); a docked panel stays. */}
      <nav className="rail">
        <div className="rail-top">
          <button className="rail-logo" title="New chat" onClick={() => newChat()}>
            <img src={icon} alt="Plotter" />
          </button>
          <button
            className={`rail-btn ${shownPanel === 'chats' ? 'on' : ''}`}
            title="Chats"
            onMouseEnter={() => hoverIn('chats')}
            onMouseLeave={hoverOut}
            onClick={() => clickPanel('chats')}
          >
            <RailIcon name="home" />
          </button>
          <button
            className={`rail-btn ${shownPanel === 'customize' ? 'on' : ''}`}
            title="Customize"
            onMouseEnter={() => hoverIn('customize')}
            onMouseLeave={hoverOut}
            onClick={() => clickPanel('customize')}
          >
            <RailIcon name="customize" />
          </button>
        </div>
        <div className="rail-fill" />
        <div className="rail-bottom">
          {MARKET && (
            <button
              className={`rail-btn ${marketOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('market')}
              onMouseLeave={hoverOut}
              title="Market: your tools"
              onClick={() => {
                setSettingsOpen(false)
                setPanel(null)
                setKitsOpen(false)
                setCompanyOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setRefsOpen(false)
                setMarketOpen(!marketOpen)
              }}
            >
              <RailIcon name="market" />
            </button>
          )}
          {COMPANY && (
            <button
              className={`rail-btn ${companyOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('company')}
              onMouseLeave={hoverOut}
              title="Company: your projects and your team of roles"
              onClick={() => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setKitsOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setPixelOpen(false)
                setAssetsOpen(false)
                setRefsOpen(false)
                setCompanyTab('companies')
                setCompanyOpen(!companyOpen)
              }}
            >
              <RailIcon name="company" />
            </button>
          )}
          <button
            className={`rail-btn ${assetsOpen || refsOpen || pixelOpen || kitsOpen ? 'on' : ''}`}
            onMouseEnter={() => hoverIn('library')}
            onMouseLeave={hoverOut}
            title="Library: assets, sprites, design kits, brands, performance, parts, studies, effects and the inbox: what you build with"
            onClick={() => (assetsOpen || refsOpen || pixelOpen || kitsOpen ? closePages() : openLibrary(lastLibrary()))}
          >
            <RailIcon name="library" />
          </button>
          <button
            className={`rail-btn ${settingsOpen ? 'on' : ''}`}
            title="Settings"
            onMouseEnter={() => hoverIn('settings')}
            onMouseLeave={hoverOut}
            onClick={() => (setPanel(null), settingsOpen ? setSettingsOpen(false) : openSettings('general'))}
          >
            <RailIcon name="settings" />
          </button>
          <button
            className={`rail-avatar ${accountMenu ? 'open' : ''}`}
            title={auth.account.email ?? 'Account'}
            onClick={(e) => {
              e.stopPropagation()
              setAccountMenu((o) => !o)
            }}
          >
            {auth.account.picture ? (
              <img src={auth.account.picture} alt="" className="avatar" />
            ) : (
              <div className="avatar letter">{(auth.account.name ?? auth.account.email ?? '?')[0]?.toUpperCase()}</div>
            )}
          </button>
          {accountMenu && (
            <AccountMenu
              name={auth.account.name}
              email={auth.account.email}
              onClose={() => setAccountMenu(false)}
              onUsage={() => void api.plan.open('chatgpt')}
              onSettings={() => openSettings('account')}
              onSignOut={() => void signOut()}
            />
          )}
        </div>
      </nav>

      {/* The panel: a card that slides over the chat on hover, or sits beside it when docked. */}
      <aside className={`sidebar ${panel ? 'open' : ''} ${dragging ? 'dragging' : ''}`} onMouseEnter={hoverKeep} onMouseLeave={hoverOut}>
        {shownPanel && shownPanel !== 'chats' && shownPanel !== 'customize' ? (
          <>
            <div className="sidebar-head">
              <span className="sidebar-title">{PAGE_TITLE[shownPanel]}</span>
            </div>
            <RailPanel kind={shownPanel} open={!!panel} projects={projects} chats={chats} go={panelGo} />
          </>
        ) : shownPanel === 'customize' ? (
          <>
            <div className="sidebar-head">
              <span className="sidebar-title">Customize</span>
              <button className="pin-btn" title={pinned ? 'Undock (open on hover)' : 'Dock'} onClick={togglePin}>
                <RailIcon name={pinned ? 'unpin' : 'pin'} />
              </button>
            </div>
            <CustomizePanel open={!!panel || pinned} onSettings={openSettings} />
          </>
        ) : (
          <>
            <div className="sidebar-head">
              <span className="sidebar-title">Plotter</span>
              <div className="head-btns">
                <button className={`pin-btn ${searching ? 'on' : ''}`} title="Search chats" onClick={() => {
                    if (searching) setQuery('')
                    setSearching(!searching)
                  }}>
                  <RailIcon name="search" />
                </button>
                <button className="pin-btn" title={pinned ? 'Undock (open on hover)' : 'Dock'} onClick={togglePin}>
                  <RailIcon name={pinned ? 'unpin' : 'pin'} />
                </button>
              </div>
            </div>
            {/* the open company first, apart from the New chat buttons: the projects below are its */}
            <CompanySwitcher visible={shownPanel === 'chats'} onOpenCompanies={() => (panelGo.company('companies'), !pinned && setPanel(null))} />
            {searching && <input className="chat-search" autoFocus placeholder="Search chats" value={query} onChange={(e) => setQuery(e.target.value)} />}
            <button
              className="side-item"
              title="New ChatGPT chat (or drag it to a side)"
              draggable
              onDragStart={(e) => startDrag(e, 'new:chatgpt', 'New chat')}
              onDragEnd={endDrag}
              onClick={() => Date.now() - lastDrag.current > 400 && newChat()}
            >
              <img src={icon} alt="" className="side-item-icon" /> New chat
            </button>
            {CLAUDE_CODE && (
            <button
              className="side-item claude-new"
              title="New Claude Code chat (or drag it to a side)"
              draggable
              onDragStart={(e) => startDrag(e, 'new:claude', 'New Claude Code chat')}
              onDragEnd={endDrag}
              onClick={() => Date.now() - lastDrag.current > 400 && newClaudeChat(false)}
            >
              <ClaudeBuddy size={20} /> New Claude Code chat
            </button>
            )}
            <ChatList
              chats={chats}
              activeIds={pageOpen ? [] : [leftId, split ? rightId : null].filter((x): x is string => !!x)}
              focusId={pageOpen ? null : split ? (focus === 'right' ? rightId : leftId) : leftId}
              query={query}
              visible={shownPanel === 'chats'}
              onOpen={(id) => {
                openChat(id)
                if (!pinned) setPanel(null)
              }}
              onUpdate={updateChat}
              onDelete={(c) => setDeleting({ id: c.id, title: c.title })}
              onDeleteAll={() => setDeletingAll(true)}
              onPdf={PDF_EXPORT ? (c) => savePdf(undefined, c) : undefined}
              onOpenBeside={(id) => {
                openChat(id, side === 'left' || !split ? 'right' : 'left')
                if (!pinned) setPanel(null)
              }}
              onDragStart={beginDrag}
              onDragEnd={endDrag}
              projects={projects}
              openProjectId={projectOpen}
              onOpenProject={(id) => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setKitsOpen(false)
                setCompanyOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setRefsOpen(false)
                setProjectOpen(id)
                if (!pinned) setPanel(null)
              }}
              onNewProject={(id, name) => void newProject(id, name)}
              dragged={() => (dragChat.current && !dragChat.current.startsWith('new:') ? dragChat.current : null)}
            />
          </>
        )}
      </aside>

      {marketOpen && !settingsOpen && (
        <Suspense fallback={<div className="page-loading" />}>
        <Market
          key={`${JSON.stringify(marketStart ?? {})}-${pageRev}`}
          {...(marketStart ? { start: marketStart } : {})}
          {...(marketBackTo ? { back: marketBackTo } : {})}
          onClose={() => (setMarketOpen(false), setMarketStart(null), setMarketBack(null))}
          onOpenWorkflow={openWorkflow}
          onTryInChat={(text) => {
            // a new chat with the prompt typed in (not sent), as ChatGPT's "Try in chat"
            setMarketOpen(false)
            setSideNew(side, 'chatgpt', text)
            setSideId(side, null)
          }}
        />
        </Suspense>
      )}
      <ApprovalPrompt />
      {kitsOpen && !settingsOpen && !marketOpen && (
        <Suspense fallback={<div className="page-loading" />}>
          <Kits key={JSON.stringify(kitsStart ?? {})} {...(kitsStart ? { start: kitsStart } : {})} onClose={() => (setKitsOpen(false), setKitsStart(null))} onLibrary={openLibrary} onBuild={buildIdea} onSkill={(skill) => (closePages(), setMarketStart({ page: 'skills', skill }), setMarketOpen(true))} onChat={(go) => ('chatId' in go ? openChat(go.chatId) : (setKitsOpen(false), setSideNew(side, 'chatgpt', go.text, go.projectId, undefined, undefined, { send: !go.draft }), setSideId(side, null)))} />
        </Suspense>
      )}
      {companyOpen && !settingsOpen && !marketOpen && !kitsOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
        <Company
          key={`${companyTab}:${roleStart ?? ''}`}
          startTab={companyTab}
          projects={projects}
          chats={chats}
          onClose={() => (setCompanyOpen(false), setRoleStart(null))}
          onOpenProject={(id) => {
            setCompanyOpen(false)
            setProjectOpen(id)
          }}
          onStartChat={(id) => newRoleChat(id)}
          onStartTeam={newTeamChat}
          onOpenChat={(id) => {
            setCompanyOpen(false)
            openChat(id)
          }}
          {...(roleStart ? { startRole: roleStart } : {})}
          onTryInChat={(text) => {
            // making a skill for a role: a new chat with the request typed in (not sent)
            setCompanyOpen(false)
            setSideNew(side, 'chatgpt', text)
            setSideId(side, null)
          }}
          onOpenMarket={(open) => {
            // a tool for a role: its page in the Market, or a search there
            setCompanyOpen(false)
            setMarketStart(open)
            setMarketOpen(true)
          }}
          onOpenWorkflow={openWorkflow}
          onStartTodo={(roleId, text, projectId) => newRoleChat(roleId, projectId, text)}
          onNewProject={() =>
            void api.projects.create('New project').then((p) => {
              refreshProjects()
              newChatInProject(paneKind[side] ?? 'chatgpt', p.id)
            })
          }
        />
        </Suspense>
      )}
      {pixelOpen && !settingsOpen && !marketOpen && !kitsOpen && !companyOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <Pixel key={pixelStart.n} {...(pixelStart.n ? { start: pixelStart.path } : {})} onClose={() => setPixelOpen(false)} onLibrary={openLibrary} />
        </Suspense>
      )}
      {refsOpen && !settingsOpen && !marketOpen && !kitsOpen && !companyOpen && !pixelOpen && !assetsOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <ReferencesPage onLibrary={openLibrary} />
        </Suspense>
      )}
      {assetsOpen && !settingsOpen && !marketOpen && !kitsOpen && !companyOpen && !pixelOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <AssetsPage key={assetsStart.n} start={assetsStart.kind} toast={showToast} onLibrary={openLibrary} />
        </Suspense>
      )}

      {openProject && !settingsOpen && !marketOpen && !kitsOpen && (
        <Suspense fallback={<div className="page-loading" />}>
        <ProjectPage
          project={openProject}
          chats={chats}
          onClose={() => setProjectOpen(null)}
          onOpenChat={(id) => openChat(id)}
          onNewChat={(kind, seed) => newChatInProject(kind, openProject.id, seed)}
          onRemoveChat={(id) => updateChat(id, { projectId: null })}
          onRoleChat={(roleId) => newRoleChat(roleId, openProject.id)}
          onStartTodo={(roleId, text) => newRoleChat(roleId, openProject.id, text)}
          onOpenKit={(scopedId) => (setKitsStart({ kitId: scopedId }), setKitsOpen(true))}
          onOpenWorkflow={openWorkflow}
          onOpenBuild={(i) => {
            if (!i.chatId) return
            askFeature(i.chatId, i.kind === 'research' ? { kind: 'board', tab: 'research' } : { kind: 'build', step: i.kind })
            showChat(i.chatId)
          }}
          onDeleted={() => {
            setProjectOpen(null)
            refreshProjects()
            refreshList()
          }}
          toast={showToast}
        />
        </Suspense>
      )}

      {settingsOpen && (
        <Suspense fallback={<div className="page-loading" />}>
        <Settings
          key={pageRev}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          account={auth.account}
          planUsage={auth.planUsage}
          theme={theme}
          setTheme={setTheme}
          onUsage={() => void api.plan.open('chatgpt')}
          onSignOut={() => void signOut()}
          chats={chats}
          onOpenChat={(id) => openChat(id)}
          onUpdateChat={updateChat}
          onDeleteChat={(c) => setDeleting({ id: c.id, title: c.title })}
          onBuild={buildIdea}
          onNewChat={newChat}
          onOpenMarket={
            MARKET
              ? () => {
                  setSettingsOpen(false)
                  setMarketOpen(true)
                }
              : undefined
          }
        />
        </Suspense>
      )}

      {/* Plotter's agent, on every page (not on chats, where it got in the way): the sprout-bot, and a speech bubble with
          its latest reply when it is open */}
      {pageOn && (
      <PageAgent open={pageChatOpen} onToggle={() => setPageChatOpen((o) => !o)}>
          <div className="page-bubble" role="dialog" aria-label="Plotter's agent">
            <div className="page-bubble-head">
              <button className="link" title="Start over" onClick={() => (setPageChatId(null), setPageChatNew((n) => ({ kind: 'chatgpt', n: n.n + 1 })))}>
                Start over
              </button>
              <button className="pane-close" title="Close" onClick={() => setPageChatOpen(false)}>
                ×
              </button>
            </div>
            <ChatPane
              {...paneProps}
              bubble
              page={pageOn}
              chatId={pageChatId}
              onChatId={setPageChatId}
              side="right"
              split={false}
              focused
              onFocus={() => undefined}
              newChat={pageChatNew}
              projects={projects}
              onKind={() => undefined}
            />
          </div>
      </PageAgent>
      )}

      <div
        className={`panes ${split ? 'split' : ''}`}
        hidden={settingsOpen || marketOpen || kitsOpen || companyOpen || pixelOpen || assetsOpen || refsOpen || !!openProject}
        onDragOver={onPanesDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null)
        }}
        onDrop={onPanesDrop}
      >
        <TopBar
          side={side}
          chat={workedChat}
          project={workedProject}
          chats={chats}
          open={{ workflow: workflow && !pageOpen ? workflow.id : null, board: feature?.kind === 'board' ? feature.key : null, build: feature?.kind === 'build' ? feature.key : null }}
          onOpenProject={setProjectOpen}
          onPick={pickFeature}
          onNew={(k) => void newFeature(k)}
          onClose={(k) => (k === 'workflow' ? setWorkflow(null) : setFeature(null))}
          browserOpen={browserOpen}
          onToggleBrowser={() => setBrowserOpen((o) => !o)}
          terminalOpen={terminalOpen}
          onToggleTerminal={() => (terminalOpen ? setTerminalOpen(false) : askPane(side, 'terminal'))}
          appOpen={appOpen}
          onToggleApp={() => setAppOpen((o) => !o)}
          theme={theme}
          setTheme={setTheme}
        />
        <div className="pane-body">
          <div className="pane-col">
            <ChatPane {...paneProps} chatId={leftId} onChatId={onLeftId} side="left" split={split} focused={!split || focus === 'left'} onFocus={() => setFocus('left')} newChat={leftNew} beside={split ? sideInfo('right') : undefined} incoming={leftIn} projects={projects} feature={feature} onFeature={onFeature} onKind={onLeftKind} sendBeside={split ? (from) => setRightIn((prev) => ({ from, attach: true, n: (prev?.n ?? 0) + 1 })) : undefined} />
            {split && rightPane}
          </div>
          {/* the features column: the open feature (a diagram, a plugin's screen, or a chat's board or Build, which that
              chat draws in the slot), then the browser and the terminal, one above the other (their box stays while
              either is, so opening the other never reloads the one showing) */}
          <div className="pane-side" style={featureShares}>
            <SideEdge />
            {screenOn && (
              <div className="pane-slot">
                <PluginScreen target={pluginScreen!} />
              </div>
            )}
            {workflow && !pageOpen && (
              <div className="pane-slot">
                <Suspense fallback={<aside className="canvas-panel wf-panel" />}>
                  <WorkflowPanel target={workflow} full={sideFull} onFull={setSideFull} onCopy={setWorkflowCopy} onClose={() => setWorkflow(null)} />
                </Suspense>
              </div>
            )}
            <div className="feature-slot" ref={setFeatureSlot} />
            {((BROWSER && browserOpen) || (TERMINAL && terminalOpen) || appOpen) && (
              <div className={`side-stack ${BROWSER && browserOpen ? '' : 'no-browser'}`}>
                {BROWSER && browserOpen && (
                  <Suspense fallback={<aside className="browser-pane" />}>
                    <BrowserPane chatId={side === 'left' ? leftId : rightId} onClose={() => setBrowserOpen(false)} />
                  </Suspense>
                )}
                {TERMINAL && terminalOpen && (
                  <Suspense fallback={<aside className="terminal-pane" />}>
                    <TerminalPane onClose={() => setTerminalOpen(false)} />
                  </Suspense>
                )}
                {appOpen && (
                  <Suspense fallback={<aside className="app-pane" />}>
                    <AppPane key={workedIn ?? workedProject?.id ?? ''} {...(workedIn ? { chatId: workedIn } : {})} {...(workedProject ? { projectId: workedProject.id } : {})} toast={showToast} />
                  </Suspense>
                )}
              </div>
            )}
          </div>
        </div>
        {dropSide && !dropZones && dropSide !== 'side' && (
          <div className="drop-zones">
            <div className={`drop-zone ${dropSide === 'left' ? 'on' : ''}`}>{split ? 'Open on the left' : 'Open here'}</div>
            <div className={`drop-zone ${dropSide === 'right' ? 'on' : ''}`}>{split ? 'Open on the right' : 'Open side by side'}</div>
          </div>
        )}
      </div>

      {canvas && !workflow && !pageOpen && (
        <Suspense fallback={<aside className="canvas-panel" />}>
          <CanvasPanel doc={canvas} onChange={setCanvas} onClose={() => setCanvas(null)} />
        </Suspense>
      )}
      {dropZones && (
        <div
          className="drop-layer"
          style={{ left: dropZones[0]!.x1 }}
          onDragOver={onLayerDragOver}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null)
          }}
          onDrop={onLayerDrop}
        >
          {dropZones.map((z) => (
            <div key={z.key} className={`drop-zone ${dropSide === z.key ? 'on' : ''}`} style={{ left: z.x1 - dropZones[0]!.x1, width: z.x2 - z.x1 }}>
              {z.label}
            </div>
          ))}
        </div>
      )}

      {toast && (
        <div className="toast floating" onClick={() => setToast(null)}>
          {toast}
        </div>
      )}

      {pdf && <PdfPreview bytes={pdf.bytes} name={pdf.name} error={pdf.error} onClose={closePdf} />}

      {deleting && (
        <ConfirmDelete
          title={deleting.title}
          onCancel={() => setDeleting(null)}
          onDelete={() => {
            setDeleting(null)
            void removeChat(deleting.id)
          }}
        />
      )}

      {deletingAll && (
        <ConfirmDelete
          heading="Delete all chats?"
          title={`All ${chats.length} chat${chats.length === 1 ? '' : 's'}`}
          what={(() => {
            const also = [chats.some((c) => c.pinned) ? 'pinned' : '', chats.some((c) => c.archived) ? 'archived' : '', chats.some((c) => c.projectId) ? 'in projects' : ''].filter(Boolean)
            return also.length ? ` (including ${also.join(', ')})` : ''
          })()}
          button={`Delete ${chats.length} chat${chats.length === 1 ? '' : 's'}`}
          onCancel={() => setDeletingAll(false)}
          onDelete={() => {
            setDeletingAll(false)
            void removeAllChats()
          }}
        />
      )}

      {showWelcome && (
        <div className="modal-back">
          <div className="modal">
            <img src={icon} alt="" />
            <h3>You’re using your ChatGPT plan</h3>
            <p>Replies in Plotter count toward your ChatGPT plan’s usage. You can set a weekly limit for Plotter in ChatGPT’s usage settings.</p>
            <button
              className="btn primary"
              onClick={() => {
                setShowWelcome(false)
                void api.auth.markWelcomeSeen()
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </div>
    </WorkflowContext.Provider>
    </CanvasContext.Provider>
    </RolesContext.Provider>
  )
}


// ---------------------------------------------------------------- theme switch and account menu

/** Opens from the account button; Sign out lives here so it can't be clicked by accident. */
function AccountMenu(p: { name?: string; email?: string; onClose: () => void; onUsage: () => void; onSettings: () => void; onSignOut: () => void }): React.JSX.Element {
  const again = useSignInAgain()
  useEffect(() => {
    const close = (): void => p.onClose()
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') p.onClose()
    }
    window.addEventListener('click', close)
    window.addEventListener('keydown', esc)
    return () => {
      window.removeEventListener('click', close)
      window.removeEventListener('keydown', esc)
    }
  }, [p])
  return (
    <div className="account-menu" onClick={(e) => e.stopPropagation()}>
      <div className="account-menu-who">
        {p.name && <div className="account-menu-name">{p.name}</div>}
        {p.email && <div className="account-menu-email">{p.email}</div>}
      </div>
      <button
        className="pop-item"
        onClick={() => {
          p.onClose()
          p.onUsage()
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M4 20V10M10 20V4M16 20v-7M22 20H2" />
        </svg>
        Manage ChatGPT usage
      </button>
      <button
        className="pop-item"
        onClick={() => {
          p.onClose()
          p.onSettings()
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
        Settings
      </button>
      <div className="account-menu-sep" />
      {again.ended && (
        <button
          className="pop-item accent"
          disabled={again.busy}
          onClick={() => {
            p.onClose()
            again.signIn()
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 4H6a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h3M14 17l5-5-5-5M19 12H8" />
          </svg>
          Sign in again
        </button>
      )}
      <button
        className="pop-item danger"
        onClick={() => {
          p.onClose()
          p.onSignOut()
        }}
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
          <path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 17l-5-5 5-5M5 12h11" />
        </svg>
        Sign out
      </button>
    </div>
  )
}

/** Line icons for the rail. */
/** Asks before a chat is deleted. Esc or a click outside cancels. */
function ConfirmDelete({ title, heading = 'Delete chat?', what = '', button = 'Delete', onCancel, onDelete }: { title: string; heading?: string; what?: string; button?: string; onCancel: () => void; onDelete: () => void }): React.JSX.Element {
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') onCancel()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onCancel])
  return (
    <div className="modal-back" onClick={onCancel}>
      <div className="modal confirm-delete" role="alertdialog" aria-label={heading} onClick={(e) => e.stopPropagation()}>
        <h3>{heading}</h3>
        <p>
          <b>{title}</b>
          {what} will be deleted from this PC. This can’t be undone.
        </p>
        {/* only the chat goes: say what stays, so nobody fears losing their work */}
        <p className="confirm-keeps">Workflow diagrams, projects, to-dos, what was decided, roles and code stay.</p>
        <div className="confirm-actions">
          <button className="btn ghost" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn danger" onClick={onDelete} autoFocus>
            {button}
          </button>
        </div>
      </div>
    </div>
  )
}
