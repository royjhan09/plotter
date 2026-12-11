import { Suspense, lazy, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ROLE_TOOL_INFO, type Attachment, type Chat, type ChatKind, type ChatMessage, type BesideChat, type ClaudeChatConfig, type HandOff, type MessageModes, type Model, type Project, type ReplyEvent, type RoleEntity, type TeamAlso, type TeamSetup, type HistoryItem, type PageKind, type PlanWho, type PlayReadiness, type Sample } from '../../shared/api'
import type { Research } from '../../shared/research'
import { useFeatures } from './features'
import { memberKey, mentionsIn } from '../../shared/mentions'
import { Composer, EffortMenu } from './Composer'
import { PlanMeter, planOut, usePlanUsage } from './PlanMeter'
import { VoiceMode } from './VoiceMode'
import { toAttachment } from './attachments'
import { CanvasContext, useWorkflow } from './sidePanes'
import { PDF_EXPORT, PdfBadge } from '@private/renderer/PdfPreview'
import type { BrowserAttach } from '@private/renderer/browserLink'
import { askTerminal } from '@private/renderer/terminalLink'
import { Arrow, HandOffCard, Message, sideName, type HandTo, type PlanView, type SideAction } from './Message'
import { coderExtras, stepBrief } from '../../shared/buildPlan'
import { ClaudeBuddy, folderName } from './ClaudeBuddy'
import { SproutBot } from './SproutBot'
import { MascotScene } from './PageAgent'
import { RoleBot } from '@private/renderer/RoleBot'
import { RolesContext, useRole } from './roles'
import { CLAUDE_CODE, FolderPicker, sendClaudeTurn, startClaudeChat } from '@private/renderer/ClaudeCode'
import { KitScope } from './kitScope'
import { MapperAvatar, PointedChip, setPointed, useWorkflowAsker, usePointed } from './mapper'
import { guestOfferIn } from '../../shared/workflowRun'
import { TAKEAWAYS_ASK, TakeawaysIcon } from './Takeaways'
import { FOLLOW_EVENT, stepAiRoles, takePendingFollow, useFollowRun, useProofRules, type FollowAction, type FollowAsk } from './followRun'
import { asSeen } from './Figure'
import { aiWorked, checkSpan, CODER, copyOf as wfCopyOf, crossedOut, liveCopy, moveRun, noteRun, offerStateRun, placeChecked, proofOf, retryRun, ruleFor, runPlace, waysOut, wayLabel, yourWordRun, YOU } from '../../shared/workflowRun'
import type { FollowRun, WorkflowCopy } from '../../shared/workflow'
import { applyDecided, decidedIn, routeDecided, type DecidedScope, type Decision } from '../../shared/decisions'
import { DecidedStrip } from './Decided'
import { applyBoard, boardIn, type Board } from '../../shared/board'
import { BUILD_ASK, BuildPanel, type BuildStep } from './Build'
import { FEATURE_ASKED, PANE_ASKED, takeFeature, type BrainTab, type PaneAsk } from './featureOpen'
import { ResearchIcon } from './boardIcons'
import { useFeatureSlot } from './paneSlot'
import { makeDraftBox, onDraft, takeDraft, useDraftValue } from './draft'
import { onClaudeProgress, withLive } from './ccLive'

/** The Next step card and the offers under it: drawn only while a workflow is followed, so they load then. */
/** a chat opens with this many of its newest messages drawn, and draws this many more as the reader nears the top */
const SHOWN_AT_FIRST = 30
const SHOW_MORE = 30
const NextStep = lazy(() => import('./Follow').then((m) => ({ default: m.NextStep })))
const FollowOffers = lazy(() => import('./Follow').then((m) => ({ default: m.FollowOffers })))
/** What Claude Code asked for and still needs setting up: only in a Claude Code chat in a project. */
const BoardPanel = lazy(() => import('./Board').then((m) => ({ default: m.BoardPanel })))
const ResearchPanel = lazy(() => import('./Research').then((m) => ({ default: m.ResearchPanel })))
const AskedTools = lazy(() => import('@private/renderer/GameTools').then((m) => ({ default: m.AskedTools })))
const WayRow = lazy(() => import('@private/renderer/WayRow').then((m) => ({ default: m.WayRow })))
const Tracks = lazy(() => import('@private/renderer/Tracks').then((m) => ({ default: m.Tracks })))

const api = window.plotter
const newId = (): string => crypto.randomUUID().replace(/-/g, '')
/** How often a streaming reply's new words are shown (ms): smooth to read, a fifth of the redraws at 100 words a second. */
const STREAM_GAP = 50
/** No hand-off buttons: one list for every message without them, so their props stay the same. */
const NO_HANDS: HandTo[] = []

/** A message as ChatGPT reads it: what the user wrote, then anything another chat handed over with it. */
function withHandOff(m: ChatMessage): string {
  if (!m.from) return m.text
  const who = m.from.kind === 'side' ? `the ${m.from.sender === 'claude' ? 'Claude Code' : 'ChatGPT'} chat open beside this one (sent at the user's request)` : `the chat "${m.from.chat}"`
  const ask = m.text.trim() || (m.from.kind === 'side' ? 'Answer this message from the chat beside, for the user.' : 'Look at this.')
  return `${ask}\n\n<handed_over from="${who.replace(/"/g, "'")}">\n${m.from.text.trim()}\n</handed_over>`
}

/** A message as a ChatGPT reply reads it: a guest joining or leaving as a note, the mapper's replies marked as its
 * own (when ChatGPT answers), and, for the mapper, the diagram changes that went with each message. */
function messageText(m: ChatMessage, guestOn: boolean): string {
  if (m.event?.guest === 'claude') return m.event.kind === 'joined' ? '[Plotter] The user called Claude Code into this chat.' : '[Plotter] The user removed Claude Code from this chat.'
  if (m.role === 'assistant' && m.speaker === 'claude') return `[Claude Code] ${m.text}${coderExtras(m)}`
  if (m.step) return `[Plotter, to Claude Code] ${m.text}`
  const t = m.event
    ? m.event.kind === 'joined'
      ? '[Plotter] The user called Workflow mapper into this chat.'
      : m.event.kind === 'left'
        ? '[Plotter] The user dismissed Workflow mapper; ChatGPT answers from here.'
        : m.event.kind === 'started'
          ? m.event.title
            ? `[Plotter] The user started this Workflow mapper session from their chat "${m.event.title}"; its latest messages follow.`
            : '[Plotter] The user started this Workflow mapper session.'
          : `[Plotter] The user started a Workflow mapper session from this chat ("${m.event.title ?? 'Workflow'}"); it works there, not here.`
    : m.role === 'assistant' && m.speaker === 'workflow' && !guestOn
      ? `[Workflow mapper] ${m.text}`
      : m.role === 'assistant' && !m.speaker && guestOn
        ? `[Plotter] ${m.text}`
        : withHandOff(m)
  return guestOn && m.context ? `${t}\n\n${m.context}` : t
}

/** A group message as the members read it: a Claude Code member's turn with the files it changed. */
function memberView(m: ChatMessage): string {
  const text = m.speaker === 'claude' ? `${m.text}${coderExtras(m)}` : withHandOff(m)
  if (!m.cc) return text
  const changed = [...new Set(m.cc.steps.filter((s) => s.kind === 'tool' && /^(Edit|Write) /.test(s.text)).map((s) => s.text.replace(/^(Edit|Write) /, '')))]
  return `${text}${changed.length ? `\n(Files changed: ${changed.slice(0, 20).join(', ')})` : ''}`
}

/** A group chat's history for its members and the router. */
const groupHistory = (c: Chat): HistoryItem[] =>
  c.messages
    .filter((m) => m.role === 'user' || m.text)
    .map((m) => ({ role: m.role, text: memberView(m), ...(m.attachments ? { attachments: m.attachments } : {}), ...(m.speaker ? { speaker: m.speaker } : {}) }))

function titleFrom(text: string, attachments: Attachment[]): string {
  const line = text.trim().split('\n')[0] ?? ''
  if (!line) return attachments[0]?.name ?? 'New chat'
  return line.length > 48 ? `${line.slice(0, 47)}…` : line
}

export function cleanError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e)
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** Claude Code's own effort levels (claude --effort), shown in the same menu as ChatGPT's reasoning levels. */
const CLAUDE_EFFORTS = [
  { effort: 'auto', description: 'Recommended · picks one for each turn' },
  { effort: 'low', description: 'Quick, light changes · uses the least' },
  { effort: 'medium', description: 'Everyday tasks' },
  { effort: 'high', description: 'Harder problems' },
  { effort: 'xhigh', description: 'Thinks longest before it builds · slower, uses more' },
  { effort: 'max', description: 'The deepest work · slowest, uses the most' }
]
const CC_EFFORT_KEY = 'plotter.ccEffort'

type Waiter = { resolve: (text: string) => void; reject: (e: Error) => void }

/** Tells every pane that a chat was renamed (from the chat list's ⋯ menu). */
export const announceRename = (id: string, title: string): void => void window.dispatchEvent(new CustomEvent('plotter-chat-renamed', { detail: { id, title } }))

export interface ChatPaneProps {
  /** The chat this pane shows; null = a new chat. */
  chatId: string | null
  /** The pane now shows another chat (it started one, or "new chat" was clicked). */
  onChatId: (id: string | null) => void
  side: 'left' | 'right'
  split: boolean
  focused: boolean
  onFocus: () => void
  /** Closes the right-hand pane. */
  onClose?: () => void
  model: Model | null
  modelError: string | null
  loadModel: () => void
  effort: string
  setEffort: (e: string) => void
  planUsage: boolean
  refreshList: () => void
  toast: (message: string) => void
  savePdf: (messageId: string | undefined, target: { id: string; title: string }) => void
  pdfBusy: boolean
  /** "Send to Claude Code" from a reply or the + menu: starts a Claude Code chat (opened beside this one). */
  /** What this side's new chat is, text to start it with and a reply handed to it; a new n means "start a new chat now". */
  newChat: { kind: ChatKind; seed?: string; projectId?: string; roleId?: string; team?: TeamSetup; build?: string; send?: boolean; /** call the Workflow mapper in with the seed (a Lab suggestion that becomes a workflow) */ map?: boolean; /** a Claude Code chat: the folder it builds in (a capability's new folder) */ folder?: string; n: number }
  /** The chat open on the other side (side by side), so this chat can send something to it. */
  beside?: BesideChat
  /** Something the chat beside sent here; a new n means "it just arrived": this chat answers it right away. */
  /** attach: put it in the message box as a card (the user adds what to do and sends it) instead of answering at once. */
  incoming?: { from: HandOff; n: number; attach?: boolean }
  /** All projects (for what the chat's project decided). */
  projects: Project[]
  /** The board or Build the features column shows (the app keeps one, for the chat it names by `featureKey`). */
  feature?: ChatFeature | null
  onFeature?: (f: ChatFeature | null) => void
  /** Sends something straight to the chat beside (the "Send to …" button on a reply). */
  sendBeside?: (from: HandOff) => void
  /** Which kind of chat this side shows now (so the other side knows what is beside it). */
  onKind: (kind: ChatKind) => void
  /** Shown beside a page: which page the user is on (each message says so, and gets that page's tools). */
  page?: PageKind
  /** Plotter's agent: only its latest reply, as a speech bubble, and a plain message box (no top bar, no extras). */
  bubble?: boolean
}

/** A chat's board or Build open in the features column; key: the chat's id, or `new:<side>` for a side's new chat. */
export type ChatFeature = { kind: 'board' | 'build'; key: string }

/**
 * One open chat: its own messages, message box, sending and streaming. Two can sit side by side, each
 * showing any chat: a ChatGPT chat (Plotter's sprout) or a Claude Code chat (the buddy, dark neon).
 */
