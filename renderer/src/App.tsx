import { createPortal } from 'react-dom'
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { PageAgent } from './PageAgent'
import type { PageKind, AuthState, CanvasDoc, ChatKind, ChatMetaPatch, ChatSummary, HandOff, Model, Project, BesideChat, RoleEntity, TeamSetup } from '../../shared/api'
import { useThemeSetting } from './theme'
import { CanvasContext, CanvasPanel } from './Canvas'
import { WorkflowContext, WorkflowPanel, type WorkflowTarget } from './Workflow'
import { usePaneSlot } from './paneSlot'
import { keptSideWidth } from './SplitHandle'
import { CustomizePanel, Settings, type Tab as SettingsTab } from './Settings'
import { PDF_EXPORT, PdfPreview } from '@private/renderer/PdfPreview'
import { ChatList, CompanySwitcher } from './ChatList'
import { ProjectPage } from './Projects'
import { openBuild } from './buildOpen'
import { ClaudeBuddy } from './ClaudeBuddy'
import { CLAUDE_CODE } from '@private/renderer/ClaudeCode'
import { ChatPane, announceRename, cleanError } from './ChatPane'
import { RailIcon } from './RailIcon'
// the Market, Company and Lab pages load the first time they open (not with the app)
import { COMPANY, LAB, MARKET, PIXEL, Company, Lab, Market, Pixel } from '@private/renderer/pages'
import { ApprovalPrompt } from '@private/renderer/Approvals'
import { BROWSER, BrowserPane, queueBrowserOpen } from '@private/renderer/Browser'
import { KITS, Kits } from '@private/renderer/Kits'
import { ROLES, Roles } from '@private/renderer/Roles'
import { RolesContext } from './roles'
import { PAGE_TITLE, RAIL_PANELS, RailPanel, type PagePanel, type PanelGo } from '@private/renderer/RailPanels'
import icon from '../../assets/sprout.svg'
import type { AssetKind } from '../../shared/assets'
import { warmMarkdown } from './LazyMarkdown'
// the asset library's page loads the first time it opens
const AssetsPage = lazy(() => import('./AssetsPage').then((m) => ({ default: m.AssetsPage })))

const api = window.plotter
const EFFORT_KEY = 'plotter.effort'