export function ChatPane(p: ChatPaneProps): React.JSX.Element {
  const [chat, setChat] = useState<Chat | null>(null)
  // the message box's text: the box redraws on each key, this screen reads it when it needs it (draftBox.get())
  const draftBox = useMemo(makeDraftBox, [])
  const setDraft = draftBox.set
  // a seed put in the box for a new chat (sent or mapped once the chat is set up)
  const [seedTick, setSeedTick] = useState(0)
  const feats = useFeatures()
  // a message put ready for this chat elsewhere (a plugin screen beside it, the Market's Combine with…) fills the
  // message box, now or when the chat opens (the user reads it and sends it)
  const chatIdRef = useRef(p.chatId)
  chatIdRef.current = p.chatId
  useEffect(() => onDraft(() => chatIdRef.current, setDraft), [])
  useEffect(() => {
    const t = takeDraft(p.chatId)
    if (t !== null) setDraft(t)
  }, [p.chatId])
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [pending, setPending] = useState<{ requestId: string; chatId: string } | null>(null)
  const [activity, setActivity] = useState<string | null>(null)
  // what the model is thinking about now (the heading of its latest thinking summary), while a reply works
  const [thought, setThought] = useState<string | null>(null)
  const [research, setResearch] = useState(false)
  // the + menu's choices for the next message: image generation, web search, $tools
  const [modes, setModes] = useState<MessageModes>({})
  const [voice, setVoice] = useState(false)
  const canvas = useContext(CanvasContext)
  const workflow = useWorkflow()
  const workflowRef = useRef(workflow.current)
  workflowRef.current = workflow.current
  const openWorkflowRef = useRef(workflow.open)
  openWorkflowRef.current = workflow.open
  const chatRef = useRef<Chat | null>(null)
  // a followed step's roles answering in turn: the chat is named once, after the round
  const stepRound = useRef(false)
  // the workflow this chat follows, and where it is in it
  const fl = useFollowRun(chat?.follow?.workflowId, { runId: chat?.follow?.runId })
  chatRef.current = chat
  const pendingRef = useRef(pending)
  pendingRef.current = pending
  const waiters = useRef(new Map<string, Waiter>())
  const scroller = useRef<HTMLDivElement>(null)
  const [freshDecided, setFreshDecided] = useState<string[]>([])
  // About you: lasting facts about the user every chat reads (shown in the Decided strip; kept by main)
  const [aboutYou, setAboutYou] = useState<Decision[]>([])
  useEffect(() => void api.decided.you().then(setAboutYou).catch(() => undefined), [p.chatId])
  // notes that just arrived on the brainstorm board glow a moment
  const [freshNotes, setFreshNotes] = useState<string[]>([])
  useEffect(() => {
    if (!freshNotes.length) return
    const t = setTimeout(() => setFreshNotes([]), 4000)
    return () => clearTimeout(t)
  }, [freshNotes])
  useEffect(() => {
    if (!freshDecided.length) return
    const t = setTimeout(() => setFreshDecided([]), 4000)
    return () => clearTimeout(t)
  }, [freshDecided])
  const { refreshList, onChatId, toast } = p

  // A new chat (nothing sent yet) is a ChatGPT chat or a Claude Code chat; a Claude one already has its folder and mode.
  const [newKind, setNewKind] = useState<ChatKind>(p.newChat.kind)
  const [ccNew, setCcNew] = useState<ClaudeChatConfig | null>(null)
  const [ccMissing, setCcMissing] = useState<string | null>(null)
  // a ChatGPT reply handed to this (new) Claude Code chat, shown as a card in the message box
  const [handOff, setHandOff] = useState<HandOff | null>(null)
  const handOffRef = useRef<HandOff | null>(null)
  // the "→ Claude Code" toggle: the next message is meant for the chat beside (this chat writes it up and sends it)
  const [toSide, setToSide] = useState(false)
  useEffect(() => {
    if (!p.beside) setToSide(false)
  }, [p.beside])
  // the project a new chat starts in (its first message saves it there)
  const [newProject, setNewProject] = useState<string | undefined>(p.newChat.projectId)
  // the role a new ChatGPT chat will talk as (picked on the Roles page)
  const [newRole, setNewRole] = useState<string | undefined>(p.newChat.roleId)
  // a new team chat: its purpose and members (picked on the Company page)
  const [newTeam, setNewTeam] = useState<TeamSetup | undefined>(p.newChat.team)
  // a new chat that builds a Lab suggestion (its plan and tools come with each reply), and whether its seed goes at once
  const [newBuild, setNewBuild] = useState<string | undefined>(p.newChat.build)
  const sendSeed = useRef(false)
  // a Lab suggestion mapped as a workflow: the mapper is called in with the seed, and the suggestion is then built
  const mapSeed = useRef<string | undefined>(undefined)
  // the render a seed may go on: the one that brings the new chat's suggestion, project and role (the box is set at
  // once, so on a pane that had a chat open the seed was sent a render early, with none of them)
  const seedAt = useRef(0)
  // a team at work: the roles take turns until the work is done; Stop ends the round
  const [teamBusy, setTeamBusy] = useState(false)
  const proofRules = useProofRules()
  const [teamDone, setTeamDone] = useState<string | null>(null)
  const teamStop = useRef(false)
  // tag mode: members who did not take part in the last round but may be needed (the user decides whether to ask them)
  const [also, setAlso] = useState<TeamAlso[]>([])
  const [showMaybe, setShowMaybe] = useState(false)
  // a Claude Code member at work in a group: its run's key (to stop it), and who waits for its turn to end
  const ccMember = useRef<string | null>(null)
  const ccWaiters = useRef(new Map<string, () => void>())
  const lastSave = useRef<Promise<unknown>>(Promise.resolve())
  const roles = useContext(RolesContext)
  handOffRef.current = handOff
  const isClaude = chat ? chat.kind === 'claude' : newKind === 'claude'
  // the plan the next message is answered on: Claude's when Claude Code answers it, else ChatGPT's
  const planWho: PlanWho = isClaude || chat?.coder?.on ? 'claude' : 'chatgpt'
  const plan = usePlanUsage()
  const { onKind } = p
  useEffect(() => onKind(isClaude ? 'claude' : 'chatgpt'), [isClaude, onKind])
  const cc = chat ? chat.cc : ccNew
  const ccBusy = !!chat && chat.kind === 'claude' && chat.messages.some((m) => m.cc?.state === 'running')

  // A greyed-out guess at the next message (Tab fills it in), asked for when a reply finishes here.
  const [suggestion, setSuggestion] = useState('')
  const wasBusy = useRef(false)
  // a team round counts as busy from start to end (no suggestion between members' turns)
  const busyNow = !!pending || ccBusy || teamBusy
  useEffect(() => {
    const msgs = chat?.messages ?? []
    const last = msgs[msgs.length - 1]
    if (busyNow) {
      wasBusy.current = true
      setSuggestion('')
      return
    }
    if (!chat || !last) {
      wasBusy.current = false
      setSuggestion(isClaude ? 'Explain how this project is organized' : '')
      return
    }
    if (!wasBusy.current) return
    wasBusy.current = false
    // a played study's record goes to the Library: there is no next message to suggest
    if (last.role !== 'assistant' || !last.text || last.error || chat.cc?.study) return
    const user = [...msgs].reverse().find((m) => m.role === 'user')
    void api.chats
      .suggest(isClaude ? 'claude' : 'chatgpt', user?.text ?? '', last.text, chat.id)
      .then((t) => {
        const now = chatRef.current?.messages
        if (t && now?.[now.length - 1]?.id === last.id) setSuggestion(t)
      })
      .catch(() => undefined)
  }, [chat, busyNow, isClaude])
  // the name row's ⋯ menu (PDF, Claude Code)
  const [moreMenu, setMoreMenu] = useState(false)
  useEffect(() => {
    if (!moreMenu) return
    const close = (): void => setMoreMenu(false)
    window.addEventListener('click', close)
    return () => window.removeEventListener('click', close)
  }, [moreMenu])

  // Show the chat the app asks for (a click in the list, a drop, a new chat).
  useEffect(() => {
    if (p.chatId === (chatRef.current?.id ?? null)) return
    if (pendingRef.current) {
      toast('Wait for the reply to finish (or stop it) before switching this side to another chat.')
      onChatId(chatRef.current?.id ?? null)
      return
    }
    if (!p.chatId) {
      chatRef.current = null
      setChat(null)
      setDraft('')
      setAttachments([])
      return
    }
    let live = true
    void api.chats.get(p.chatId).then((read) => {
      if (!live) return
      if (!read) return onChatId(null)
      const c = withLive(read)
      chatRef.current = c
      setChat(c)
      // what was guessed for the chat before is not for this one
      setSuggestion('')
      // the mapper is in this chat: its diagram opens with it (a diagram whose chat left the screen is put away by the app)
      if (!p.bubble && c.guest && workflowRef.current?.id !== c.guest.workflowId) openWorkflowRef.current(c.guest.workflowId)
    })
    return () => {
      live = false
    }
  }, [p.chatId, onChatId, toast])

  // "New chat" / "New Claude Code chat" from the app: this side starts a new chat of that kind.
  useEffect(() => {
    if (p.newChat.n === 0) return
    setNewKind(p.newChat.kind)
    if (p.newChat.kind === 'claude') setCcNew(p.newChat.folder ? { folder: p.newChat.folder, mode: 'edit', effort: localStorage.getItem(CC_EFFORT_KEY) ?? 'auto' } : null)
    setDraft(p.newChat.seed ?? '')
    seedAt.current = seedTick + 1
    setSeedTick((n) => n + 1)
    setHandOff(null)
    setNewProject(p.newChat.projectId)
    setNewRole(p.newChat.roleId)
    setNewTeam(p.newChat.kind === 'chatgpt' ? p.newChat.team : undefined)
    setNewBuild(p.newChat.kind === 'chatgpt' ? p.newChat.build : undefined)
    const map = !!p.newChat.map && !!p.newChat.seed && p.newChat.kind === 'chatgpt'
    sendSeed.current = !map && !!p.newChat.send && !!p.newChat.seed && p.newChat.kind === 'chatgpt'
    mapSeed.current = map ? (p.newChat.build ?? '') : undefined
    setTeamDone(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.newChat.n])

  // a seed that goes at once (Build on a Lab suggestion): sent on the render after the new chat is set up
  useEffect(() => {
    if (!sendSeed.current || seedTick !== seedAt.current || p.chatId || !draftBox.get() || !p.model) return
    sendSeed.current = false
    void sendMessage()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedTick, newBuild, p.chatId, p.model])

  // whether a new Claude Code chat's folder is new (made on the first run): its line says so
  const [ccFolderNew, setCcFolderNew] = useState(false)
  const newFolder = !chat && newKind === 'claude' ? (ccNew?.folder ?? '') : ''
  useEffect(() => {
    if (!newFolder) return setCcFolderNew(false)
    let live = true
    void api.claudeCode.folderExists(newFolder).then((there) => live && setCcFolderNew(!there))
    return () => {
      live = false
    }
  }, [newFolder])

  // A new Claude Code chat starts in its project's folder (a new one named after the project when it has none yet,
  // made on the first run), never in another project's; outside a project, in the folder used last. It also checks
  // Claude Code is installed.
  useEffect(() => {
    if (chat || newKind !== 'claude' || ccNew) return
    const start = async (): Promise<string> => {
      if (!newProject) return (await api.claudeCode.folders())[0] ?? ''
      const own = (await api.stack.state(newProject).catch(() => null))?.folder
      if (own) return own
      const name = (await api.projects.list()).find((x) => x.id === newProject)?.name ?? 'new project'
      return api.claudeCode.suggestFolder(name).catch(() => '')
    }
    void start().then((folder) => setCcNew((c) => c ?? { folder, mode: 'edit', effort: localStorage.getItem(CC_EFFORT_KEY) ?? 'auto' }))
    void api.claudeCode.available().then((a) => setCcMissing(a.ok ? null : (a.error ?? 'Claude Code is not available.')))
  }, [chat, newKind, ccNew, newProject])

  // A move into or out of a project, from the chat list.
  useEffect(() => {
    const on = (e: Event): void => {
      const { id, projectId } = (e as CustomEvent<{ id: string; projectId: string | null }>).detail
      if (chatRef.current?.id !== id) return
      const { projectId: _old, ...rest } = chatRef.current
      chatRef.current = projectId ? { ...rest, projectId } : rest
      setChat(chatRef.current)
    }
    window.addEventListener('plotter-chat-project', on)
    return () => window.removeEventListener('plotter-chat-project', on)
  }, [])

  // A rename from the chat list.
  useEffect(() => {
    const on = (e: Event): void => {
      const { id, title } = (e as CustomEvent<{ id: string; title: string }>).detail
      if (chatRef.current?.id !== id) return
      chatRef.current = { ...chatRef.current, title, titled: true }
      setChat(chatRef.current)
    }
    window.addEventListener('plotter-chat-renamed', on)
    return () => window.removeEventListener('plotter-chat-renamed', on)
  }, [])

  // Claude Code's answer in this Plotter chat (its steps went to its log)
  useEffect(
    () =>
      api.claudeCode.onShared((e) => {
        const current = chatRef.current
        if (!current || e.chatId !== current.id) return
        const has = current.messages.some((m) => m.id === e.message.id)
        chatRef.current = { ...current, messages: has ? current.messages.map((m) => (m.id === e.message.id ? e.message : m)) : [...current.messages, e.message] }
        setChat(chatRef.current)
        refreshList()
      }),
    [refreshList]
  )

  // Claude Code's progress in this pane's chat.
  useEffect(
    () =>
      onClaudeProgress((u) => {
        const current = chatRef.current
        if (!current || u.chatId !== current.id) return
        const has = current.messages.some((m) => m.id === u.message.id)
        const messages = has ? current.messages.map((m) => (m.id === u.message.id ? u.message : m)) : [...current.messages, u.message]
        chatRef.current = { ...current, messages, cc: current.cc && u.sessionId ? { ...current.cc, sessionId: u.sessionId } : current.cc }
        setChat(chatRef.current)
        if (u.message.cc?.state !== 'running') {
          refreshList()
          // a group's Claude Code member finished its turn
          ccWaiters.current.get(u.message.id)?.()
          ccWaiters.current.delete(u.message.id)
        }
      }),
    [refreshList]
  )

  // A mapper session is named after its workflow: when the workflow gets a name (the mapper's set_goal, or the user in the
  // panel), the session takes it too, unless the user gave the session a name of their own
  const followName = useCallback(
    (title: string, old?: string): void => {
      const cur = chatRef.current
      if (!cur?.guest?.own || !title.trim() || cur.title === title) return
      const auto = cur.title === 'Workflow' || cur.title.startsWith('Workflow · ') || (old !== undefined && cur.title === old.slice(0, 60))
      if (!auto) return
      chatRef.current = { ...cur, title, titled: true }
      setChat(chatRef.current)
      void api.chats.update(cur.id, { title }).then(() => refreshList())
    },
    [refreshList]
  )
  useEffect(
    () =>
      api.workflow.onOps((e) => {
        if (chatRef.current?.guest?.workflowId !== e.workflowId) return
        for (const o of e.ops) if (o.op === 'goal' && o.title) followName(o.title, o.before?.label)
      }),
    [followName]
  )
  // a session opened that still has its first name, while its workflow has been named since
  const sessionWf = chat?.guest?.own ? chat.guest.workflowId : undefined
  useEffect(() => {
    if (!sessionWf) return
    void api.workflow.get(sessionWf).then((wf) => wf?.title && followName(wf.title))
  }, [sessionWf, followName])

  // The mapper drew in this chat's workflow: open the diagram beside it (if the user closed it, its next drawing reopens it)
  useEffect(
    () =>
      api.workflow.onOps((e) => {
        const g = chatRef.current?.guest
        if (!g || g.workflowId !== e.workflowId || !pendingRef.current || !e.ops.some((o) => o.by === 'role')) return
        if (workflowRef.current?.id !== e.workflowId) workflow.open(e.workflowId)
      }),
    [workflow]
  )

  // While Python starts or downloads a library, say so in the reply's activity line.
  useEffect(
    () =>
      api.python.onStatus((s) => {
        if (s.state === 'loading' && pendingRef.current) setActivity(s.detail)
      }),
    []
  )

  /** Ask the model for a short title and store it, whether or not the chat is still open. */
  const nameChat = useCallback(
    async (chatId: string, userText: string, replyText: string): Promise<void> => {
      try {
        const title = await api.chats.title(userText, replyText)
        if (!title) return
        const open = chatRef.current?.id === chatId ? chatRef.current : null
        const stored = open ?? (await api.chats.get(chatId))
        if (!stored) return
        const named = { ...stored, title, titled: true }
        if (open) {
          chatRef.current = named
          setChat(named)
        }
        await api.chats.save(named)
        refreshList()
      } catch {
        // keep the first-message title if naming fails (e.g. usage limit)
      }
    },
    [refreshList]
  )

  // A reply is saved as it is written (at most every 2 s), so one cut off (the app closed, a crash) keeps what it wrote
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const saveSoon = (): void => {
    if (saveTimer.current) return
    saveTimer.current = setTimeout(() => {
      saveTimer.current = null
      const pend = pendingRef.current
      const cur = chatRef.current
      // finished meanwhile: its own save has the whole reply
      if (pend && cur && cur.id === pend.chatId) void api.chats.save(cur).catch(() => undefined)
    }, 2000)
  }

  /**
   * A reply's words, gathered and shown every STREAM_GAP ms: a model sends a few characters at a time, up to a hundred
   * times a second, and each one used to redraw the chat and turn the reply's latest part into HTML again. Kept apart
   * from chatRef (which takes the chat's state on every render) until they are shown; every other reply event shows
   * them first, so nothing comes out of order.
   */
  const streamed = useRef<{ text: string; at: number; timer: ReturnType<typeof setTimeout> | null }>({ text: '', at: 0, timer: null })
  const flushStream = (): void => {
    const s = streamed.current
    if (s.timer) clearTimeout(s.timer)
    const { text, at } = s
    streamed.current = { text: '', at: 0, timer: null }
    const pend = pendingRef.current
    const current = chatRef.current
    if (!text || !pend || !current || current.id !== pend.chatId) return
    const msgs = [...current.messages]
    const last = msgs[msgs.length - 1]
    if (!last || last.role !== 'assistant') return
    const first = !last.text && last.thoughtMs === undefined
    msgs[msgs.length - 1] = { ...last, text: last.text + text, ...(first ? { thoughtMs: at - last.at } : {}) }
    chatRef.current = { ...current, messages: msgs }
    setChat(chatRef.current)
    saveSoon()
  }
  useEffect(
    () => () => {
      const t = streamed.current.timer
      if (t) clearTimeout(t)
    },
    []
  )

  // ChatGPT reply events. Refs, not state updaters, so each event is applied exactly once.
  useEffect(
    () =>
      api.reply.onEvent((ev: ReplyEvent) => {
        const pend = pendingRef.current
        if (ev.type === 'delta') {
          if (pend?.requestId !== ev.requestId) return
          const s = streamed.current
          s.text += ev.text
          s.at ||= Date.now()
          s.timer ??= setTimeout(flushStream, STREAM_GAP)
          return
        }
        flushStream()
        const current = chatRef.current
        if (!pend || pend.requestId !== ev.requestId || !current || current.id !== pend.chatId) return
        const msgs = [...current.messages]
        const last = msgs[msgs.length - 1]
        if (!last || last.role !== 'assistant') return
        if (ev.type === 'activity') {
          setActivity(ev.label)
          return
        }
        if (ev.type === 'thought') {
          setThought(ev.title)
          return
        }
        if (ev.type === 'tool') {
          msgs[msgs.length - 1] = { ...last, text: `${last.text}\n\n[[tool:${ev.run.id}]]\n\n`, toolRuns: [...(last.toolRuns ?? []), ev.run] }
          // the mapper moved to an existing tree (its new, empty workflow is gone): the chat and the diagram follow it
          const sw = ev.run.switch
          if (sw && current.guest?.workflowId === sw.from) {
            chatRef.current = { ...current, messages: msgs, guest: { ...current.guest, workflowId: sw.to, seen: -1 }, workflows: [...new Set([...(current.workflows ?? []).filter((id) => id !== sw.from), sw.to])] }
            setChat(chatRef.current)
            workflow.open(sw.to)
            // it read the tree with the tool: from here it is told only what changes
            void api.workflow.get(sw.to).then((w) => {
              const cur = chatRef.current
              if (w && cur?.guest?.workflowId === w.id) chatRef.current = { ...cur, guest: { ...cur.guest, seen: w.version } }
            })
            saveSoon()
            return
          }
          chatRef.current = { ...current, messages: msgs }
          setChat(chatRef.current)
          saveSoon()
          return
        }
        if (ev.type === 'source') {
          if (last.sources?.some((s) => s.url === ev.url)) return
          msgs[msgs.length - 1] = { ...last, sources: [...(last.sources ?? []), { url: ev.url, title: ev.title }] }
          chatRef.current = { ...current, messages: msgs }
          setChat(chatRef.current)
          return
        }
        setActivity(null)
        setThought(null)
        // Plotter's notes (kit-uses, role-wish, lab-idea) were read when the reply finished: not kept in it
        // ChatGPT's offer to call in the Workflow mapper: a button under the reply (not while the mapper is here)
        const offer = !current.guest && !last.speaker ? guestOfferIn(last.text) : null
        // talking a source through: a button under the reply asks for the takeaway cards
        const takeOffer = ev.type !== 'error' && /```[ 	]*takeaways-offer/i.test(last.text)
        // Brainstorm on: the ideas in the user's message go on the board (from Plotter's replies, not the mapper's)
        const noted = ev.type === 'error' || last.speaker || !current.board?.on ? [] : boardIn(last.text)
        let board = current.board
        if (noted.length && board) {
          const r = applyBoard(board.notes, noted, msgs.slice(0, -1).reverse().find((m) => m.role === 'user' && !m.event)?.id, Date.now())
          board = { ...board, notes: r.notes }
          if (r.fresh.length) setFreshNotes(r.fresh)
        }
        // what the reply settled goes to the Decided panel
        // (facts about the user go to About you, and in a project the project's list takes the rest: both kept by main)
        const decided = routeDecided(ev.type === 'error' ? [] : decidedIn(last.text), !!current.projectId)
        let decisions = current.decisions
        if (decided.chat.length) {
          const r = applyDecided(current.decisions ?? [], decided.chat, last.id, Date.now())
          decisions = r.list
          if (r.fresh.length) setFreshDecided(r.fresh)
        }
        if (decided.you.length || decided.project.length)
          void api.decided
            .apply(current.id, { you: decided.you, project: decided.project }, last.id)
            .then((r) => {
              setAboutYou(r.you)
              if (r.fresh.length) setFreshDecided((f) => [...f, ...r.fresh])
            })
            .catch(() => undefined)
        if (/```[ \t]*(kit-uses|role-wish|lab-idea|guest-offer|takeaways-offer|decided|board)/i.test(last.text)) msgs[msgs.length - 1] = { ...last, text: last.text.replace(/\n*```[ \t]*(kit-uses|role-wish|lab-idea|guest-offer|takeaways-offer|decided|board)[ \t]*\n[\s\S]*?```/gi, '').replace(/\n*```[ \t]*(kit-uses|role-wish|lab-idea|guest-offer|takeaways-offer|decided|board)[ \t]*\n[\s\S]*$/i, '') }
        if (offer) msgs[msgs.length - 1] = { ...msgs[msgs.length - 1]!, offer }
        if (takeOffer) msgs[msgs.length - 1] = { ...msgs[msgs.length - 1]!, offerTakeaways: true }
        // the speaker labels each reads the other's replies with are not part of a reply (a model sometimes copies one)
        if (/^\[(Workflow mapper|Plotter|Claude Code)\][ \t]*/m.test(msgs[msgs.length - 1]!.text)) msgs[msgs.length - 1] = { ...msgs[msgs.length - 1]!, text: msgs[msgs.length - 1]!.text.replace(/^\[(Workflow mapper|Plotter|Claude Code)\][ \t]*\n?/gm, '') }
        // finished (or stopped, or failed with a reason): no longer being written
        {
          const { partial: _p, ...whole } = msgs[msgs.length - 1]!
          msgs[msgs.length - 1] = whole
        }
        if (ev.type === 'done' && ev.usage) msgs[msgs.length - 1] = { ...msgs[msgs.length - 1]!, usage: ev.usage }
        if (ev.type === 'error') {
          msgs[msgs.length - 1] = { ...msgs[msgs.length - 1]!, error: ev.message }
        }
        const done = { ...current, messages: msgs, ...(decisions ? { decisions } : {}), ...(board ? { board } : {}), updatedAt: Date.now() }
        chatRef.current = done
        pendingRef.current = null
        setChat(done)
        setPending(null)
        // kept, so a group member's turn starts only once this save has landed (it would overwrite the new message)
        lastSave.current = api.chats.save(done).then(refreshList, () => undefined)
        const users = done.messages.filter((m) => m.role === 'user')
        // a team chat is named once, after its first round (not after every member's turn)
        if (users.length === 1 && last.text && !done.titled && !done.team && !stepRound.current) void nameChat(done.id, users[0]!.text, last.text)
        const w = waiters.current.get(ev.requestId)
        waiters.current.delete(ev.requestId)
        if (w) {
          if (ev.type === 'error' && !last.text) w.reject(new Error(ev.message))
          else w.resolve(last.text)
        }
      }),
    [refreshList, nameChat]
  )

  // The chat follows a reply to the bottom only while the user is there: scrolling up to read stops it (the reply keeps
  // coming below, with a ↓ button to go back down); back at the bottom, or on sending, it follows again
  // in the features column, one feature at a time (the app keeps which, for one chat): the brainstorm (its notes and its
  // research, a tab each), or Build (the map or the screens), which opens where Plotter just drew or changed something
  const featureKey = chat?.id ?? `new:${p.side}`
  const featureKeyRef = useRef(featureKey)
  featureKeyRef.current = featureKey
  const onFeatureRef = useRef(p.onFeature)
  onFeatureRef.current = p.onFeature
  const featureSlot = useFeatureSlot()
  const [buildStep, setBuildStep] = useState<BuildStep | null>(null)
  const [buildFull, setBuildFull] = useState(false)
  const [flowIds, setFlowIds] = useState<string[]>([])
  const [protoIds, setProtoIds] = useState<string[]>([])
  // the chat's playable sample (one page), shown in Screens, and its research (the brainstorm's second tab)
  const [sample, setSample] = useState<Sample | null>(null)
  const [researchBoard, setResearchBoard] = useState<Research | null>(null)
  const [brainTab, setBrainTab] = useState<BrainTab>('notes')
  const buildChat = chat?.id
  useEffect(() => {
    setBuildFull(false)
    if (!buildChat || isClaude) {
      setProtoIds([])
      setFlowIds([])
      setSample(null)
      setResearchBoard(null)
      return
    }
    setSample(null)
    setResearchBoard(null)
    void api.sample.get(buildChat).then((s) => setSample(s && s.chatId === buildChat ? s : null), () => undefined)
    void api.research.forChat(buildChat).then((r) => setResearchBoard(r && r.chatId === buildChat ? r : null), () => undefined)
    void api.prototype.list(buildChat).then((l) => setProtoIds(l.map((x) => x.id)), () => setProtoIds([]))
    void api.flow.list(buildChat).then((l) => setFlowIds(l.map((x) => x.id)), () => setFlowIds([]))
  }, [buildChat, isClaude])
  useEffect(() => {
    const offProto = api.prototype.onChanged((e) => {
      if (!buildChat) return
      void api.prototype.list(buildChat).then((l) => {
        if (!l.some((x) => x.id === e.id)) return
        setProtoIds(l.map((x) => x.id))
        // it followed an edit on the flow: stay on the flow
        if (e.fromFlow) return
        showBuild('prototype')
      })
    })
    const offFlow = api.flow.onChanged((e) => {
      if (!buildChat || e.chatId !== buildChat) return
      void api.flow.list(buildChat).then((l) => {
        setFlowIds(l.map((x) => x.id))
        // it only took in the prototype's screens: stay where the panel is
        if (e.followed) return
        showBuild('flow')
      })
    })
    const offResearch = api.research.onChanged((e) => {
      if (!buildChat || e.chatId !== buildChat) return
      void api.research.forChat(buildChat).then((r) => {
        setResearchBoard((was) => {
          // a reply kept or wrote something: the brainstorm opens on its research; a pick by hand only refreshes it
          if (r && (!was || r.refs.length !== was.refs.length || JSON.stringify(r.why) !== JSON.stringify(was.why) || r.assets.length + r.team.length !== was.assets.length + was.team.length || r.ideas.length !== was.ideas.length)) {
            showBoard('research')
          }
          return r
        })
      }, () => undefined)
    })
    const offSample = api.sample.onChanged((e) => {
      if (!buildChat || e.chatId !== buildChat) return
      void api.sample.get(buildChat).then((s) => {
        setSample(s)
        showBuild('prototype')
      }, () => undefined)
    })
    // a card in the chat (Prototype: …, Flow: …, Sample: …) opens its step
    const openProto = (): void => showBuild('prototype')
    const openFlow = (): void => showBuild('flow')
    const openResearch = (): void => showBoard('research')
    window.addEventListener('plotter-open-prototype', openProto)
    window.addEventListener('plotter-open-flow', openFlow)
    window.addEventListener('plotter-open-research', openResearch)
    return () => {
      offProto()
      offFlow()
      offSample()
      offResearch()
      window.removeEventListener('plotter-open-prototype', openProto)
      window.removeEventListener('plotter-open-flow', openFlow)
      window.removeEventListener('plotter-open-research', openResearch)
    }
  }, [buildChat])
  const researchRef = useRef(researchBoard)
  researchRef.current = researchBoard
  const mine = !p.bubble && !isClaude && p.feature?.key === featureKey
  const researchPicked = !!researchBoard?.ideas.some((i) => i.pick === 'take')
  const buildShown = mine && p.feature?.kind === 'build' && buildStep !== null
  const boardShown = mine && p.feature?.kind === 'board' && (!!chat?.board || !!researchBoard)
  /** The brainstorm opens on a tab in the features column (in place of what was there). */
  function showBoard(tab: BrainTab): void {
    setBrainTab(tab)
    onFeatureRef.current?.({ kind: 'board', key: featureKeyRef.current })
  }
  /** Build opens at a step in the features column (in place of what was there). */
  function showBuild(step: BuildStep): void {
    setBuildStep(step)
    onFeatureRef.current?.({ kind: 'build', key: featureKeyRef.current })
  }
  /** Where Build opens when asked without a mode: the screens once there are some (or a sample), else the map. */
  const bestStep = async (id: string | undefined): Promise<BuildStep> => {
    if (!id) return 'flow'
    const [protos, s] = await Promise.all([api.prototype.list(id).catch(() => []), api.sample.get(id).catch(() => null)])
    return protos.length || s ? 'prototype' : 'flow'
  }
  // a new chat that got its id (a brainstorm or a blank prototype started it) keeps its feature open
  useEffect(() => {
    if (chat?.id && p.feature?.key === `new:${p.side}`) p.onFeature?.({ ...p.feature, key: chat.id })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat?.id])
  // what the top bar or a project's page asked of this chat: open its feature, or start it when it has none
  const takeAsked = useRef<() => void>(() => undefined)
  takeAsked.current = () => {
    if (p.bubble || isClaude) return
    const ask = takeFeature(featureKey)
    if (!ask) return
    if (ask.kind === 'workflow') {
      const ids = chatRef.current?.workflows ?? []
      if (ids.length) workflow.open(ids[ids.length - 1]!)
      else void callIn(undefined, undefined, true) // opened from the top bar: the mapper waits for the user's first message
    } else if (ask.kind === 'board') {
      if (chatRef.current?.board || researchRef.current) showBoard(ask.tab ?? (chatRef.current?.board?.notes.length || !researchRef.current ? 'notes' : 'research'))
      else void startBrainstorm()
    } else if (ask.step) showBuild(ask.step)
    else void bestStep(chatRef.current?.id).then(showBuild)
  }
  useEffect(() => takeAsked.current(), [featureKey, isClaude])
  useEffect(() => {
    const on = (): void => takeAsked.current()
    window.addEventListener(FEATURE_ASKED, on)
    return () => window.removeEventListener(FEATURE_ASKED, on)
  }, [])
  // the top bar's pencil and terminal act in the chat being worked in (its project and folder)
  const paneAsked = useRef<(ask: PaneAsk) => void>(() => undefined)
  paneAsked.current = (ask) => {
    if (ask === 'terminal') askTerminal({ folder: terminalFolder() })
    else newChat(ask === 'new-claude' ? 'claude' : 'chatgpt')
  }
  useEffect(() => {
    if (p.bubble) return
    const on = (e: Event): void => {
      const d = (e as CustomEvent<{ side: 'left' | 'right'; ask: PaneAsk }>).detail
      if (d.side === p.side) paneAsked.current(d.ask)
    }
    window.addEventListener(PANE_ASKED, on)
    return () => window.removeEventListener(PANE_ASKED, on)
  }, [p.bubble, p.side])
  /** A step's button: asks Plotter (as the user's message), answered by Plotter whoever was answering. */
  const askBuild = (text: string): void => {
    const cur = chatRef.current
    if (pendingRef.current) return
    if (cur?.guest || cur?.coder) setWho('main')
    void sendRef.current(text).catch(() => undefined)
  }
  /** Build's Start blank: an empty prototype in this chat (a new chat when there is none yet). */
  const blankPrototype = async (): Promise<void> => {
    const cur = chatRef.current ?? (await freshChat('Prototype'))
    const made = await api.prototype.create({ chatId: cur.id }).catch((e: unknown) => (toast(cleanError(e)), null))
    if (made) {
      setProtoIds([made.id])
      showBuild('prototype')
    }
  }
  /** The board changed by hand (or switched on and off): saved with the chat; the model reads it with the next message. */
  const setBoard = (next: Board): void => {
    const cur = chatRef.current
    if (!cur) return
    const updated = { ...cur, board: next }
    chatRef.current = updated
    setChat(updated)
    if (!pendingRef.current) void api.chats.save(updated)
  }
  /** Brainstorm: the board opens beside the chat (a new chat when there is none) and the user's messages go on it. */
  const startBrainstorm = async (): Promise<void> => {
    if (isClaude) return
    showBoard('notes')
    const cur = chatRef.current
    if (cur) return setBoard({ notes: cur.board?.notes ?? [], on: true })
    await freshChat('Brainstorm', { board: { on: true, notes: [] } })
  }
  /** A new chat, saved and shown, for something started before anything was said (a brainstorm, a blank prototype). */
  const freshChat = async (title: string, more: Partial<Chat> = {}): Promise<Chat> => {
    const now = Date.now()
    const fresh: Chat = { id: newId(), title, model: p.model?.slug ?? '', messages: [], createdAt: now, updatedAt: now, ...more, ...(newProject ? { projectId: newProject } : {}) }
    chatRef.current = fresh
    setChat(fresh)
    await api.chats.save(fresh)
    onChatId(fresh.id)
    refreshList()
    return fresh
  }
  const decidedProject = p.projects.find((x) => x.id === chat?.projectId)
  /** The user changed what was decided (a chat's own list is saved with the chat; the project's and About you by main). The model reads it with the next message. */
  const setDecisions = (scope: DecidedScope, next: Decision[]): void => {
    if (scope === 'you') return void api.decided.setYou(next).then(setAboutYou).catch(() => undefined)
    if (scope === 'project') return void (decidedProject && api.projects.setDecisions(decidedProject.id, next).catch(() => undefined))
    const cur = chatRef.current
    if (!cur) return
    const updated = { ...cur, decisions: next }
    chatRef.current = updated
    setChat(updated)
    if (!pendingRef.current) void api.chats.save(updated)
  }
  /** Where a decision was made: its message glides into view and glows a moment. */
  const jumpTo = (msgId: string): void => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-msg-id="${msgId}"]`)
    if (!el) {
      // not drawn yet (above the newest messages): draw back to it, then glide
      const at = chat?.messages.findIndex((m) => m.id === msgId) ?? -1
      if (at < 0 || at >= from) return
      jumpAfter.current = msgId
      setShown({ chat: chat?.id, from: Math.max(0, at - 5) })
      return
    }
    follow.current = false
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    el.classList.remove('msg-glow')
    void el.offsetWidth
    el.classList.add('msg-glow')
  }
  // A long chat opens with its newest messages drawn and draws earlier ones as the reader nears the top, so opening
  // one costs the same however long it is (a 200-message chat drew every message, about 170 ms in the built app).
  const [shown, setShown] = useState<{ chat: string | undefined; from: number }>({ chat: undefined, from: 0 })
  let from = shown.from
  if (shown.chat !== chat?.id) {
    from = Math.max(0, (chat?.messages.length ?? 0) - SHOWN_AT_FIRST)
    setShown({ chat: chat?.id, from })
  }
  const earlierRef = useRef<HTMLDivElement>(null)
  const keepFromBottom = useRef<number | null>(null)
  const jumpAfter = useRef<string | null>(null)
  useEffect(() => {
    const mark = earlierRef.current
    const root = scroller.current
    if (!mark || !root) return
    // a new observer for each step reports at once, so a screen not yet full keeps drawing earlier ones
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e?.isIntersecting) return
        keepFromBottom.current = root.scrollHeight - root.scrollTop
        setShown((s) => ({ ...s, from: Math.max(0, s.from - SHOW_MORE) }))
      },
      { root, rootMargin: '800px 0px 0px 0px' }
    )
    io.observe(mark)
    return () => io.disconnect()
  }, [from, chat?.id])
  useLayoutEffect(() => {
    const el = scroller.current
    if (el && keepFromBottom.current !== null) el.scrollTop = el.scrollHeight - keepFromBottom.current
    keepFromBottom.current = null
    const id = jumpAfter.current
    jumpAfter.current = null
    if (id) jumpTo(id)
  }, [from])
  const follow = useRef(true)
  const [away, setAway] = useState(false)
  // a glide down keeps following while it runs: what grows meanwhile (the step card, a picture) is below where it aimed
  const gliding = useRef(false)
  const toBottom = (smooth = false): void => {
    const el = scroller.current
    if (!el) return
    follow.current = true
    gliding.current = smooth
    setAway(false)
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' })
  }
  useEffect(() => {
    const el = scroller.current
    if (!el) return
    // only a move up stops following: a drop to the bottom whose scroll event lands after something grew below (the
    // step card drawn in) finds the view where it was put, not moved, and goes on down
    let lastTop = el.scrollTop
    const onScroll = (): void => {
      const near = el.scrollHeight - el.scrollTop - el.clientHeight < 80
      const up = el.scrollTop < lastTop - 1
      lastTop = el.scrollTop
      if (gliding.current && !near) return
      if (follow.current && !near && !up) return void (el.scrollTop = el.scrollHeight)
      follow.current = near
      setAway(!near)
    }
    // the glide ends at the very bottom, however much grew while it ran; the reader's own wheel or press stops it
    const landed = (): void => {
      if (!gliding.current) return
      gliding.current = false
      el.scrollTop = el.scrollHeight
    }
    const stop = (): void => void (gliding.current = false)
    el.addEventListener('scroll', onScroll, { passive: true })
    el.addEventListener('scrollend', landed)
    el.addEventListener('wheel', stop, { passive: true })
    el.addEventListener('pointerdown', stop)
    // what grows after it is drawn (a chart, a picture, a diagram) stays in view while following
    const grow = new ResizeObserver(() => follow.current && (el.scrollTop = el.scrollHeight))
    if (el.firstElementChild) grow.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', onScroll)
      el.removeEventListener('scrollend', landed)
      el.removeEventListener('wheel', stop)
      el.removeEventListener('pointerdown', stop)
      grow.disconnect()
    }
  }, [chat?.id, !!chat?.messages.length])
  // another chat opened: start at its bottom
  useEffect(() => toBottom(), [chat?.id])
  const sentCount = chat?.messages.filter((m) => m.role === 'user' && !m.event).length ?? 0
  // the user sent something: follow its reply
  useEffect(() => toBottom(), [sentCount])
  useEffect(() => {
    const el = scroller.current
    if (el && follow.current) el.scrollTop = el.scrollHeight
  }, [chat?.messages])

  /** The pencil's menu: a new ChatGPT chat, or a new Claude Code chat (in this chat's folder if it has one). */
  const newChat = (kind: ChatKind): void => {
    if (pendingRef.current) return
    const current = chatRef.current
    setNewKind(kind)
    if (kind === 'claude') setCcNew(current?.cc ? { folder: current.cc.folder, mode: 'edit', effort: current.cc.effort } : null)
    setNewProject(current?.projectId) // a new chat from a project chat stays in the project
    setNewRole(undefined)
    setNewTeam(undefined)
    setTeamDone(null)
    setDraft('')
    onChatId(null)
  }

  /** "Start in a project" from the + menu: this new chat (or a new one, if this chat has begun) starts in the project. */
  const startInProject = async (id: string): Promise<void> => {
    let projectId = id
    if (id === 'new') {
      const made = await api.projects.create('New project')
      projectId = made.id
    }
    if (chatRef.current) newChat('chatgpt')
    setNewProject(projectId)
    toast(`New chats here start in “${p.projects.find((x) => x.id === projectId)?.name ?? 'New project'}”.`)
  }

  /** Sends the message box (or, with incoming, what the chat beside just sent) to Claude Code. */
  const sendClaude = async (incoming?: HandOff): Promise<void> => {
    const current = chatRef.current
    const text = incoming ? '' : draftBox.get().trim()
    const files = incoming ? [] : attachments.filter((a) => a.kind === 'text' || a.kind === 'sheet' || a.kind === 'doc')
    if ((!text && !handOff && !files.length && !incoming) || ccBusy) return
    if (attachments.length > files.length && !incoming) toast('Claude Code chats take text files only; pictures and PDFs were left out.')
    const from = incoming ?? handOff ?? undefined
    // the user's own message may ask Claude Code to send something to the chat beside; a delivered one may not (no ping-pong)
    const beside = incoming ? undefined : p.beside
    const asSide = !incoming && toSide && !!beside
    const clearBox = (): void => {
      if (incoming) return
      setToSide(false)
      setDraft('')
      setAttachments([])
      setHandOff(null)
    }
    if (!current) {
      // the first message creates the chat, in the folder chosen in the top bar
      if (!ccNew?.folder) {
        if (incoming) setHandOff(incoming) // keep it in the box until a folder is chosen
        return toast(incoming ? 'The other chat sent a message here. Select a folder below, then press send.' : 'Select the folder Claude Code should work in (below the message box).')
      }
      clearBox()
      const created = await startClaudeChat(text, ccNew.folder, 'edit', ccNew.effort, { from, files, beside, projectId: newProject, toSide: asSide, ...(newRole ? { roleId: newRole } : {}) })
      chatRef.current = created
      setChat(created)
      onChatId(created.id)
      refreshList()
      return
    }
    clearBox()
    const next = await sendClaudeTurn(current, text, { from, files, beside, toSide: asSide })
    if (chatRef.current?.id === next.id) {
      // keep any update that arrived while sending
      const seen = new Map(chatRef.current.messages.map((m) => [m.id, m]))
      chatRef.current = { ...next, messages: next.messages.map((m) => seen.get(m.id) ?? m) }
      setChat(chatRef.current)
    }
    refreshList()
  }

  /**
   * Sends a message (the composer's, or voice mode's text) and resolves with the full reply. With a guest in the chat
   * (the Workflow mapper), the guest answers, told what changed in its diagram since it last looked; "@ChatGPT …"
   * goes to ChatGPT. guestStart: the guest's first turn right after it was called in (no new message).
   */
  const sendMessage = async (spoken?: string, incoming?: HandOff, guestStart = false, again?: ChatMessage): Promise<string> => {
    const typed = spoken === undefined && !incoming && !guestStart
    const text = incoming || guestStart ? '' : (spoken ?? draftBox.get()).trim()
    const files = typed ? attachments : (again?.attachments ?? [])
    // a hand-off left in the message box (it arrived while this chat was busy) goes with the next message
    if (typed && handOff && !incoming) incoming = handOff
    if ((!text && files.length === 0 && !incoming && !guestStart) || pendingRef.current || !p.model) return ''
    // asked again: the message and the reply that failed give way to the new pair
    if (again && chatRef.current) {
      const at = chatRef.current.messages.findIndex((m) => m.id === again.id)
      if (at >= 0) chatRef.current = { ...chatRef.current, messages: chatRef.current.messages.slice(0, at) }
    }
    // "@Workflow …" calls the mapper in; the rest is the first message to it
    if (typed && /^@workflow\b/i.test(text) && !chatRef.current?.guest && !isClaude && !(chatRef.current ? chatRef.current.team : newTeam)) {
      setDraft('')
      void callIn(text.replace(/^@workflow\b[:,]?\s*/i, ''))
      return ''
    }
    // Claude Code answers when the switch is on it, or for one message that starts with @Claude Code
    const here = chatRef.current
    if (typed && here?.coder && !isClaude && !here.team && (/^@claude(\s*code)?\b/i.test(text) || (here.coder.on && !/^@(chatgpt|plotter|workflow|mapper)\b/i.test(text)))) {
      await coderTurn(text)
      return ''
    }
    if (typed) setHandOff(null)
    const now = Date.now()
    const asResearch = (research && typed) || !!again?.research
    const picked: MessageModes | undefined = typed && (modes.image || modes.search || modes.tools?.length) ? modes : again?.modes
    const user: ChatMessage | null = guestStart ? null : { id: newId(), role: 'user', text, at: now, ...(files.length ? { attachments: files } : {}), ...(asResearch ? { research: true } : {}), ...(incoming ? { from: incoming } : {}), ...(typed && toSide && p.beside ? { toSide: true } : {}), ...(picked ? { modes: picked } : {}) }
    const current = chatRef.current
    let base: Chat = current ?? { id: newId(), title: incoming ? `From ${incoming.chat}`.slice(0, 60) : titleFrom(text, files), model: p.model.slug, messages: [], createdAt: now, updatedAt: now, ...(newProject ? { projectId: newProject } : {}), ...(newRole && !isClaude ? { roleId: newRole } : {}), ...(newTeam && !isClaude ? { team: newTeam, title: newTeam.purpose.slice(0, 60) } : {}), ...(newBuild && !isClaude ? { build: newBuild } : {}) }
    // who answers is the switch's pick (the mapper unless the user switched to Plotter); "@Plotter …" or "@mapper …"
    // sends one message to the other. The mapper is told only what changed in its diagram since it last looked
    const toMain = /^@(chatgpt|plotter)\b/i.test(text)
    const toMapper = /^@(workflow|mapper)\b/i.test(text)
    const guest = !isClaude && !base.team && base.guest && (toMapper || (!base.guest.away && !toMain)) ? base.guest : undefined
    // Plotter answering while the mapper is in the chat: it can read the diagram (on demand)
    const diagram = !guest && !isClaude && base.guest ? { workflowId: base.guest.workflowId, ...(workflowRef.current?.id === base.guest.workflowId && workflowRef.current.copyId ? { copyId: workflowRef.current.copyId } : {}) } : undefined
    const guestCopy = guest && workflowRef.current?.id === guest.workflowId ? workflowRef.current.copyId : undefined
    // following a workflow: the step's own roles answer (one as itself, several in turn), else Plotter guides
    const following = !guest && !isClaude && !base.team && base.follow ? base.follow : undefined
    const followRun = following && fl.runRef.current?.id === following.runId ? fl.runRef.current : null
    const followWf = following && fl.wfRef.current?.id === following.workflowId ? fl.wfRef.current : null
    const followNode = followRun?.at && followWf ? wfCopyOf(followWf, followRun.copyId)?.nodes.find((n) => n.id === followRun.at) : undefined
    const stepRoles = toMain ? [] : stepAiRoles(followNode).filter((id) => roleById(id))
    if (following && typed && /^off the map:/i.test(text)) void api.workflow.follow(following.workflowId, { kind: 'off', runId: following.runId, text: text.replace(/^off the map:\s*/i, '') }).catch(() => undefined)
    // the steps the user is pointing at in the diagram go with this message (their details in its hidden note)
    const point = typed && user && guest && pointed?.workflowId === guest.workflowId ? pointed : null
    if (point && user) {
      user.pointed = { copy: point.copyName, steps: point.steps.map((x) => (x.num !== undefined ? `${x.num}. ${x.label}` : x.label)) }
      setPointed(point.workflowId, null)
    }
    if (guest) {
      const n = await api.workflow.note(guest.workflowId, guest.seen, guestCopy, point ? { copyId: point.copyId, ids: point.steps.map((x) => x.id) } : undefined).catch(() => null)
      if (n) {
        if (n.note && user) user.context = n.note
        else if (n.note) base = { ...base, messages: base.messages.map((m, i) => (i === base.messages.length - 1 ? { ...m, context: n.note } : m)) }
        base = { ...base, guest: { ...guest, seen: n.version } }
      }
    }
    const asRole = stepRoles.length === 1 ? stepRoles[0] : undefined
    const reply: ChatMessage = { id: newId(), role: 'assistant', text: '', at: now, partial: true, ...(guest ? { speaker: 'workflow' } : asRole ? { speaker: asRole } : {}) }
    const history = [...base.messages.filter((m) => !(m.role === 'assistant' && !m.text)), ...(user ? [user] : [])]
    if (stepRoles.length > 1) {
      // a step several roles work: each answers in turn, like a group chat
      const next: Chat = { ...base, model: p.model.slug, messages: history, updatedAt: now }
      chatRef.current = next
      setChat(next)
      if (typed) {
        setDraft('')
        setAttachments([])
        setModes({})
      }
      await api.chats.save(next)
      if (!current) onChatId(next.id)
      refreshList()
      setTeamBusy(true)
      stepRound.current = true
      try {
        for (const id of stepRoles.slice(0, GROUP_TURNS)) await memberTurn(id, 'you')
      } finally {
        stepRound.current = false
        setTeamBusy(false)
        const done = chatRef.current
        const users = done?.messages.filter((m) => m.role === 'user') ?? []
        const lastText = [...(done?.messages ?? [])].reverse().find((m) => m.role === 'assistant' && m.text)?.text
        if (done && !done.titled && users.length === 1 && lastText) void nameChat(done.id, users[0]!.text, lastText)
      }
      return ''
    }
    if (base.team) {
      // a team chat: the members take turns on it (runTeam), not one reply
      const next: Chat = { ...base, model: p.model.slug, messages: history, updatedAt: now }
      chatRef.current = next
      setChat(next)
      if (typed) {
        setDraft('')
        setAttachments([])
        setModes({})
      }
      await api.chats.save(next)
      if (!current) onChatId(next.id)
      refreshList()
      void (next.team?.mode === 'tag' ? runTagged() : runTeam())
      return ''
    }
    const next: Chat = { ...base, model: p.model.slug, messages: [...history, reply], updatedAt: now }
    chatRef.current = next
    setChat(next)
    if (typed) {
      setToSide(false)
      setDraft('')
      setAttachments([])
      setResearch(false)
      setModes({})
    }
    const requestId = newId()
    pendingRef.current = { requestId, chatId: next.id }
    setPending(pendingRef.current)
    const finished = new Promise<string>((resolve, reject) => waiters.current.set(requestId, { resolve, reject }))
    await api.chats.save(next)
    if (!current) onChatId(next.id)
    refreshList()
    try {
      await api.reply.send({
        requestId,
        chatId: next.id,
        model: p.model.slug,
        effort: p.effort,
        history: history.map((m) => ({ role: m.role, text: messageText(m, !!guest), ...(m.attachments ? { attachments: m.attachments } : {}) })),
        research: asResearch,
        ...(picked ? { modes: picked } : {}),
        canvas: canvas.current,
        ...(p.page ? { page: p.page } : {}),
        ...(guest ? { guest: { id: 'workflow' as const, workflowId: guest.workflowId, ...(guestCopy ? { copyId: guestCopy } : {}), ...(guest.own ? { own: true } : {}) } } : {}),
        ...(diagram ? { diagram } : {}),
        ...(asRole ? { asRole } : {}),
        ...(following ? { follow: { workflowId: following.workflowId, runId: following.runId } } : {}),
        ...(base.coder ? { coder: { folder: base.coder.folder } } : {}),
        // only a message the user typed or spoke may send something to the chat beside (no ping-pong)
        ...(p.beside && typed ? { beside: p.beside, ...(toSide ? { toSide: true } : {}) } : {})
      })
    } catch (e) {
      const { partial: _p, ...unsent } = reply
      const failed = { ...next, messages: [...history, { ...unsent, error: cleanError(e) }] }
      chatRef.current = failed
      pendingRef.current = null
      setChat(failed)
      setPending(null)
      void api.chats.save(failed)
      waiters.current.delete(requestId)
      throw e
    }
    return finished
  }

  /**
   * Brings the Workflow mapper into the chat the user is in (a new chat when there is none): it reads the whole chat, its
   * diagram opens beside it, and the switch above the message box picks who answers from then on (Plotter or the
   * mapper, both reading everything). first: the message it was called in with (@Workflow …); quiet: it joins and
   * waits for the user's first message (opened from the top bar), with no reply of its own.
   */
  const callIn = async (first?: string, built?: string, quiet?: boolean): Promise<void> => {
    if (pendingRef.current || !p.model || isClaude) return
    const from = chatRef.current
    if (from?.team) return toast('The Workflow mapper joins a one-on-one chat, not a team chat.')
    // already in this chat: switch to it (and send what was typed)
    if (from?.guest) {
      if (from.guest.away) setWho('mapper')
      workflow.open(from.guest.workflowId)
      if (first) void sendRef.current(first).catch(() => undefined)
      return
    }
    const now = Date.now()
    try {
      // the chat the user is in (a new one when there is none yet, named after what it maps)
      let base: Chat = from ?? { id: newId(), title: (first ? titleFrom(first, []) : 'Workflow').slice(0, 60), titled: true, model: p.model.slug, messages: [], createdAt: now, updatedAt: now, ...(newProject ? { projectId: newProject } : {}), ...(newBuild ? { build: newBuild } : {}) }
      // saved first, so its workflow belongs to the same project
      if (!from) await api.chats.save(base)
      // the chat's earlier diagram comes back with it; otherwise a new one
      const earlier = base.workflows?.length ? await api.workflow.get(base.workflows[base.workflows.length - 1]!).catch(() => null) : null
      // named after the chat it maps (or, in a new chat, what it was called in with); the mapper renames it once it knows
      const wf = earlier ?? (await api.workflow.create({ chatId: base.id, ...(from && base.messages.length ? { title: base.title } : first ? { title: titleFrom(first, []) } : {}) }))
      const joined: ChatMessage = { id: newId(), role: 'user', text: '', at: now, event: { guest: 'workflow', kind: 'joined' } }
      base = {
        ...base,
        guest: { id: 'workflow', workflowId: wf.id, seen: -1, joinedAt: now, ...(from ? {} : { own: true }) },
        workflows: [...new Set([...(base.workflows ?? []), wf.id])],
        // its offer, if any, is used up
        messages: [...base.messages.map(({ offer: _o, ...m }) => m), joined],
        updatedAt: now
      }
      await api.chats.save(base)
      chatRef.current = base
      setChat(base)
      setDraft('')
      if (!from) onChatId(base.id)
      refreshList()
      workflow.open(wf.id)
      if (built) void api.lab.built(built, base.id)
      if (quiet) setWho('mapper')
      else await (first ? sendRef.current(first) : sendRef.current(undefined, undefined, true))
    } catch (e) {
      toast(`Could not bring in the Workflow mapper: ${cleanError(e)}`)
    }
  }

  // a Lab suggestion that becomes a workflow: once the new chat is set up, the mapper is called in with its seed
  useEffect(() => {
    if (mapSeed.current === undefined || seedTick !== seedAt.current || p.chatId || !draftBox.get() || !p.model) return
    const idea = mapSeed.current
    mapSeed.current = undefined
    void callIn(draftBox.get(), idea || undefined)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seedTick, newBuild, p.chatId, p.model])


  /** The switch above the message box: who answers next (all read the whole chat). */
  const setWho = (who: 'main' | 'mapper' | 'coder'): void => {
    const cur = chatRef.current
    if (!cur?.guest && !cur?.coder) return
    if (who === 'mapper' && !cur.guest) return
    if (who === 'coder' && !cur.coder) return
    let next: Chat = cur
    if (cur.coder) next = { ...next, coder: { ...cur.coder, on: who === 'coder' } }
    if (cur.guest && who !== 'coder') {
      const { away: _a, ...g } = cur.guest
      next = { ...next, guest: who === 'main' ? { ...g, away: true } : g }
    }
    chatRef.current = next
    setChat(next)
    if (!pendingRef.current) void api.chats.save(next)
    setTimeout(() => paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0)
  }

  /** Dismisses the guest: ChatGPT answers again. Its diagram stays with the chat (and its project). */
  const dismissGuest = async (): Promise<void> => {
    const cur = chatRef.current
    if (!cur?.guest || pendingRef.current) return
    const { guest: _g, ...rest } = cur
    const next: Chat = { ...rest, messages: [...cur.messages, { id: newId(), role: 'user', text: '', at: Date.now(), event: { guest: 'workflow', kind: 'left' } }], updatedAt: Date.now() }
    chatRef.current = next
    setChat(next)
    await api.chats.save(next)
  }

  // Claude Code's log is named after the chat it works in, and follows it when the chat is renamed
  const coderLogId = chat?.coder?.chatId
  const chatTitle = chat?.title
  useEffect(() => {
    if (coderLogId && chatTitle) void api.chats.update(coderLogId, { title: `Claude Code · ${chatTitle}`.slice(0, 80) }).then(refreshList, () => undefined)
  }, [coderLogId, chatTitle, refreshList])

  /** Claude Code at work in this chat (its answer is still to come). */
  const coderBusy = !!chat?.messages.some((m) => m.speaker === 'claude' && m.partial)
  /** Auto effort: what Claude Code's latest turn here ran at, and why (shown beside Auto under the message box). */
  const ccRan = useMemo(() => {
    const ms = chat?.messages ?? []
    for (let i = ms.length - 1; i >= 0; i--) {
      const m = ms[i]!
      if (m.cc?.effort) return { effort: m.cc.effort, why: m.cc.effortWhy ?? '' }
      if (m.effort) return m.effort
    }
    return undefined
  }, [chat?.messages])

  /** Claude Code's turn on a step of the build plan being followed (its answer, once in, is checked by the Overseer). */
  const stepTurn = useRef<string | null>(null)
  /** Claude Code's turn: the message goes in the chat, and Claude Code works on it in its log; its answer comes back here. */
  // a turn due while Plotter is still answering (a build step starting by itself, a rework) waits for that reply to end:
  // a reply's words go into the chat's last message, so a turn put after it meanwhile would take them
  const afterReply = useRef<(() => void)[]>([])
  useEffect(() => {
    if (pending || !afterReply.current.length) return
    const due = afterReply.current
    afterReply.current = []
    for (const f of due) f()
  }, [pending])
  const coderTurn = async (text: string, step?: ChatMessage['step']): Promise<void> => {
    const cur = chatRef.current
    if (!cur?.coder) return
    if (pendingRef.current) return void afterReply.current.push(() => void coderTurnRef.current(text, step))
    if (cur.messages.some((m) => m.speaker === 'claude' && m.partial)) return void toast('Claude Code is still working: wait for its answer, or stop it.')
    const now = Date.now()
    const user: ChatMessage = { id: newId(), role: 'user', text, at: now, ...(step ? { step } : {}) }
    const reply: ChatMessage = { id: newId(), role: 'assistant', speaker: 'claude', text: '', at: now + 1, partial: true }
    const next: Chat = { ...cur, messages: [...cur.messages, user, reply], updatedAt: now }
    if (step) stepTurn.current = reply.id
    chatRef.current = next
    setChat(next)
    // a step's turn starts by itself: what the user is typing stays
    if (!step) {
      setDraft('')
      setAttachments([])
    }
    await api.chats.save(next)
    refreshList()
    try {
      await api.claudeCode.sendShared(next.id, reply.id)
    } catch (e) {
      if (stepTurn.current === reply.id) stepTurn.current = null
      const c = chatRef.current
      if (!c) return
      const failed: Chat = { ...c, messages: c.messages.map((m) => (m.id === reply.id ? (({ partial: _p, ...r }) => ({ ...r, error: cleanError(e) }))(m) : m)) }
      chatRef.current = failed
      setChat(failed)
      void api.chats.save(failed)
    }
  }

  const coderTurnRef = useRef(coderTurn)
  coderTurnRef.current = coderTurn

  // calling Claude Code in: the folder it will build in (the project's, or a new one named after the project or chat)
  const [coderJoin, setCoderJoin] = useState<{ folder: string; isNew: boolean; first?: string } | null>(null)
  const callCoder = async (first?: string): Promise<void> => {
    if (isClaude || !CLAUDE_CODE) return
    const cur = chatRef.current
    if (cur?.team) return toast('Claude Code joins a one-on-one chat; a team chat has Claude Code members of its own.')
    if (cur?.coder) {
      setWho('coder')
      if (first) await coderTurn(first)
      return
    }
    const projectId = cur?.projectId ?? newProject ?? undefined
    const own = projectId ? (await api.stack.state(projectId).catch(() => null))?.folder : null
    if (own) return setCoderJoin({ folder: own, isNew: false, ...(first ? { first } : {}) })
    // named after the project it builds, else the chat
    const projectName = projectId ? (await api.projects.list().catch(() => [])).find((x) => x.id === projectId)?.name : undefined
    const name = (projectName || cur?.title || first || 'new project').replace(/[^\w\s-]/g, '').trim() || 'new project'
    const folder = await api.claudeCode.suggestFolder(name).catch(() => '')
    setCoderJoin({ folder, isNew: true, ...(first ? { first } : {}) })
  }
  const joinCoder = async (folder: string, isNew: boolean, first?: string): Promise<void> => {
    setCoderJoin(null)
    if (!folder || !p.model) return
    try {
      const path = isNew ? await api.claudeCode.makeFolder(folder) : folder
      const now = Date.now()
      // the chat the user is in (a new one when there is none yet)
      const base: Chat = chatRef.current ?? { id: newId(), title: (first ? titleFrom(first, []) : 'Build').slice(0, 60), model: p.model.slug, messages: [], createdAt: now, updatedAt: now, ...(newProject ? { projectId: newProject } : {}) }
      // its log: a Claude Code chat in the folder, nested under this one, where every step of every turn is kept
      const log: Chat = { id: newId(), kind: 'claude', title: `Claude Code · ${base.title}`.slice(0, 80), titled: true, model: 'claude-code', cc: { folder: path, mode: 'edit' }, parentId: base.id, ...(base.projectId ? { projectId: base.projectId } : {}), messages: [], createdAt: now, updatedAt: now }
      await api.chats.save(log)
      const next: Chat = { ...base, coder: { chatId: log.id, folder: path, joinedAt: now, on: true, effort: localStorage.getItem(CC_EFFORT_KEY) ?? 'auto' }, messages: [...base.messages, { id: newId(), role: 'user', text: '', at: now, event: { guest: 'claude', kind: 'joined' } }], updatedAt: now }
      chatRef.current = next
      setChat(next)
      await api.chats.save(next)
      if (!chat) onChatId(next.id)
      refreshList()
      if (first) await coderTurn(first)
    } catch (e) {
      toast(`Could not bring in Claude Code: ${cleanError(e)}`)
    }
  }
  /** Removes Claude Code from the chat: Plotter answers again. Its log stays (nested under the chat), and the folder. */
  const dismissCoder = async (): Promise<void> => {
    const cur = chatRef.current
    if (!cur?.coder || coderBusy) return
    const { coder: _c, ...rest } = cur
    const next: Chat = { ...rest, messages: [...cur.messages, { id: newId(), role: 'user', text: '', at: Date.now(), event: { guest: 'claude', kind: 'left' } }], updatedAt: Date.now() }
    chatRef.current = next
    setChat(next)
    await api.chats.save(next)
  }

  /**
   * Under the latest reply in a chat with more than one AI in it: a button for each of the others, calling it out to
   * act on that reply (all of them read the whole chat anyway). Doing hand-offs send at once (update the map, build
   * it); a discussion with Plotter starts in the message box, for the user to finish. In a project, Build this shows
   * before Claude Code has joined too, and brings it in.
   */
  const starter = useRef<string | null>(null)
  const handOffsFor = (m: ChatMessage, i: number): HandTo[] => {
    const cur = chat
    if (!cur || isClaude || cur.team || (!cur.guest && !cur.coder && !(CLAUDE_CODE && cur.projectId)) || pending || coderBusy) return NO_HANDS
    if (m.role !== 'assistant' || !m.text || m.partial) return NO_HANDS
    // only the latest reply (nothing said after it)
    if (cur.messages.slice(i + 1).some((x) => !x.event)) return NO_HANDS
    const from = m.speaker === 'claude' ? 'coder' : m.speaker === 'workflow' ? 'mapper' : 'main'
    const out: HandTo[] = []
    if (cur.guest && from !== 'mapper')
      out.push({
        who: 'mapper',
        label: 'Update the map with this',
        title: 'Switch to the Workflow mapper and have it change the diagram to match',
        onClick: () => {
          setWho('mapper')
          void sendRef.current(from === 'coder' ? 'Update the map with what Claude Code just did.' : 'Update the map with what Plotter and I just discussed.').catch(() => undefined)
        }
      })
    if (cur.coder && from !== 'coder')
      out.push({
        who: 'coder',
        label: 'Build this',
        title: 'Switch to Claude Code and have it build this',
        onClick: () => {
          setWho('coder')
          void coderTurn(from === 'mapper' ? 'Build what the Workflow mapper just mapped.' : 'Build what Plotter and I just discussed.')
        }
      })
    // in a project, the real build is Claude Code's even before it joins: Build this brings it in
    else if (!cur.coder && cur.projectId && from === 'main')
      out.push({
        who: 'coder',
        label: 'Build this',
        title: 'Bring in Claude Code to build this in the project’s folder',
        onClick: () => void callCoder('Build what Plotter and I just discussed, for real, in this project.')
      })
    if (from !== 'main')
      out.push({
        who: 'main',
        label: `Discuss with ${role?.name ?? 'Plotter'}`,
        title: `Switch to ${role?.name ?? 'Plotter'} and talk this through`,
        ...(role ? { bot: role } : {}),
        onClick: () => {
          setWho('main')
          const start = from === 'coder' ? 'About what Claude Code just did: ' : 'About the map: '
          // a starter the user has not added to is replaced; anything they wrote stays
          const now = draftBox.get()
          if (!now.trim() || now === starter.current) {
            setDraft(start)
            starter.current = start
          }
          setTimeout(() => {
            const box = paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')
            box?.focus()
            box?.setSelectionRange(box.value.length, box.value.length)
          }, 0)
        }
      })
    return out.length ? out : NO_HANDS
  }

  /** "Not now" on ChatGPT's offer to call in the mapper. */
  const dropOffer = (id: string): void => {
    const cur = chatRef.current
    if (!cur) return
    const next = { ...cur, messages: cur.messages.map((m) => (m.id === id ? (({ offer: _o, ...rest }) => rest)(m) : m)) }
    chatRef.current = next
    setChat(next)
    void api.chats.save(next)
  }

  /** A team at work: the facilitator picks who speaks next, that member replies as its role, until done (or Stop). */
  const TEAM_TURNS = 8
  const runTeam = async (): Promise<void> => {
    if (!p.model) return
    teamStop.current = false
    setTeamBusy(true)
    setTeamDone(null)
    try {
      for (let turn = 0; turn < TEAM_TURNS && !teamStop.current; turn++) {
        const cur = chatRef.current
        if (!cur?.team) break
        const hist = cur.messages
          .filter((m) => m.role === 'user' || m.text)
          .map((m) => ({ role: m.role, text: withHandOff(m), ...(m.attachments ? { attachments: m.attachments } : {}), ...(m.speaker ? { speaker: m.speaker } : {}) }))
        setActivity('Deciding who speaks next…')
        const t = await api.team.next(cur.id, hist, TEAM_TURNS - turn)
        setActivity(null)
        setThought(null)
        if (teamStop.current) break
        if (!t.speaker) {
          setTeamDone(t.done ?? 'The team is done for now.')
          break
        }
        const now = Date.now()
        const reply: ChatMessage = { id: newId(), role: 'assistant', text: '', at: now, partial: true, speaker: t.speaker, ...(t.to ? { speakerTo: t.to } : {}) }
        const next: Chat = { ...cur, messages: [...cur.messages, reply], updatedAt: now }
        chatRef.current = next
        setChat(next)
        const requestId = newId()
        pendingRef.current = { requestId, chatId: next.id }
        setPending(pendingRef.current)
        const finished = new Promise<string>((resolve, reject) => waiters.current.set(requestId, { resolve, reject }))
        await api.reply.send({ requestId, chatId: next.id, model: p.model.slug, effort: p.effort, history: hist, asRole: t.speaker, ...(t.to ? { speakTo: t.to } : {}), ...(t.note ? { teamNote: t.note } : {}) })
        await finished
      }
      if (teamStop.current) setTeamDone('Stopped. Send a message to carry on.')
    } catch (e) {
      setTeamDone(cleanError(e))
    } finally {
      setActivity(null)
      setThought(null)
      setTeamBusy(false)
      const done = chatRef.current
      const users = done?.messages.filter((m) => m.role === 'user') ?? []
      const lastText = [...(done?.messages ?? [])].reverse().find((m) => m.role === 'assistant' && m.text)?.text
      if (done && !done.titled && users.length === 1 && lastText) void nameChat(done.id, users[0]!.text, lastText)
    }
  }

  /**
   * Tag mode: only the members a message is for answer. The user's @tags decide; an untagged message goes to
   * whoever the router says it is for. A member's reply that tags another hands to them (a few turns at most).
   * After the round, members who did not take part but may be needed are offered, never left out silently.
   */
  const GROUP_TURNS = 4
  const memberTurn = async (roleId: string, by: string, note?: string, check: false | 'done' | 'progress' = false): Promise<string> => {
    const cur = chatRef.current
    const r = roleById(roleId)
    if (!cur || !r || !p.model) return ''
    const now = Date.now()
    if (r.engine === 'claude') {
      // a reply that just finished may still be saving: let it land first, then save with the new message
      await lastSave.current
      const msg: ChatMessage = { id: newId(), role: 'assistant', text: '', at: now, speaker: roleId, speakerTo: by, cc: { state: 'running', steps: [], startedAt: now } }
      const base = chatRef.current ?? cur
      const next: Chat = { ...base, messages: [...base.messages, msg], updatedAt: now }
      chatRef.current = next
      setChat(next)
      await api.chats.save(next)
      const ended = new Promise<void>((resolve) => ccWaiters.current.set(msg.id, resolve))
      ccMember.current = memberKey(cur.id, roleId)
      try {
        await api.claudeCode.sendMember(cur.id, msg.id, roleId, by)
        await ended
      } catch (e) {
        ccWaiters.current.delete(msg.id)
        const c = chatRef.current!
        const failed: Chat = { ...c, messages: c.messages.map((m) => (m.id === msg.id ? { ...m, error: cleanError(e), cc: { ...m.cc!, state: 'failed', endedAt: Date.now() } } : m)) }
        chatRef.current = failed
        setChat(failed)
        await api.chats.save(failed)
      } finally {
        ccMember.current = null
      }
      return chatRef.current?.messages.find((m) => m.id === msg.id)?.text ?? ''
    }
    // a check reads the latest report and brief only: each of its rounds sends this again, and nothing of it is cached
    const hist = check ? groupHistory({ ...cur, messages: checkSpan(spanOf(cur), roleId) }) : groupHistory(cur)
    // a check carries what Plotter recorded in the step (runs, Claude Code's commands, pictures): proof, not claims
    const found = check ? proofOf(spanOf(cur)) : undefined
    // a drawn picture is an SVG, which the model cannot see: it goes as a JPEG drawn here
    const proof = found ? { ...found, pictures: (await Promise.all(found.pictures.map((x) => asSeen(x)))).filter(Boolean) } : undefined
    const reply: ChatMessage = { id: newId(), role: 'assistant', text: '', at: now, partial: true, speaker: roleId, speakerTo: by }
    const next: Chat = { ...cur, messages: [...cur.messages, reply], updatedAt: now }
    chatRef.current = next
    setChat(next)
    const requestId = newId()
    pendingRef.current = { requestId, chatId: next.id }
    setPending(pendingRef.current)
    const finished = new Promise<string>((resolve, reject) => waiters.current.set(requestId, { resolve, reject }))
    await api.reply.send({ requestId, chatId: next.id, model: p.model.slug, effort: p.effort, history: hist, asRole: roleId, speakTo: by, ...(note ? { teamNote: note } : {}), ...(cur.follow ? { follow: { workflowId: cur.follow.workflowId, runId: cur.follow.runId, ...(check ? { check: true, proof: proof! } : {}), ...(check === 'progress' ? { progress: true } : {}) } } : {}) })
    return finished
  }
  /** What the Overseer reads when it checks: this step's span of the chat (from when it started, a few before), capped. */
  const spanOf = (c: Chat): ChatMessage[] => {
    const run = fl.runRef.current
    const since = run?.at ? (run.steps[run.at]?.startedAt ?? 0) : 0
    const first = c.messages.findIndex((m) => m.at >= since)
    // making it usable for the Overseer is Plotter's business with Claude Code, not the step's work: left out
    const made = new Set<string>()
    c.messages.forEach((m, i) => {
      if (!m.step?.playable) return
      made.add(m.id)
      const answer = c.messages.slice(i + 1).find((x) => x.speaker === 'claude')
      if (answer) made.add(answer.id)
    })
    return c.messages.slice(Math.max(0, (first < 0 ? c.messages.length : first) - 4)).filter((m) => !made.has(m.id)).slice(-30)
  }
  /**
   * The Overseer checks the step being followed (one turn as itself, told what done looks like): after "I think it's
   * done" (claim: the user's words go first), Check, or a role that finished the work. Its verdict moves the run or not.
   */
  const checkStep = async (claim?: string, progress = false): Promise<void> => {
    const ov = roles.find((r) => r.builtin === 'overseer')
    const cur = chatRef.current
    if (!ov || !cur?.follow || pendingRef.current) return
    if (claim) {
      const next: Chat = { ...cur, messages: [...cur.messages, { id: newId(), role: 'user', text: claim, at: Date.now() }], updatedAt: Date.now() }
      chatRef.current = next
      setChat(next)
      await api.chats.save(next)
    }
    setTeamBusy(true)
    stepRound.current = true
    try {
      if (!progress && !(await usable(!!claim))) return
      await memberTurn(ov.id, 'you', undefined, progress ? 'progress' : 'done')
    } catch (e) {
      toast(cleanError(e))
    } finally {
      stepRound.current = false
      setTeamBusy(false)
    }
  }
  const checkRef = useRef(checkStep)
  checkRef.current = checkStep
  // what Claude Code built is checked by using it: whether the Overseer can is found first, with no model call
  const [opening, setOpening] = useState(false)
  const wayInFails = useRef(new Map<string, number>())
  /**
   * Whether the Overseer can use what Claude Code built on this step (true: check it). Not yet: Claude Code is sent to
   * make or fix the way in (not one of the step's tries), and after two goes the step is Blocked and waits for you;
   * nothing on a screen shows it: the step waits for your word (your claim is that word).
   */
  const usable = async (claimed: boolean): Promise<boolean> => {
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    const c = run && wf ? wfCopyOf(wf, run.copyId) : undefined
    const folder = chatRef.current?.coder?.folder
    if (!run?.at || !c || !folder || (placeChecked(run, c)?.roles ?? []).find((r) => r !== YOU) !== CODER) return true
    setOpening(true)
    const r: PlayReadiness = await api.play.ready(folder, chatRef.current?.id).catch((e: unknown) => ({ ready: false, kind: 'broken', why: cleanError(e) }))
    setOpening(false)
    const at = `${run.id}:${run.at}`
    if (r.ready) {
      wayInFails.current.delete(at)
      return true
    }
    const follow = (change: Parameters<typeof api.workflow.follow>[1]): void => void api.workflow.follow(wf!.id, change).catch((e) => toast(cleanError(e)))
    // judged by a check of its own (a decompilation's compare): its verdict, with no Overseer call
    if (r.kind === 'checked') {
      follow({ kind: 'judge', runId: run.id, judgement: { verdict: r.verdict, why: r.why, ...(r.missing?.length ? { missing: r.missing } : {}) } })
      return false
    }
    if (r.kind === 'none') {
      follow(claimed ? { kind: 'yourWord', runId: run.id, ok: true } : { kind: 'waitYou', runId: run.id, why: `Nothing the Overseer could use shows it: ${r.why}` })
      return false
    }
    const fails = (wayInFails.current.get(at) ?? 0) + 1
    wayInFails.current.set(at, fails)
    if (fails <= 2) void coderStepRef.current(undefined, { why: r.why, ...(r.contract ? { contract: r.contract } : {}) })
    else follow({ kind: 'judge', runId: run.id, judgement: { verdict: 'not_yet', blocked: true, onYou: true, why: `Claude Code could not make it usable for the Overseer: ${r.why}` } })
    return false
  }
  // a role (or Plotter) finished a step's work and asked for a check: once the reply is in, the Overseer checks it
  const askedAt = fl.run?.ask?.at
  // only asks made while this chat is open start a check (an ask left by a stopped turn never runs on opening)
  const checked = useRef(Date.now())
  useEffect(() => {
    if (!askedAt || askedAt <= checked.current || pending || teamBusy) return
    checked.current = askedAt
    void checkRef.current()
  }, [askedAt, pending, teamBusy])
  /**
   * Not yet on a step AI roles work (the Overseer's, or yours): its lead role is sent back to fix it at once, and its
   * step_finished asks for the next check, until it passes or its tries run out (then it waits for you, stuck).
   */
  const rework = async (why: string, missing: string[], by: 'you' | 'blocked' | 'overseer', shots?: string[]): Promise<void> => {
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    const c = run && wf ? wfCopyOf(wf, run.copyId) : undefined
    const step = run && c ? placeChecked(run, c) : undefined
    if (!run || !c || !step || !aiWorked(step)) return
    const place = runPlace(run, c)
    const label = place.detour?.label ?? place.node?.label ?? ''
    const text =
      by === 'blocked'
        ? `"${label}" was blocked: ${why}${missing.length ? ` It needs: ${missing.join('; ')}.` : ''} Try once more another way that still meets what done looks like (no stand-in for the real thing); show the run, then call step_finished, or step_blocked if it still cannot be done.`
        : `${by === 'you' ? 'I say' : 'The Overseer says'} "${label}" is not done yet: ${why}${missing.length ? ` Missing: ${missing.join('; ')}.` : ''} Fix it now, show what you changed (run it, show it), then call step_finished.`
    const lead = (step.roles ?? []).find((r) => r !== YOU)
    if (lead === CODER) return void coderStepRef.current({ why, missing, by, ...(shots?.length ? { shots } : {}) })
    if (!lead) return void sendRef.current(text).catch(() => undefined)
    setTeamBusy(true)
    stepRound.current = true
    try {
      await memberTurn(lead, 'you', text)
    } catch (e) {
      toast(cleanError(e))
    } finally {
      stepRound.current = false
      setTeamBusy(false)
    }
  }
  const reworkRef = useRef(rework)
  reworkRef.current = rework
  const latest = fl.run?.at ? fl.run.steps[fl.run.at]?.checks?.at(-1) : undefined
  const latestWait = fl.run?.at ? fl.run.steps[fl.run.at]?.wait : undefined
  // only checks made while this chat is open send work back (an old not yet never restarts work on opening)
  const reworked = useRef(Date.now())
  useEffect(() => {
    if (!latest || latest.verdict !== 'not_yet' || latest.progress || latestWait || latest.at <= reworked.current || pending || teamBusy) return
    reworked.current = latest.at
    void reworkRef.current(latest.why, latest.missing ?? [], latest.by === 'you' ? 'you' : latest.blocked ? 'blocked' : 'overseer', latest.shots)
  }, [latest, latestWait, pending, teamBusy])
  /**
   * A build plan's step worked by Claude Code: it is given the step (which, of how many, what a player can do once it is
   * done, what the last check found and the pictures the Overseer saw), and its answer, once in, is played by the Overseer.
   */
  const coderStep = async (again?: { why: string; missing: string[]; by: 'you' | 'blocked' | 'overseer'; shots?: string[] }, playable?: { why: string; contract?: string }): Promise<void> => {
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    const c = run && wf ? wfCopyOf(wf, run.copyId) : undefined
    if (!run || !c || !chatRef.current?.coder) return
    const { node, detour, from } = runPlace(run, c)
    const steps = c.nodes.filter((n) => n.kind === 'step')
    const on = node ?? from
    const label = detour?.label ?? node?.label
    if (!label) return
    const doneWhen = detour?.doneWhen ?? node?.doneWhen
    const n = Math.max(1, steps.findIndex((x) => x.id === on?.id) + 1)
    // a try again (making it usable too) goes on in the step's session while that costs less a call (reworkFresh)
    await coderTurn(stepBrief({ label, n, of: steps.length, ...(doneWhen ? { doneWhen } : {}), ...(again ?? {}), ...(playable ? { playable } : {}) }), { n, of: steps.length, label, ...(again || playable ? { again: true } : {}), ...(playable ? { playable: true } : {}) })
  }
  const coderStepRef = useRef(coderStep)
  coderStepRef.current = coderStep
  // Claude Code's answer on a step came in: a step it could not finish counts as a try (Blocked); otherwise the Overseer
  // checks it (a failed or stopped turn waits for Do it again)
  const stepAnswer = chat?.messages.find((m) => m.id === stepTurn.current && !m.partial)
  useEffect(() => {
    if (!stepAnswer) return
    stepTurn.current = null
    const cur = chatRef.current
    const run = fl.runRef.current
    if (!cur?.follow || !run || stepAnswer.error) return
    if (stepAnswer.blocked) {
      void api.workflow.follow(cur.follow.workflowId, { kind: 'judge', runId: run.id, judgement: { verdict: 'not_yet', blocked: true, why: stepAnswer.blocked, ...(stepAnswer.blockedOn === 'you' ? { onYou: true } : {}) } }).catch((e) => toast(cleanError(e)))
      return
    }
    void checkRef.current()
  }, [stepAnswer, fl.runRef])
  // a build step Claude Code works starts by itself once the run is on it (Start building, or your OK on the step
  // before): only steps started while this chat is open, each once
  const opened = useRef(Date.now())
  const started = useRef(new Set<string>())
  const onStep = fl.run?.at ? fl.run.steps[fl.run.at] : undefined
  useEffect(() => {
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    const c = run && wf ? wfCopyOf(wf, run.copyId) : undefined
    if (!run?.at || !c || !onStep || coderBusy || pending || teamBusy || !chatRef.current?.coder) return
    if (onStep.state !== 'doing' || onStep.checks?.length || onStep.wait || (onStep.startedAt ?? 0) < opened.current) return
    const key = `${run.id}:${run.at}`
    if (started.current.has(key) || (placeChecked(run, c)?.roles ?? []).find((r) => r !== YOU) !== CODER) return
    started.current.add(key)
    void coderStepRef.current()
  }, [onStep, coderBusy, pending, teamBusy, fl.runRef, fl.wfRef])
  // Claude Code changed what it built after the step's last check (asked in the chat, not as the step's own turn): that
  // verdict was on what came before, so the Overseer plays it again (answers finished while this chat is open, each once)
  const coderAnswer = chat?.messages.findLast((m) => m.speaker === 'claude' && !m.partial)
  const rechecked = useRef<string | null>(null)
  useEffect(() => {
    const cur = chatRef.current
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    const c = run && wf ? wfCopyOf(wf, run.copyId) : undefined
    if (!coderAnswer || coderAnswer.error || coderAnswer.at < opened.current || rechecked.current === coderAnswer.id || pending || teamBusy) return
    if (!cur?.follow || !run?.at || !c || (placeChecked(run, c)?.roles ?? []).find((r) => r !== YOU) !== CODER) return
    if (cur.messages[cur.messages.findIndex((m) => m.id === coderAnswer.id) - 1]?.step) return
    const last = run.steps[run.at]?.checks?.at(-1)
    if (!last || last.at > coderAnswer.at || !coderAnswer.cc?.steps.some((s) => s.kind === 'tool' && /^(Edit|Write) /.test(s.text))) return
    rechecked.current = coderAnswer.id
    void checkRef.current()
  }, [coderAnswer, pending, teamBusy, fl.runRef, fl.wfRef])
  /** Where a build plan's card stands: proposed, being built (its step), built, or replaced by a later plan. */
  const planView = (m: ChatMessage, i: number): PlanView | undefined => {
    const id = m.toolRuns?.find((r) => r.kind === 'plan')?.plan?.workflowId
    if (!id) return undefined
    const onOpen = (): void => workflow.open(id)
    if (messages.slice(i + 1).some((x) => x.toolRuns?.some((r) => r.plan?.workflowId === id))) return { state: 'replaced', onOpen }
    const run = chat?.follow?.workflowId === id ? fl.run : null
    const c: WorkflowCopy | undefined = run && fl.wf ? wfCopyOf(fl.wf, run.copyId) : undefined
    if (run && c) {
      const steps = c.nodes.filter((n) => n.kind === 'step')
      if (!run.at || run.endedAt) return { state: 'built', onOpen }
      const { node, from } = runPlace(run, c)
      return { state: 'building', step: Math.max(1, steps.findIndex((x) => x.id === (node ?? from)?.id) + 1), of: steps.length, onOpen }
    }
    return { state: 'proposed', onOpen, ...(chat?.coder ? { onStart: () => void startFollow(id) } : {}) }
  }
  const runTagged = async (ask?: TeamAlso[]): Promise<void> => {
    if (!p.model) return
    teamStop.current = false
    setTeamBusy(true)
    setTeamDone(null)
    setAlso([])
    setShowMaybe(false)
    try {
      const cur = chatRef.current
      if (!cur?.team) return
      const members = cur.team.members.map((id) => roleById(id)).filter((r): r is RoleEntity => !!r)
      const lastUser = [...cur.messages].reverse().find((m) => m.role === 'user')
      let queue: { id: string; by: string; note?: string }[]
      if (ask) queue = ask.map((a) => ({ id: a.roleId, by: 'you', note: a.why }))
      else {
        const tagged = mentionsIn(lastUser?.text ?? '', members)
        if (tagged.length) queue = tagged.map((id) => ({ id, by: 'you' }))
        else {
          setActivity('Working out who this is for…')
          const r = await api.team.route(cur.id, groupHistory(cur))
          setActivity(null)
          setThought(null)
          queue = r.answer.map((id) => ({ id, by: 'you' }))
          if (!queue.length) {
            setTeamDone('Nobody here seems to be the one for this. Tag a member with @ to ask them.')
            return
          }
        }
      }
      const spoke: string[] = []
      let turns = 0
      while (queue.length && turns < GROUP_TURNS && !teamStop.current) {
        const t = queue.shift()!
        turns++
        const text = await memberTurn(t.id, t.by, t.note)
        spoke.push(t.id)
        // a member who tags another hands to them (each member answers at most twice in a round)
        const asker = roleById(t.id)?.name ?? 'A member'
        for (const id of mentionsIn(text, members))
          if (id !== t.id && !queue.some((q) => q.id === id) && spoke.filter((x) => x === id).length < 2) queue.push({ id, by: asker })
      }
      if (teamStop.current) setTeamDone('Stopped.')
      else if (queue.length) setTeamDone(`Paused after ${GROUP_TURNS} turns: ${queue.map((q) => roleById(q.id)?.name).join(', ')} still asked. Tag them to carry on.`)
      // who else may be needed: offered, never left out without the user knowing (not after asking those already)
      if (!teamStop.current && !ask && chatRef.current) {
        const more = await api.team.also(chatRef.current.id, groupHistory(chatRef.current), spoke).catch(() => [])
        setAlso(more)
      }
    } catch (e) {
      setTeamDone(cleanError(e))
    } finally {
      setActivity(null)
      setThought(null)
      setTeamBusy(false)
      const done = chatRef.current
      const users = done?.messages.filter((m) => m.role === 'user') ?? []
      const lastText = [...(done?.messages ?? [])].reverse().find((m) => m.role === 'assistant' && m.text)?.text
      if (done && !done.titled && users.length === 1 && lastText) void nameChat(done.id, users[0]!.text, lastText)
    }
  }

  // Something the chat beside sent here: answer it right away (or keep it in the box if this chat is busy).
  const deliverRef = useRef<(from: HandOff) => void>(() => undefined)
  deliverRef.current = (from: HandOff): void => {
    if (pendingRef.current || ccBusy) {
      setHandOff(from)
      toast('The chat beside sent a message. It is in the message box; it goes with your next message.')
      return
    }
    if (isClaude) void sendClaude(from)
    else void sendMessage(undefined, from).catch(() => undefined)
  }
  // only deliveries that arrive while this pane is open (a pane shown again must not re-send an old one)
  const seenIncoming = useRef(p.incoming?.n ?? 0)
  const paneRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!p.incoming || p.incoming.n <= seenIncoming.current) return
    seenIncoming.current = p.incoming.n
    if (p.incoming.attach) {
      setHandOff(p.incoming.from)
      setTimeout(() => paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 50)
    } else deliverRef.current(p.incoming.from)
  }, [p.incoming])

  const sendRef = useRef(sendMessage)
  sendRef.current = sendMessage
  // Try again on the latest reply when it failed, stopped or was cut off: the user's message goes again as it was
  // (its files and modes too), in place of it and the reply
  const retryLast = useCallback((): void => {
    const asked = chatRef.current?.messages.at(-2)
    if (asked?.role !== 'user' || asked.from) return
    void sendRef.current(asked.text, undefined, false, asked).catch(() => undefined)
  }, [])

  /** Starts following a workflow in this chat (a new chat when there is none): its first step shows under the chat. */
  const startFollow = async (workflowId: string, copyId?: string, routeId?: string): Promise<void> => {
    try {
      const wf = await api.workflow.get(workflowId)
      if (!wf || !p.model) return
      const now = Date.now()
      const base: Chat = chatRef.current ?? { id: newId(), title: wf.title.slice(0, 60), titled: true, model: p.model.slug, messages: [], createdAt: now, updatedAt: now, ...(newProject ? { projectId: newProject } : {}) }
      const run = await api.workflow.follow(workflowId, { kind: 'start', copyId: copyId ?? wf.copies[0]!.id, chatId: base.id, ...(routeId ? { routeId } : {}) })
      fl.setRun(run)
      const next: Chat = { ...base, follow: { workflowId, copyId: run.copyId, runId: run.id }, workflows: [...new Set([...(base.workflows ?? []), workflowId])], updatedAt: now }
      chatRef.current = next
      setChat(next)
      await api.chats.save(next)
      if (!base.messages.length) onChatId(next.id)
      refreshList()
    } catch (e) {
      toast(cleanError(e))
    }
  }
  const startFollowRef = useRef(startFollow)
  startFollowRef.current = startFollow
  // a Follow button asks: the chat the workflow belongs to takes it; otherwise the first chat on screen
  useEffect(() => {
    const on = (e: Event): void => {
      const d = (e as CustomEvent<FollowAsk>).detail
      const take = (): void => {
        if (d.claimed) return
        d.claimed = true
        void startFollowRef.current(d.workflowId, d.copyId, d.routeId)
      }
      if (d.chatId ? chatRef.current?.id === d.chatId : !isClaude && !chatRef.current?.team) queueMicrotask(take)
    }
    window.addEventListener(FOLLOW_EVENT, on)
    return () => window.removeEventListener(FOLLOW_EVENT, on)
  }, [isClaude])
  useEffect(() => {
    const a = takePendingFollow(chat?.id)
    if (a) void startFollowRef.current(a.workflowId, a.copyId, a.routeId)
  }, [chat?.id])

  /** A choice on the Next step card: the run changes at once (saved after), then a short message tells whoever answers. */
  const followAct = (a: FollowAction): void => {
    const cur = chatRef.current
    const run = fl.runRef.current
    const wf = fl.wfRef.current
    if (!cur?.follow || !run || !wf) return
    const id = cur.follow.workflowId
    const c = wfCopyOf(wf, run.copyId)
    const node = run.at && c ? c.nodes.find((n) => n.id === run.at) : undefined
    const put = (next: FollowRun, change: Parameters<typeof api.workflow.follow>[1]): Promise<unknown> => {
      fl.setRun(next)
      return api.workflow.follow(id, change).catch((e) => (fl.setRun(run), toast(cleanError(e))))
    }
    const say = (text: string): void => void sendRef.current(text).catch(() => undefined)
    const ways = c && node ? waysOut(liveCopy(c), node.id) : []
    if (a.kind === 'stop') {
      void api.workflow.follow(id, { kind: 'end', runId: run.id }).catch(() => undefined)
      const { follow: _f, ...rest } = cur
      chatRef.current = rest
      setChat(rest)
      void api.chats.save(rest)
      return
    }
    if (a.kind === 'again') return void startFollow(id, run.copyId, run.route?.id)
    if (a.kind === 'offer') {
      const o = run.offers?.find((x) => x.id === a.offerId)
      if (!o || !c) return
      void put(offerStateRun(run, o.id, a.take ? 'taken' : 'dropped'), { kind: 'offerState', runId: run.id, offerId: o.id, state: a.take ? 'taken' : 'dropped' })
      if (!a.take) return
      const on = o.nodeId ? c.nodes.find((n) => n.id === o.nodeId) : undefined
      // a tip is added to its step at once; a change to steps or ways goes to the Workflow mapper, which edits the map
      if (o.kind === 'tip' && on) return void api.workflow.apply(id, [{ op: 'update', copyId: c.id, nodeId: on.id, patch: { tips: [...(on.tips ?? []), { text: o.text }] } }]).catch((e) => toast(cleanError(e)))
      const ask = `@Workflow ${o.text}${on ? ` (step "${on.label}")` : ''}`
      return void (cur.guest?.workflowId === id ? say(ask) : callIn(ask))
    }
    const place = c ? runPlace(run, c) : {}
    const label = place.detour?.label ?? node?.label
    if (!c || !label) return
    const now = Date.now()
    const rules = proofRules
    const step = placeChecked(run, c)
    // your word: it passes (and the run moves on), or not yet with what is wrong (sent back to rework)
    // a build step's next one starts by itself on your OK or a skip: nothing to say to anyone (no reply to race it)
    const coderLed = (step?.roles ?? []).find((r) => r !== YOU) === CODER
    const yourWord = (ok: boolean, why?: string): void =>
      void put(yourWordRun(run, c, ok, why, now, rules), { kind: 'yourWord', runId: run.id, ok, ...(why ? { why } : {}) }).then(() => (ok && !coderLed ? say(`"${label}" is good.`) : undefined))
    if (a.kind === 'claim') return step && ruleFor(step, rules).signOff === 'only' ? yourWord(true) : void checkStep(`I think "${label}" is done.`)
    if (a.kind === 'check') return void checkStep(`How is "${label}" going?`, true)
    if (a.kind === 'good') return yourWord(true)
    if (a.kind === 'notGood') return yourWord(false, a.text)
    if (a.kind === 'retry') {
      const k = run.at ? run.steps[run.at]?.checks?.at(-1) : undefined
      const retry = (): void => {
        // Try again sends the work back itself: the rework effect must not send it a second time once the wait clears
        if (k) reworked.current = Math.max(reworked.current, k.at)
        void put(retryRun(run), { kind: 'retry', runId: run.id }).then(() => reworkRef.current(k?.why ?? 'It still fails.', k?.missing ?? [], k?.by === 'you' ? 'you' : k?.blocked ? 'blocked' : 'overseer'))
      }
      // blocked: the tools it asked for are looked for first, with no model call (a retry while they were still missing
      // only had the builder say so, on calls carrying its whole session)
      const projectId = chatRef.current?.projectId
      if (!k?.blocked || !projectId) return retry()
      void api.stack
        .waitingOn(projectId)
        .then((left) => (left.length ? toast(`Still not set up: ${left.join(', ')}`) : retry()))
        .catch(retry)
      return
    }
    if (a.kind === 'note') return void put(noteRun(run, run.at!, a.text, 'you', now), { kind: 'note', runId: run.id, text: a.text, by: 'you' })
    if (a.kind === 'off') {
      setDraft('Off the map: ')
      setTimeout(() => paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 30)
      return
    }
    if (a.kind === 'do') return coderLed ? void coderStepRef.current() : say(`Do "${label}".`)
    // crossed out (you confirmed it): the map and the run change in main, and the run waits at the fork; no reply needed
    if (a.kind === 'cross')
      return void api.workflow
        .follow(id, { kind: 'cross', runId: run.id, why: a.why, ...(a.unless ? { unless: a.unless } : {}) })
        .then((r) => fl.setRun(r))
        .catch((e) => toast(cleanError(e)))
    // a fork with no way left on: the Workflow mapper draws another one (it edits the map)
    if (a.kind === 'another' && node) {
      const tried = crossedOut(c, node.id).map((t) => `"${t.edge.label || t.to?.label}" (${t.edge.crossed!.why})`)
      const text = `@Workflow Draw another way on from "${node.label}"${tried.length ? `: crossed out there so far: ${tried.join('; ')}` : ''}.`
      return void (cur.guest?.workflowId === id ? say(text) : callIn(text))
    }
    if (a.kind === 'skip' && ways.length > 1) return say(`Skip "${label}". Which way on?`)
    // a way is picked only where the Overseer judged the step done at a decision and left the way to the user
    const way = a.kind === 'way' ? ways.find((w) => w.edge.id === a.edgeId) : undefined
    if (a.kind === 'way' && !way) return
    const state = a.kind === 'skip' ? 'skipped' : 'done'
    void put(moveRun(run, c, { state, ...(way ? { way: way.edge.id } : {}), now }), { kind: 'move', runId: run.id, state, ...(way ? { way: way.edge.id } : {}) }).then(() =>
      coderLed ? undefined : say(state === 'skipped' ? `Skipped "${label}".` : `Going on by "${wayLabel(way!)}".`)
    )
  }
  const ask = useCallback((text: string) => sendRef.current(text), [])
  // a stage pressed in this chat's diagram asks the mapper here (not while it is still answering)
  const askMapper = useCallback((text: string) => {
    if (!pendingRef.current) void sendRef.current(text).catch(() => undefined)
  }, [])
  // asking the mapper for ideas from the diagram: the start of a message in the box, the cursor after it, for you to finish
  // (a start you have not added to yet is replaced by the next one; anything you wrote is kept above it)
  const lastFill = useRef('')
  const fillMapper = useCallback((text: string) => {
    const before = lastFill.current.trim()
    if (text) lastFill.current = text
    if (text)
      setDraft((prev) => (!prev.trim() || prev.trim() === before ? text : prev.includes(text) ? prev : `${prev.trimEnd()}\n${text}`))
    setTimeout(() => {
      const el = paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')
      if (!el) return
      el.focus()
      el.setSelectionRange(el.value.length, el.value.length)
    }, 60)
  }, [])
  useWorkflowAsker(p.bubble ? undefined : chat?.guest?.workflowId, askMapper, fillMapper)
  const pointed = usePointed(p.bubble ? undefined : chat?.guest?.workflowId)

  const stop = (): void => {
    teamStop.current = true
    if (ccMember.current) void api.claudeCode.stop(ccMember.current)
    if (isClaude && chat) return void api.claudeCode.stop(chat.id)
    if (pending) void api.reply.stop(pending.requestId)
  }

  // a page marked up in the browser pane: the focused chat takes it (ChatGPT: the picture; Claude Code: a file it reads)
  useEffect(() => {
    const on = (e: Event): void => {
      if (!p.focused) return
      const d = (e as CustomEvent<BrowserAttach>).detail
      if (isClaude)
        void api.browser
          .saveMarkup(d.png)
          .then((path) => setDraft((prev) => `${prev ? `${prev}\n\n` : ''}${d.notes}\nScreenshot with my marks: ${path}\n`))
          .catch((err: unknown) => toast(cleanError(err)))
      else {
        setAttachments((prev) => [...prev, ...d.attachments])
        setDraft((prev) => `${prev ? `${prev}\n\n` : ''}${d.notes}\n`)
      }
    }
    window.addEventListener('plotter-browser-attach', on)
    return () => window.removeEventListener('plotter-browser-attach', on)
  })

  const onDropFiles = async (files: FileList): Promise<void> => {
    if (isClaude) return
    for (const f of Array.from(files)) {
      try {
        const a = await toAttachment(f)
        setAttachments((prev) => [...prev, a])
      } catch (e) {
        toast(cleanError(e))
      }
    }
  }

  /** Changes a Claude Code chat's folder or effort (a new folder starts a new Claude Code session there). */
  const setCoderEffort = (effort: string): void => {
    const cur = chatRef.current
    if (!cur?.coder) return
    localStorage.setItem(CC_EFFORT_KEY, effort)
    const next = { ...cur, coder: { ...cur.coder, effort } }
    chatRef.current = next
    setChat(next)
    void api.chats.save(next)
  }
  const setCc = (patch: Partial<ClaudeChatConfig>): void => {
    if (patch.effort) localStorage.setItem(CC_EFFORT_KEY, patch.effort)
    const current = chatRef.current
    if (!current) return setCcNew((c) => ({ folder: c?.folder ?? '', mode: 'edit', effort: c?.effort, ...patch }))
    if (!current.cc || ccBusy) return
    if (patch.folder === '') return toast('A Claude Code chat that has started keeps a folder. Choose another folder, or start a new chat.')
    const moved = patch.folder !== undefined && patch.folder !== current.cc.folder
    chatRef.current = { ...current, cc: { ...current.cc, ...patch, ...(moved ? { sessionId: undefined } : {}) } }
    setChat(chatRef.current)
    void api.chats.save(chatRef.current)
    if (moved) toast(`Claude Code will work in ${folderName(patch.folder!)} from the next message (a fresh session there).`)
  }

  const messages = chat?.messages ?? []
  // a reply already built something that works in the chat (a ```ui preview)
  // the latest reply failed, stopped or was cut off, and it answered the user's own message: it can be asked again
  const lastMsg = messages[messages.length - 1]
  const retryable = !pending && !isClaude && !chat?.team && lastMsg?.role === 'assistant' && !lastMsg.speaker && !lastMsg.cc && (!!lastMsg.error || !!lastMsg.partial) && messages[messages.length - 2]?.role === 'user' && !messages[messages.length - 2]?.from
  const role = useRole(chat ? chat.roleId : newRole)
  const team = isClaude ? undefined : chat ? chat.team : newTeam
  const roleById = (id: string | undefined): RoleEntity | undefined => (id ? roles.find((r) => r.id === id) : undefined)
  // what the messages are handed stays the same object between renders (they are memoised: a key typed or a word
  // streamed in redraws only the message it changes)
  const stopCoder = useCallback(() => {
    const id = chatRef.current?.coder?.chatId
    if (id) void api.claudeCode.stop(id)
  }, [])
  // Open the app: what the coding AI built, run as its kind runs (Godot starts; a web app's script in the terminal; a
  // page in the browser pane; else its folder)
  const openApp = useCallback(() => {
    const folder = chatRef.current?.coder?.folder ?? chatRef.current?.cc?.folder
    if (!folder) return
    void api.claudeCode.run(folder).then(
      (r) => {
        if (r.how === 'terminal') askTerminal({ folder, command: r.command })
        else if (r.how === 'page') void api.browser.show(`file:///${r.file.replace(/\\/g, '/')}`)
        else if (r.how === 'folder') void api.claudeCode.openFolder(folder)
        else if (r.how === 'none') toast(r.why)
      },
      (e: unknown) => toast(`Could not open the app: ${cleanError(e)}`)
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const sendSideRef = useRef<(msg: ChatMessage) => void>(() => undefined)
  sendSideRef.current = (msg) => p.sendBeside?.({ chat: chatRef.current?.title || 'Chat', text: msg.text, kind: 'side', sender: isClaude ? 'claude' : 'chatgpt' })
  const sideKind = p.beside?.kind
  const canSendBeside = !!p.sendBeside
  const sideAction = useMemo<SideAction | undefined>(
    () => (sideKind && canSendBeside ? { kind: sideKind, dir: p.side === 'left' ? 'right' : 'left', send: (msg) => sendSideRef.current(msg) } : undefined),
    [sideKind, canSendBeside, p.side]
  )
  // the Workflow mapper: Plotter's own role (its face from the Roles page; a plain badge in a build without roles)
  const mapperRole = roles.find((r) => r.builtin === 'workflow-mapper')
  const guestFace = (size: number, working = false): React.JSX.Element => <MapperAvatar size={size} working={working} />
  // the @ picker in a tag-mode group: members whose name starts with what follows the last @
  const mentionAsk = useDraftValue(draftBox, (text) => /(?:^|\s)@([^@\n]{0,30})$/.exec(text)?.[1] ?? null)
  const mention = (() => {
    const t = chat ? chat.team : newTeam
    if (!t || t.mode !== 'tag' || mentionAsk === null) return null
    const q = mentionAsk.toLowerCase()
    const list = t.members.map((id) => roleById(id)).filter((r): r is RoleEntity => !!r && r.name.toLowerCase().startsWith(q.trimStart()) && r.name.toLowerCase() !== q.trim())
    return list.length ? list : null
  })()
  // where this chat's terminal starts (and its replies' Run buttons type): its Claude Code folder, else its project's
  const ownFolder = chat ? (chat.cc?.folder ?? chat.coder?.folder) : isClaude ? ccNew?.folder : undefined
  const folderProject = chat?.projectId ?? newProject ?? null
  const terminalFolder = useCallback(async (): Promise<string | null> => {
    if (ownFolder) return ownFolder
    return folderProject ? ((await api.stack.state(folderProject).catch(() => null))?.folder ?? null) : null
  }, [ownFolder, folderProject])
  const sendFromCard = useCallback((text: string) => {
    if (!pendingRef.current) void sendRef.current(text).catch(() => undefined)
  }, [])
  const kitScope = useMemo(() => ({ projectId: chat?.projectId ?? newProject ?? null, chatTitle: chat?.title, chatId: p.chatId, terminalFolder, send: sendFromCard }), [chat?.projectId, chat?.title, newProject, p.chatId, terminalFolder, sendFromCard])
  // the asked-for tools card looks again after each message and when a Claude Code turn ends (it may have asked for one)
  const toolsRev = `${messages.length}:${messages[messages.length - 1]?.cc?.state ?? ''}`
  return (
    <KitScope.Provider value={kitScope}>
    <main
      ref={paneRef}
      className={`main pane ${isClaude ? 'claude' : ''} ${p.split ? 'split' : ''} ${p.focused ? 'focused' : ''} ${p.bubble ? 'bubble' : ''}`}
      onMouseDown={p.onFocus}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.types.includes('Files')) return
        e.preventDefault()
        void onDropFiles(e.dataTransfer.files)
      }}
    >
      {!p.bubble && (
      <header className="chat-row">
        <span className="chat-heading">{chat?.title ?? ''}</span>
        {team && (
          <span className="team-head" title={team.members.map((id) => roleById(id)?.name).filter(Boolean).join(', ')}>
            <span className="team-icon">
              {team.members
                .map((id) => roleById(id))
                .filter((r): r is RoleEntity => !!r)
                .slice(0, 4)
                .map((r) => (
                  <RoleBot key={r.id} identity={r.identity} replies={r.replies} size={14} />
                ))}
            </span>
            {team.members.length} members
          </span>
        )}
        {/* what acts on the whole chat: bring in Claude Code, convert it to a PDF */}
        {(PDF_EXPORT || (!isClaude && !team && CLAUDE_CODE)) && (
          <div className="pop-anchor">
            <button className={`chat-more ${chat?.coder?.on ? 'on' : ''}`} title="More" aria-expanded={moreMenu} onClick={(e) => (e.stopPropagation(), setMoreMenu(!moreMenu))}>
              {coderBusy ? <ClaudeBuddy size={18} working /> : '⋯'}
            </button>
            {moreMenu && (
              <div className="pop chat-more-menu" onClick={() => setMoreMenu(false)}>
                {!isClaude && !team && CLAUDE_CODE && (
                  <button className="pop-item" onClick={() => void callCoder(chat?.coder ? undefined : draftBox.get().trim() || undefined)}>
                    <ClaudeBuddy size={22} working={coderBusy} />
                    <span>{chat?.coder ? (chat.coder.on ? 'Claude Code answers next' : 'Talk to Claude Code') : 'Bring in Claude Code'}</span>
                  </button>
                )}
                {PDF_EXPORT && (
                  <button className="pop-item" onClick={() => chat && p.savePdf(undefined, chat)} disabled={!!pending || ccBusy || p.pdfBusy || !messages.length}>
                    <PdfBadge />
                    <span>Convert to PDF</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        {p.onClose && (
          <button className="pane-close" title="Close this side" onClick={p.onClose}>
            ×
          </button>
        )}
      </header>
      )}

      {/* Plotter's way: where the project stands and what helps next, a guide the user steers */}
      {!p.bubble && !isClaude && !team && feats.way && chat?.projectId && !chat.parentId && (
        <Suspense fallback={<div className="way-row" />}>
          <WayRow
            projectId={chat.projectId}
            busy={!!pending}
            onAsk={(s) => (s.who === 'coder' && CLAUDE_CODE ? void callCoder(s.ask) : s.ask && askBuild(s.ask))}
            onOpenMap={(id) => workflow.open(id)}
          />
        </Suspense>
      )}
      {/* a build in tracks: a Claude Code mascot per track still at work or waiting */}
      {!p.bubble && chat?.tracks && (
        <Suspense fallback={<div className="track-row" />}>
          <Tracks buildId={chat.tracks} onOpen={(id) => p.onChatId(id)} />
        </Suspense>
      )}
      {/* what was decided: a strip pinned over the messages, unfolding over them */}
      {!p.bubble && !isClaude && (
        <DecidedStrip
          lists={{ chat: chat?.decisions ?? [], ...(decidedProject ? { project: { name: decidedProject.name, list: decidedProject.decisions ?? [] } } : {}), ...(feats.memory ? { you: aboutYou } : {}) }}
          fresh={freshDecided}
          {...(chat ? { chatId: chat.id } : {})}
          onChange={setDecisions}
          onJump={jumpTo}
        />
      )}
      <div className="scroller" ref={scroller}>
        {p.bubble ? (
          // the agent's latest reply only (its tool cards included), or a hello while there is none
          (() => {
            const last = [...messages].reverse().find((m) => m.role === 'assistant')
            return last ? (
              <div className="thread bubble-thread">
                <Message key={last.id} m={last} chatId={chat?.id} typing={!!pending && messages[messages.length - 1]?.id === last.id} activity={activity} thought={thought} />
              </div>
            ) : (
              <div className="bubble-hello">Hi! Ask me about this page, or tell me what to change and I will do it.</div>
            )
          })()
        ) : messages.length === 0 ? (
          <div className="hello">
            {team ? (
              <div className="team-hello-bots">
                {team.members.map((id) => roleById(id)).filter((r): r is RoleEntity => !!r).map((r) => (
                  <span key={r.id} title={r.name}>
                    <RoleBot identity={r.identity} replies={r.replies} size={46} className="hello-bot" />
                    <small>{r.name}</small>
                  </span>
                ))}
              </div>
            ) : isClaude && !role ? <ClaudeBuddy size={84} /> : role ? <RoleBot identity={role.identity} replies={role.replies} size={72} className="hello-bot" /> : <MascotScene size={72}><SproutBot size={58} className="hello-bot" /></MascotScene>}
            <h2>{chat?.follow && fl.wf ? fl.wf.title : team ? 'Team chat' : role ? role.name : isClaude ? 'What shall we build?' : 'What shall we grow today?'}</h2>
            {chat?.follow && fl.wf && fl.run && (
              <Suspense fallback={null}>
                <FollowOffers run={fl.run} busy={!!pending || teamBusy || coderBusy} onAct={followAct} />
                <NextStep wf={fl.wf} run={fl.run} roles={roles} rules={proofRules} busy={!!pending || teamBusy || coderBusy} onAct={followAct} />
              </Suspense>
            )}
            {team && (
              <div className="role-hello">
                <p>{team.purpose}</p>
                <p className="team-hello-note">
                  {team.mode === 'tag'
                    ? 'Tag a member with @ to talk to them. A message that tags nobody goes to whoever it is for, and anyone else who may be needed is offered after.'
                    : 'Send a task: the members talk it through and hand work to each other until it is done, or they need you.'}
                </p>
              </div>
            )}
            {role && (
              <div className="role-hello">
                {role.tagline && <p>{role.tagline}</p>}
                <div className="role-hello-tools">
                  {role.engine === 'claude' ? (
                    <span>Works in Claude Code</span>
                  ) : role.tools.length ? (
                    role.tools.map((t) => <span key={t}>{ROLE_TOOL_INFO[t].label}</span>)
                  ) : (
                    <span>No tools: it answers from what it knows</span>
                  )}
                </div>
                {!chat && (
                  <button className="link" onClick={() => setNewRole(undefined)}>
                    Chat without the role
                  </button>
                )}
              </div>
            )}
            {isClaude && !chat && (
              <p className="cc-hello-note">
                {ccMissing ? (
                  <span className="cc-bad">{ccMissing}</span>
                ) : cc?.folder ? (
                  <>
                    {ccFolderNew ? 'Claude Code builds in a new folder, ' : 'Claude Code works in '}
                    <b title={cc.folder}>{folderName(cc.folder)}</b>
                    {ccFolderNew ? `, in ${folderName(cc.folder.replace(/[\\/][^\\/]+$/, ''))}` : ''}. Change it with the folder button below the message box.
                  </>
                ) : (
                  'Select a folder below the message box, then tell Claude Code what to do.'
                )}
              </p>
            )}
            {p.modelError && !isClaude && (
              <p className="error">
                {p.modelError}{' '}
                <button className="link" onClick={p.loadModel}>
                  Try again
                </button>
              </p>
            )}
          </div>
        ) : (
          <div className={`thread ${team ? 'team-thread' : ''}`}>
            <div className="print-head">
              <div className="print-title">{chat?.title || 'Plotter chat'}</div>
              <div className="print-meta">
                {isClaude ? `Claude Code · ${chat?.cc?.folder ?? ''}` : 'Plotter'} · {new Date().toLocaleDateString()}
              </div>
            </div>
            {from > 0 && <div className="thread-earlier" ref={earlierRef} />}
            {/* only the messages from `from` on are drawn; i is each one's place in the whole chat */}
            {messages.slice(from).map((m, k, _, i = from + k) =>
              m.event?.guest === 'claude' ? (
                <div key={m.id} className="chat-event">
                  <ClaudeBuddy size={18} />
                  <span>
                    <b>Claude Code</b> {m.event.kind === 'joined' ? 'joined the chat' : 'left the chat'}
                  </span>
                </div>
              ) : m.step ? (
                <div key={m.id} className="chat-event" title={m.text}>
                  <ClaudeBuddy size={18} />
                  <span>
                    <b>Claude Code</b> {m.step.again && !m.step.playable ? 'back on' : 'on'} step {m.step.n} of {m.step.of} · {m.step.label}
                    {m.step.playable ? ' · making it usable for the Overseer' : ''}
                  </span>
                </div>
              ) : m.event ? (
                <div key={m.id} className="chat-event">
                  {guestFace(18)}
                  <span>
                    <b>Workflow mapper</b>{' '}
                    {m.event.kind === 'joined' ? (
                      'joined the chat'
                    ) : m.event.kind === 'left' ? (
                      'left the chat'
                    ) : m.event.kind === 'started' ? (
                      m.event.chatId ? (
                        <>
                          session from{' '}
                          <button className="link" onClick={() => onChatId(m.event!.chatId!)}>
                            {m.event.title ?? 'a chat'}
                          </button>
                        </>
                      ) : (
                        'session'
                      )
                    ) : (
                      <>
                        session started:{' '}
                        <button className="link" onClick={() => onChatId(m.event!.chatId!)}>
                          {m.event.title ?? 'Workflow'}
                        </button>
                      </>
                    )}
                  </span>
                </div>
              ) : (
              <Message
                key={m.id}
                m={m}
                chatId={chat?.id}
                handTo={handOffsFor(m, i)}
                {...(m.speaker === 'claude' && chat?.coder ? { onStop: stopCoder, logId: chat.coder.chatId } : {})}
                {...((m.speaker === 'claude' && chat?.coder) || (isClaude && m.cc) ? { onOpenApp: openApp } : {})}
                {...(m.speaker === 'claude' && m.toolRuns?.some((r) => r.kind === 'plan') ? { plan: planView(m, i) } : {})}
                onLog={onChatId}
                typing={!!pending && i === messages.length - 1 && m.role === 'assistant'}
                {...(pending && i === messages.length - 1 ? { activity, thought } : {})}
                role={m.speaker === 'workflow' ? mapperRole : m.speaker ? roleById(m.speaker) : role}
                teamFirst={!m.speaker || messages[i - 1]?.speaker !== m.speaker}
                side={m.role === 'assistant' ? sideAction : undefined}
                {...(retryable && i === messages.length - 1 ? { onRetry: retryLast } : {})}
                {...(m.role === 'assistant' && m.text.includes('```ask') ? { answer: i === messages.length - 1 ? undefined : messages[i + 1]?.role === 'user' ? messages[i + 1]!.text : null } : {})}
              />
              )
            )}
            {(() => {
              const last = messages[messages.length - 1]
              return !pending && last?.role === 'assistant' && last.offerTakeaways ? (
                <div className="takeaways-offer">
                  <button className="btn small" onClick={() => void sendRef.current(TAKEAWAYS_ASK).catch(() => undefined)}>
                    <TakeawaysIcon />
                    Show what I’d take
                  </button>
                </div>
              ) : null
            })()}
            {(() => {
              const last = messages[messages.length - 1]
              return !chat?.guest && !pending && last?.role === 'assistant' && last.offer ? (
                <div className="guest-offer">
                  {guestFace(26)}
                  <span className="guest-offer-text">
                    <b>Workflow mapper</b> {last.offer.why}
                  </span>
                  <button className="btn small primary" onClick={() => void callIn()}>
                    Start mapping
                  </button>
                  <button className="link muted" onClick={() => dropOffer(last.id)}>
                    Not now
                  </button>
                </div>
              ) : null
            })()}
            {chat?.follow && fl.wf && fl.run && (
              <Suspense fallback={null}>
                <FollowOffers run={fl.run} busy={!!pending || teamBusy || coderBusy} onAct={followAct} />
                <NextStep wf={fl.wf} run={fl.run} roles={roles} rules={proofRules} busy={!!pending || teamBusy || coderBusy} onAct={followAct} />
              </Suspense>
            )}
            {opening && <div className="team-status working">Opening it for the Overseer…</div>}
            {team && teamBusy && !pending && !ccMember.current && <div className="team-status working">{team.mode === 'tag' ? (activity ?? 'Working out who this is for…') : 'Deciding who speaks next…'}</div>}
            {team && !teamBusy && teamDone && <div className="team-status">{teamDone}</div>}
            {team && !teamBusy && also.length > 0 && (
              <div className="team-also">
                <span className="team-also-label">{also.some((a) => a.level === 'needed') ? 'May also be needed' : 'Could also help'}</span>
                {also
                  .filter((a) => a.level === 'needed' || showMaybe || !also.some((x) => x.level === 'needed'))
                  .map((a) => {
                    const r = roleById(a.roleId)
                    return r ? (
                      <div key={a.roleId} className={`team-also-item ${a.level}`} style={{ ['--role' as string]: r.identity.color }}>
                        <RoleBot identity={r.identity} replies={r.replies} size={22} />
                        <span className="team-also-text">
                          <b>{r.name}</b> {a.why}
                        </span>
                        <button className="btn small" onClick={() => void runTagged([a])}>
                          Ask {r.name}
                        </button>
                      </div>
                    ) : null
                  })}
                <div className="team-also-actions">
                  {also.some((a) => a.level === 'needed') && also.some((a) => a.level === 'maybe') && !showMaybe && (
                    <button className="link" onClick={() => setShowMaybe(true)}>
                      {also.filter((a) => a.level === 'maybe').length} more could help
                    </button>
                  )}
                  {also.filter((a) => a.level === 'needed').length > 1 && (
                    <button className="link" onClick={() => void runTagged(also.filter((a) => a.level === 'needed'))}>
                      Ask the {also.filter((a) => a.level === 'needed').length} needed
                    </button>
                  )}
                  <button className="link muted" onClick={() => setAlso([])}>
                    Not now
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {away && (
          <div className="scroll-latest">
            <button className={pending ? 'live' : ''} title={pending ? 'The reply is still coming: go down to it' : 'Go to the latest message'} aria-label="Go to the latest message" onClick={() => toBottom(true)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 5v14M6 13l6 6 6-6" />
              </svg>
            </button>
          </div>
        )}
      </div>

      <div className={`composer-wrap ${toSide ? 'to-side' : ''}`}>
        {planOut(plan, planWho) && (
          <div className="limit">
            <span>{planWho === 'chatgpt' ? 'You’ve reached your ChatGPT plan’s usage limit for now.' : 'You’ve reached your Claude plan’s usage limit for now.'}</span>
            <button className="btn primary" onClick={() => void api.plan.open(planWho)}>
              Manage usage
            </button>
          </div>
        )}
        {(chat?.guest || chat?.coder) && (
          <div className="guest-bar who-bar" title="Who answers your next message. All of them read the whole chat. Start a message with @Plotter, @mapper or @Claude Code to ask another once.">
            <span className="who-label">Talking to</span>
            <span className="who-switch" role="radiogroup" aria-label="Who answers">
              {(() => {
                const now = chat.coder?.on ? 'coder' : chat.guest && !chat.guest.away ? 'mapper' : 'main'
                return (
                  <>
                    <button role="radio" aria-checked={now === 'main'} className={now === 'main' ? 'on' : ''} onClick={() => setWho('main')}>
                      {role ? <RoleBot identity={role.identity} replies={role.replies} size={18} /> : <SproutBot size={18} />}
                      {role ? role.name : 'Plotter'}
                    </button>
                    {chat.guest && (
                      <button role="radio" aria-checked={now === 'mapper'} className={now === 'mapper' ? 'on mapper' : ''} onClick={() => setWho('mapper')}>
                        {guestFace(18, !!pending && now === 'mapper')}
                        Workflow mapper
                      </button>
                    )}
                    {chat.coder && (
                      <button role="radio" aria-checked={now === 'coder'} className={now === 'coder' ? 'on coder' : ''} onClick={() => setWho('coder')}>
                        <ClaudeBuddy size={18} working={coderBusy} />
                        Claude Code
                      </button>
                    )}
                  </>
                )
              })()}
            </span>
            <span className="guest-bar-acts">
              {chat.guest && !chat.coder?.on && workflow.current?.id !== chat.guest.workflowId && (
                <button className="btn small" onClick={() => workflow.open(chat.guest!.workflowId)}>
                  Open diagram
                </button>
              )}
              {chat.coder?.on ? (
                <button className="who-x" title="Remove Claude Code from this chat (its log and the folder stay)" aria-label="Remove Claude Code from this chat" onClick={() => void dismissCoder()} disabled={coderBusy}>
                  ×
                </button>
              ) : (
                chat.guest &&
                !chat.guest.away && (
                  <button className="who-x" title="Remove the Workflow mapper from this chat (the diagram stays)" aria-label="Remove the Workflow mapper from this chat" onClick={() => void dismissGuest()} disabled={!!pending}>
                    ×
                  </button>
                )
              )}
            </span>
          </div>
        )}
        {coderJoin && (
          <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && setCoderJoin(null)}>
            <div className="modal coder-join">
              <ClaudeBuddy size={40} />
              <h2>Bring in Claude Code</h2>
              <div className="coder-join-folder">
                <FolderPicker folder={coderJoin.folder} onPick={(f) => setCoderJoin({ ...coderJoin, folder: f, isNew: false })} />
              </div>
              <div className="modal-actions">
                <button className="btn small" onClick={() => setCoderJoin(null)}>
                  Cancel
                </button>
                <button className="btn small primary" disabled={!coderJoin.folder} onClick={() => void joinCoder(coderJoin.folder, coderJoin.isNew, coderJoin.first)}>
                  {coderJoin.isNew ? 'Make the folder and join' : 'Join'}
                </button>
              </div>
            </div>
          </div>
        )}
        {mention && (
          <div className="mention-pop" role="listbox" aria-label="Tag a member">
            {mention.map((r) => (
              <button
                key={r.id}
                role="option"
                aria-selected={false}
                onMouseDown={(e) => {
                  e.preventDefault()
                  setDraft((d) => d.replace(/@([^@\n]*)$/, `@${r.name} `))
                  setTimeout(() => paneRef.current?.querySelector<HTMLTextAreaElement>('.composer textarea')?.focus(), 0)
                }}
              >
                <RoleBot identity={r.identity} replies={r.replies} size={20} />
                <b>{r.name}</b>
                <span>{r.engine === 'claude' ? 'Claude Code' : r.tagline}</span>
              </button>
            ))}
          </div>
        )}
        {chat?.projectId && (
          <Suspense fallback={null}>
            <AskedTools projectId={chat.projectId} chatId={chat.id} rev={toolsRev} />
          </Suspense>
        )}
        <Composer
          draftBox={draftBox}
          attachments={attachments}
          setAttachments={setAttachments}
          leadSlot={isClaude ? <span className="lead-gap" /> : undefined}
          pending={isClaude ? ccBusy : !!pending || teamBusy}
          ready={isClaude ? true : !!p.model}
          placeholder={
            toSide && p.beside
              ? `What should go to the ${sideName(p.beside.kind)} chat? This chat writes it up and sends it`
              : isClaude
              ? ccBusy
                ? 'Claude Code is working…'
                : handOff
                  ? handOff.kind === 'side'
                    ? 'Say what Claude Code should do with it (optional), then send'
                    : 'Add what Claude Code should do with it (optional)'
                  : cc?.folder
                  ? `Tell Claude Code what to do in ${folderName(cc.folder)}`
                  : 'Select a folder below first'
              : handOff
                ? 'Say what to do with it (optional), then send'
                : p.model
                ? team
                  ? team.mode === 'tag'
                    ? 'Message the group (@ to tag someone)'
                    : 'Message the team'
                  : chat?.board?.on && !chat.guest
                    ? 'Dump anything: each idea goes on the board'
                  : chat?.guest
                    ? chat.guest.away
                      ? `Ask ${role ? role.name : 'Plotter'} anything (it sees the mapping too)`
                      : 'Message the Workflow mapper (it sees everything discussed)'
                    : `Ask ${role ? role.name : 'Plotter'} anything`
                : p.modelError
                  ? 'Plotter could not load its model'
                  : 'Loading…'
          }
          onSend={() => (isClaude ? void sendClaude() : void sendMessage().catch(() => undefined))}
          onStop={stop}
          onVoice={() => setVoice(true)}
          onError={toast}
          research={research}
          setResearch={setResearch}
          modes={modes}
          setModes={setModes}
          projects={p.projects}
          onStartInProject={isClaude ? undefined : (id) => void startInProject(id)}
          onClaudeCode={isClaude || !CLAUDE_CODE || team ? undefined : () => void callCoder(draftBox.get().trim() || undefined)}
          onWorkflow={isClaude || team || p.bubble || chat?.guest || !feats.mapper ? undefined : () => void callIn(draftBox.get().trim() || undefined).then(() => setDraft(''))}
          onBrainstorm={isClaude || team || p.bubble || chat?.board?.on ? undefined : () => void startBrainstorm()}
          variant={isClaude ? 'claude' : 'chatgpt'}
          suggestion={handOff ? undefined : suggestion}
          topSlot={
            handOff ? (
              <HandOffCard from={handOff} onRemove={() => setHandOff(null)} />
            ) : pointed ? (
              <PointedChip steps={pointed.steps.map((x) => (x.num !== undefined ? `${x.num}. ${x.label}` : x.label))} copy={pointed.copyName} onRemove={() => setPointed(pointed.workflowId, null)} />
            ) : undefined
          }
          canSendEmpty={!!handOff}
        />
        <div className="composer-below">
          {isClaude ? (
            <FolderPicker folder={cc?.folder ?? ''} onPick={(folder) => setCc({ folder })} autoOpen={!chat && !!cc && !cc.folder} />
          ) : !p.planUsage ? (
            <button className="link plan-warn" onClick={() => void api.plan.open('chatgpt')} title="Plotter can’t use your ChatGPT plan until you allow it at sign-in">
              Plan usage not granted
            </button>
          ) : (
            <span />
          )}
          {p.beside && (
            <button
              className={`to-side-btn ${toSide ? 'on' : ''} ${p.beside.kind}`}
              title={toSide ? 'Back to talking to this chat' : `Send your next message to the ${sideName(p.beside.kind)} chat beside. This chat adds the context it needs.`}
              onClick={() => setToSide(!toSide)}
              aria-pressed={toSide}
            >
              {p.side === 'right' && <Arrow dir="left" />}
              {toSide ? `To ${sideName(p.beside.kind)}` : sideName(p.beside.kind)}
              {p.side === 'left' && <Arrow dir="right" />}
            </button>
          )}
          {isClaude ? (
            <EffortMenu title="Effort" efforts={CLAUDE_EFFORTS} effort={cc?.effort ?? 'auto'} setEffort={(effort) => setCc({ effort })} ran={(cc?.effort ?? 'auto') === 'auto' ? ccRan : undefined} />
          ) : chat?.coder?.on ? (
            // talking to Claude Code: its effort, the one its turns are sent with
            <EffortMenu title="Claude Code’s effort" efforts={CLAUDE_EFFORTS} effort={chat.coder.effort ?? 'auto'} setEffort={setCoderEffort} ran={(chat.coder.effort ?? 'auto') === 'auto' ? ccRan : undefined} />
          ) : (
            <EffortMenu efforts={p.model?.efforts ?? []} effort={p.effort} setEffort={p.setEffort} />
          )}
          <PlanMeter who={planWho} />
        </div>
      </div>
      {boardShown && chat && featureSlot && createPortal(
        <Suspense fallback={<aside className="board" />}>
          <BoardPanel
            board={chat.board ?? { notes: [], on: false }}
            fresh={freshNotes}
            onChange={setBoard}
            onJump={jumpTo}
            tab={brainTab}
            onTab={setBrainTab}
            research={{
              count: researchBoard?.refs.length ?? 0,
              view: researchBoard ? (
                <Suspense fallback={<div className="research" />}>
                  <ResearchPanel research={researchBoard} />
                </Suspense>
              ) : (
                <div className="build-empty">
                  <span className="build-empty-icon">
                    <ResearchIcon />
                  </span>
                  <b>Research</b>
                  <button className="build-next" disabled={!!pending} onClick={() => askBuild(BUILD_ASK.research)}>
                    {pending ? 'Working…' : 'Research it'}
                  </button>
                </div>
              )
            }}
            next={
              flowIds[0]
                ? { label: 'Open the map', onAct: () => showBuild('flow') }
                : brainTab === 'research' && researchBoard && (researchPicked || Object.values(researchBoard.why).some((x) => x?.length))
                  ? { label: researchPicked ? 'Map a flow from the ideas picked' : 'Map a flow from this', onAct: () => askBuild(BUILD_ASK.fromResearch), busy: !!pending }
                  : brainTab === 'notes' && (chat.board?.notes.length ?? 0) >= 3
                    ? { label: 'Map a flow from this', onAct: () => askBuild(BUILD_ASK.flow(true)), busy: !!pending }
                    : undefined
            }
          />
        </Suspense>,
        featureSlot
      )}
      {buildShown && buildStep && featureSlot && createPortal(
        <BuildPanel
          step={buildStep}
          onStep={setBuildStep}
          hasNotes={!!chat?.board?.notes.length}
          hasPicks={researchPicked}
          flowId={flowIds[0] ?? null}
          protoId={protoIds[0] ?? null}
          onAsk={askBuild}
          onBlankPrototype={() => void blankPrototype()}
          busy={!!pending}
          full={buildFull}
          onFull={setBuildFull}
          toast={toast}
          sample={sample}
          {...(!isClaude && !team && CLAUDE_CODE ? { onBuildReal: () => void callCoder(BUILD_ASK.real) } : {})}
        />,
        featureSlot
      )}

      {voice && (
        <VoiceMode
          ask={ask}
          onClose={() => {
            setVoice(false)
            stop()
          }}
        />
      )}
    </main>
    </KitScope.Provider>
  )
}