export function App(): React.JSX.Element {
  const [auth, setAuth] = useState<AuthState | null>(null)
  useEffect(() => {
    void api.auth.state().then(setAuth)
    // the reply renderer loads once the first screen is up, while nothing else is happening
    warmMarkdown()
  }, [])
  if (!auth) return <div className="boot" />
  if (!auth.signedIn) return <SignIn onSignedIn={setAuth} />
  return <ChatApp auth={auth} setAuth={setAuth} />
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

function ChatApp({ auth, setAuth }: { auth: Extract<AuthState, { signedIn: true }>; setAuth: (s: AuthState) => void }): React.JSX.Element {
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
  const [leftId, setLeftId] = useState<string | null>(null)
  const [rightId, setRightId] = useState<string | null>(null)
  const [split, setSplit] = useState(false)
  const [focus, setFocus] = useState<'left' | 'right'>('left')
  const [dropSide, setDropSide] = useState<'left' | 'right' | 'side' | null>(null)
  const side = split ? focus : 'left'
  const setSideId = (s: 'left' | 'right', id: string | null): void => (s === 'left' ? setLeftId(id) : setRightId(id))
  // What a side's *new* chat is (a ChatGPT chat, or a Claude Code chat), and text to start its message box with.
  type NewChat = { kind: ChatKind; seed?: string; projectId?: string; roleId?: string; team?: TeamSetup; n: number }
  const [leftNew, setLeftNew] = useState<NewChat>({ kind: 'chatgpt', n: 0 })
  const [rightNew, setRightNew] = useState<NewChat>({ kind: 'chatgpt', n: 0 })
  const setSideNew = (s: 'left' | 'right', kind: ChatKind, seed?: string, projectId?: string, roleId?: string, team?: TeamSetup): void =>
    (s === 'left' ? setLeftNew : setRightNew)((prev) => ({ kind, seed, projectId, roleId, team, n: prev.n + 1 }))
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
    hoverTimer.current = setTimeout(() => setPanel(kind), panel ? 0 : 120)
  }
  const hoverKeep = (): void => clearTimeout(hoverTimer.current)
  // While a chat is dragged out of the panel, the panel must stay (hiding the dragged row cancels the drag).
  const [dragging, setDragging] = useState(false)
  const draggingRef = useRef(false)
  /** The chat being dragged from the list (kept here, so the drop never depends on what the browser passes along). */
  const dragChat = useRef<string | null>(null)
  const hoverOut = (): void => {
    if (draggingRef.current) return
    clearTimeout(hoverTimer.current)
    hoverTimer.current = setTimeout(() => setPanel(null), 300)
  }
  const clickPanel = (kind: 'chats' | 'customize'): void => {
    clearTimeout(hoverTimer.current)
    if (pinned) {
      setDockedPanel(kind)
      localStorage.setItem('plotter.dockedPanel', kind)
      setPanel(null)
    } else setPanel((p) => (p === kind ? null : kind))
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
  const [marketStart, setMarketStart] = useState<{ popularId?: string; query?: string; page?: 'plugins' | 'skills' | 'abilities'; pluginId?: string; toolId?: string; gameTool?: string } | null>(null)
  // a role or kit to open at, when a rail panel's item was clicked
  const [roleStart, setRoleStart] = useState<string | null>(null)
  const [kitsStart, setKitsStart] = useState<{ kitId?: string; brandId?: string; perf?: boolean } | null>(null)
  // Roles: ChatGPT chats with a job and their own look
  const [rolesOpen, setRolesOpen] = useState(false)
  const [companyOpen, setCompanyOpen] = useState(false)
  // which tab the Company page opens at: the open company, or all companies
  // the Company icon opens the list of companies; a company opens from there (or from the rail's panel)
  const [companyTab, setCompanyTab] = useState<'company' | 'companies'>('companies')
  // the Lab: untested ideas, and the tests you chose to run
  const [labOpen, setLabOpen] = useState(false)
  // the pixel editor: sprites drawn by hand and by Claude Code
  const [pixelOpen, setPixelOpen] = useState(false)
  // a sprite to open at, when one was picked in the rail's panel (null: the list of sprites)
  const [pixelStart, setPixelStart] = useState<{ path: string | null; n: number }>({ path: null, n: 0 })
  // the asset library: everything to build with, opened at a kind when one was picked in the rail's panel
  const [assetsOpen, setAssetsOpen] = useState(false)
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
  useEffect(
    () =>
      BROWSER
        ? api.browser.onOpen((url) => {
            if (browserOpenRef.current) return
            queueBrowserOpen(url)
            setBrowserOpen(true)
          })
        : undefined,
    []
  )
  const [roles, setRoles] = useState<RoleEntity[]>([])
  useEffect(() => {
    const load = (): void => void api.roles.list().then(setRoles, () => setRoles([]))
    load()
    return api.roles.onChanged(load)
  }, [])
  // Projects: groups of chats with a shared memory; one project's page can be open instead of the chats.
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
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setProjectOpen(null)
    setSettingsTab(tab)
    setSettingsOpen(true)
    setPanel(null)
  }
  const [canvas, setCanvas] = useState<CanvasDoc | null>(null)
  // A panel beside the chats (a document, a diagram) and two chats never share the screen: opening one keeps only the
  // chat it came from (the focused one when it says nothing), and opening a second chat puts the panel away.
  const keepOneRef = useRef<(side?: 'left' | 'right') => void>(() => undefined)
  const canvasApi = useMemo(() => ({ open: (doc: CanvasDoc, side?: 'left' | 'right') => (setWorkflow(null), setCanvas(doc), keepOneRef.current(side)), current: canvas }), [canvas])
  // a workflow diagram beside the chat (the Workflow mapper's, or one opened from a project)
  const [workflow, setWorkflow] = useState<WorkflowTarget | null>(null)
  // the workflow diagram in full screen (the chat steps aside until it is closed or shrunk again)
  const [sideFull, setSideFull] = useState(false)
  useEffect(() => {
    if (!workflow) setSideFull(false)
  }, [workflow])
  // the kept width of the panel that is open (a diagram and a document each keep their own)
  const sideWidth = useMemo(() => keptSideWidth(workflow ? 'workflow' : 'canvas'), [!!workflow])
  const workflowApi = useMemo(
    () => ({ open: (id: string, copyId?: string, side?: 'left' | 'right') => (setCanvas(null), setWorkflow((w) => (w?.id === id && !copyId ? w : { id, ...(copyId ? { copyId } : {}) })), keepOneRef.current(side)), close: () => setWorkflow(null), current: workflow }),
    [workflow]
  )
  /** A workflow from a project or company page: its chat, with the diagram beside it. */
  const openWorkflow = (w: { id: string; chatId?: string }): void => {
    if (w.chatId && chats.some((c) => c.id === w.chatId)) openChat(w.chatId)
    else closePages()
    setCanvas(null)
    setWorkflow({ id: w.id })
    keepOneRef.current()
  }
  const setWorkflowCopy = useCallback((copyId: string) => setWorkflow((w) => (w ? { ...w, copyId } : w)), [])

  const refreshList = useCallback(() => void api.chats.list().then(setChats), [])
  // a chat moved into a project by the main process (a Claude Code chat placed in one on its first run)
  useEffect(() => api.projects.onChanged(refreshList), [refreshList])
  // the pane the diagram is drawn in (a panel opening keeps one chat: the left pane)
  const diagramSlot = usePaneSlot(split ? (focus === 'right' ? 'right' : 'left') : 'left')
  const openProject = projectOpen ? projects.find((p) => p.id === projectOpen) : undefined
  // the page on screen (the one in front, as the pages are drawn), for the chat beside it
  const pageOn: PageKind | null = settingsOpen
    ? 'settings'
    : marketOpen
      ? 'market'
      : kitsOpen
        ? 'kits'
        : rolesOpen
          ? 'roles'
          : openProject
            ? 'project'
            : companyOpen
              ? 'company'
              : labOpen
                ? 'lab'
                : pixelOpen
                  ? 'pixel'
                  : assetsOpen
                    ? 'assets'
                    : null
  /** Closes every full page and the hover panel (before opening one). */
  const closePages = (): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setProjectOpen(null)
    setPanel(null)
  }
  // where an item in a rail panel leads: its page, opened at that item
  const panelGo: PanelGo = {
    market: (open) => (closePages(), setMarketStart(open), setMarketOpen(true)),
    company: (tab?: 'company' | 'companies') => (closePages(), setCompanyTab(tab === 'company' ? 'company' : 'companies'), setCompanyOpen(true)),
    project: (id) => (closePages(), setProjectOpen(id)),
    chat: (id) => (closePages(), openChat(id)),
    lab: () => (closePages(), setLabOpen(true)),
    pixel: (path) => (closePages(), setPixelStart((s) => ({ path: path ?? null, n: s.n + 1 })), setPixelOpen(true)),
    assets: (kind) => (closePages(), setAssetsStart((s) => ({ kind: kind ?? null, n: s.n + 1 })), setAssetsOpen(true)),
    role: (id) => (closePages(), setRoleStart(id ?? null), setRolesOpen(true)),
    kits: (open) => (closePages(), setKitsStart(open), setKitsOpen(true)),
    settings: (tab) => (setPanel(null), openSettings(tab))
  }
  const showToast = useCallback((m: string) => setToast(m), [])
  // a page asks for the Market open at one of its plugins (a game project's tool to set up)
  useEffect(() => {
    const on = (e: Event): void => panelGo.market((e as CustomEvent<{ gameTool?: string }>).detail ?? {})
    window.addEventListener('plotter-open-market', on)
    return () => window.removeEventListener('plotter-open-market', on)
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
  const openChat = (id: string, where: 'left' | 'right' = side): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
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

  const newChat = (): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setProjectOpen(null)
    setSideNew(side, 'chatgpt')
    setSideId(side, null)
  }

  /** Opens a new Claude Code chat right away (on this side, or beside it). */
  const newClaudeChat = (beside: boolean): void => {
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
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
  /** Two chats on screen and a panel opening: the chat it belongs to stays (moved to the left), the other closes. */
  keepOneRef.current = (from?: 'left' | 'right'): void => {
    if (!split) return
    if ((from ?? focus) === 'right' && rightId) setLeftId(rightId)
    closeRight()
  }
  // a second chat opening beside a panel puts the panel away (it is still in its chat, one click to open again)
  const wasSplit = useRef(split)
  useEffect(() => {
    if (split && !wasSplit.current) {
      setWorkflow(null)
      setCanvas(null)
    }
    wasSplit.current = split
  }, [split])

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
  const newProject = async (chatId?: string): Promise<void> => {
    const from = chatId ? chats.find((c) => c.id === chatId) : undefined
    const p = await api.projects.create(from ? from.title : 'New project')
    if (chatId) updateChat(chatId, { projectId: p.id })
    refreshProjects()
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setProjectOpen(p.id)
  }
  /** A new team chat (roles working on one purpose together), on the focused side, its purpose typed in. */
  const newTeamChat = (team: TeamSetup): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setSideNew(side, 'chatgpt', team.purpose, undefined, undefined, team)
    setSideId(side, null)
  }
  /** A new chat with a role, on the focused side. */
  const newRoleChat = (roleId: string, projectId?: string, seed?: string): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    // a Claude Code role works in a Claude Code chat (in a project folder); the others in a ChatGPT chat
    const engine = roles.find((r) => r.id === roleId)?.engine === 'claude' && CLAUDE_CODE ? 'claude' : 'chatgpt'
    setSideNew(side, engine, seed, projectId, roleId)
    setSideId(side, null)
  }
  /** A new chat of a kind inside a project, on the focused side. */
  const newChatInProject = (kind: ChatKind, projectId: string): void => {
    setProjectOpen(null)
    setSettingsOpen(false)
    setMarketOpen(false)
    setKitsOpen(false)
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
    setSideNew(side, kind, undefined, projectId)
    setSideId(side, null)
  }
  const sideInfo = (s: 'left' | 'right'): BesideChat => {
    const id = s === 'left' ? leftId : rightId
    const c = id ? chats.find((x) => x.id === id) : undefined
    return { pane: s, chatId: id, kind: c?.kind ?? paneKind[s], title: c?.title ?? '' }
  }

  /** Every chat goes (only the chats: diagrams, projects, to-dos, memories, roles and code stay); both panes start fresh. */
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
    setRolesOpen(false)
    setCompanyOpen(false)
    setLabOpen(false)
    setPixelOpen(false)
    setAssetsOpen(false)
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
  const pageOpen = settingsOpen || marketOpen || kitsOpen || rolesOpen || companyOpen || labOpen || pixelOpen || assetsOpen || !!openProject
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
    pdfBusy: !!pdf,
    theme,
    setTheme,
    browserOpen,
    onToggleBrowser: BROWSER ? () => setBrowserOpen((o) => !o) : undefined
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
            onOpenProject={setProjectOpen}
            onKind={onRightKind}
            sendBeside={(from) => setLeftIn((prev) => ({ from, attach: true, n: (prev?.n ?? 0) + 1 }))}
          />
  )

  return (
    <RolesContext.Provider value={roles}>
    <CanvasContext.Provider value={canvasApi}>
    <WorkflowContext.Provider value={workflowApi}>
    <div className={`shell ${canvas && !workflow && !pageOpen ? 'with-canvas' : ''} ${workflow && !pageOpen ? 'with-workflow' : ''} ${pinned ? 'pinned' : ''} ${workflow && sideFull && !pageOpen ? 'side-full' : ''}`} style={sideWidth}>
      {/* The rail: always there. Hovering an icon slides its panel out (Chats, Customize); a docked panel stays. */}
      <nav className="rail">
        <div className="rail-top">
          <button className="rail-logo" title="New chat" onClick={newChat}>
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
                setRolesOpen(false)
                setCompanyOpen(false)
                setLabOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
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
                setRolesOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setLabOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setCompanyTab('companies')
                setCompanyOpen(!companyOpen)
              }}
            >
              <RailIcon name="company" />
            </button>
          )}
          {LAB && (
            <button
              className={`rail-btn ${labOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('lab')}
              onMouseLeave={hoverOut}
              title="Lab: ideas not yet tested, and the tests you run"
              onClick={() => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setKitsOpen(false)
                setRolesOpen(false)
                setCompanyOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setPixelOpen(false)
                setAssetsOpen(false)
                setLabOpen(!labOpen)
              }}
            >
              <RailIcon name="lab" />
            </button>
          )}
          {PIXEL && (
            <button
              className={`rail-btn ${pixelOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('pixel')}
              onMouseLeave={hoverOut}
              title="Pixel editor: sprites and their animations"
              onClick={() => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setKitsOpen(false)
                setRolesOpen(false)
                setCompanyOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setLabOpen(false)
                setAssetsOpen(false)
                setPixelOpen(!pixelOpen)
              }}
            >
              <RailIcon name="pixel" />
            </button>
          )}
          <button
            className={`rail-btn ${assetsOpen ? 'on' : ''}`}
            onMouseEnter={() => hoverIn('assets')}
            onMouseLeave={hoverOut}
            title="Assets: art, sounds, music and voice to build with"
            onClick={() => {
              const open = !assetsOpen
              closePages()
              setAssetsStart((s) => ({ kind: null, n: s.n + 1 }))
              setAssetsOpen(open)
            }}
          >
            <RailIcon name="assets" />
          </button>
          {ROLES && (
            <button
              className={`rail-btn ${rolesOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('roles')}
              onMouseLeave={hoverOut}
              title="Roles: ChatGPT with a job, its own tools and look"
              onClick={() => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setKitsOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setCompanyOpen(false)
                setLabOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setRolesOpen(!rolesOpen)
              }}
            >
              <RailIcon name="roles" />
            </button>
          )}
          {KITS && (
            <button
              className={`rail-btn ${kitsOpen ? 'on' : ''}`}
              onMouseEnter={() => hoverIn('kits')}
              onMouseLeave={hoverOut}
              title="Design kits and brands: rules and components for every app, and each app’s look"
              onClick={() => {
                setSettingsOpen(false)
                setMarketOpen(false)
                setProjectOpen(null)
                setPanel(null)
                setRolesOpen(false)
                setCompanyOpen(false)
                setLabOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setKitsOpen(!kitsOpen)
              }}
            >
              <RailIcon name="kits" />
            </button>
          )}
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
              onUsage={() => void api.openUsage()}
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
              <ClaudeBuddy size={20} /> New chat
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
                setRolesOpen(false)
                setCompanyOpen(false)
                setLabOpen(false)
                setPixelOpen(false)
                setAssetsOpen(false)
                setProjectOpen(id)
                if (!pinned) setPanel(null)
              }}
              onNewProject={(id) => void newProject(id)}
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
          onClose={() => (setMarketOpen(false), setMarketStart(null))}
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
      {kitsOpen && !settingsOpen && !marketOpen && <Kits key={JSON.stringify(kitsStart ?? {})} {...(kitsStart ? { start: kitsStart } : {})} onClose={() => (setKitsOpen(false), setKitsStart(null))} />}
      {companyOpen && !settingsOpen && !marketOpen && !kitsOpen && !rolesOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
        <Company
          key={companyTab}
          startTab={companyTab}
          projects={projects}
          chats={chats}
          onClose={() => setCompanyOpen(false)}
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
          onOpenRoles={() => {
            setCompanyOpen(false)
            setRolesOpen(true)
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
      {labOpen && !settingsOpen && !marketOpen && !kitsOpen && !rolesOpen && !companyOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <Lab
            onClose={() => setLabOpen(false)}
            onOpenChat={(id) => {
              setLabOpen(false)
              setPixelOpen(false)
              setAssetsOpen(false)
              openChat(id)
            }}
          />
        </Suspense>
      )}
      {pixelOpen && !settingsOpen && !marketOpen && !kitsOpen && !rolesOpen && !companyOpen && !labOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <Pixel key={pixelStart.n} {...(pixelStart.n ? { start: pixelStart.path } : {})} onClose={() => setPixelOpen(false)} />
        </Suspense>
      )}
      {assetsOpen && !settingsOpen && !marketOpen && !kitsOpen && !rolesOpen && !companyOpen && !labOpen && !pixelOpen && !openProject && (
        <Suspense fallback={<div className="page-loading" />}>
          <AssetsPage key={assetsStart.n} start={assetsStart.kind} toast={showToast} />
        </Suspense>
      )}
      {rolesOpen && !settingsOpen && !marketOpen && !kitsOpen && (
        <Roles
          key={roleStart ?? ''}
          {...(roleStart ? { startEdit: roleStart } : {})}
          onClose={() => (setRolesOpen(false), setRoleStart(null))}
          onStartChat={(id) => newRoleChat(id)}
          onTryInChat={(text) => {
            // making a skill for a role: a new chat with the request typed in (not sent)
            setRolesOpen(false)
            setSideNew(side, 'chatgpt', text)
            setSideId(side, null)
          }}
          onOpenMarket={(open) => {
            // a tool for a role: its page in the Market, or a search there
            setRolesOpen(false)
            setMarketStart(open)
            setMarketOpen(true)
          }}
        />
      )}

      {openProject && !settingsOpen && !marketOpen && !kitsOpen && !rolesOpen && (
        <ProjectPage
          project={openProject}
          chats={chats}
          onClose={() => setProjectOpen(null)}
          onOpenChat={(id) => openChat(id)}
          onNewChat={(kind) => newChatInProject(kind, openProject.id)}
          onRemoveChat={(id) => updateChat(id, { projectId: null })}
          onRoleChat={(roleId) => newRoleChat(roleId, openProject.id)}
          onStartTodo={(roleId, text) => newRoleChat(roleId, openProject.id, text)}
          onOpenKit={(scopedId) => (setKitsStart({ kitId: scopedId }), setKitsOpen(true))}
          onOpenWorkflow={openWorkflow}
          onOpenBuild={(i) => {
            if (!i.chatId) return
            openBuild(i.chatId, i.kind)
            openChat(i.chatId)
          }}
          onDeleted={() => {
            setProjectOpen(null)
            refreshProjects()
            refreshList()
          }}
          toast={showToast}
        />
      )}

      {settingsOpen && (
        <Settings
          key={pageRev}
          initialTab={settingsTab}
          onClose={() => setSettingsOpen(false)}
          account={auth.account}
          planUsage={auth.planUsage}
          theme={theme}
          setTheme={setTheme}
          onUsage={() => void api.openUsage()}
          onSignOut={() => void signOut()}
          chats={chats}
          onOpenChat={(id) => openChat(id)}
          onUpdateChat={updateChat}
          onDeleteChat={(c) => setDeleting({ id: c.id, title: c.title })}
          onOpenMarket={
            MARKET
              ? () => {
                  setSettingsOpen(false)
                  setMarketOpen(true)
                }
              : undefined
          }
        />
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
              onOpenProject={setProjectOpen}
              onKind={() => undefined}
            />
          </div>
      </PageAgent>
      )}

      <div
        className={`panes ${split ? 'split' : ''}`}
        hidden={settingsOpen || marketOpen || kitsOpen || rolesOpen || companyOpen || labOpen || pixelOpen || assetsOpen || !!openProject}
        onDragOver={onPanesDragOver}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropSide(null)
        }}
        onDrop={onPanesDrop}
      >
        <ChatPane {...paneProps} chatId={leftId} onChatId={onLeftId} side="left" split={split} focused={!split || focus === 'left'} onFocus={() => setFocus('left')} newChat={leftNew} beside={split ? sideInfo('right') : undefined} incoming={leftIn} projects={projects} onOpenProject={setProjectOpen} onKind={onLeftKind} sendBeside={split ? (from) => setRightIn((prev) => ({ from, attach: true, n: (prev?.n ?? 0) + 1 })) : undefined} />
        {split && rightPane}
        {BROWSER && browserOpen && <BrowserPane onClose={() => setBrowserOpen(false)} />}
        {dropSide && !dropZones && dropSide !== 'side' && (
          <div className="drop-zones">
            <div className={`drop-zone ${dropSide === 'left' ? 'on' : ''}`}>{split ? 'Open on the left' : 'Open here'}</div>
            <div className={`drop-zone ${dropSide === 'right' ? 'on' : ''}`}>{split ? 'Open on the right' : 'Open side by side'}</div>
          </div>
        )}
      </div>

      {canvas && !workflow && !pageOpen && <CanvasPanel doc={canvas} onChange={setCanvas} onClose={() => setCanvas(null)} />}
      {/* the diagram belongs to its chat: drawn in that chat's pane, under its top bar (whose mapper button opens and closes it) */}
      {workflow && !pageOpen && diagramSlot && createPortal(<WorkflowPanel target={workflow} full={sideFull} onFull={setSideFull} onCopy={setWorkflowCopy} onClose={() => setWorkflow(null)} />, diagramSlot)}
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
        <p className="confirm-keeps">Workflow diagrams, projects, to-dos, memories, roles and code stay.</p>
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
