import type { DecidedItem, Decision } from './decisions'
import type { IdeaBecomes, ItemSource, JoinRecord, KeepKind } from './kinds'
import type { Board } from './board'
import type { ProjectScope, ScopeTag } from './scope'
import type { Device, Prototype, ProtoVersions, SetUpResult } from './prototype'
import type { IdeaPick, Reference, Research } from './research'
import type { Flow, FlowVersions } from './flow'
import type { Asset, AssetDraft, AssetKind, MakeStatus, SoundOn } from './assets'
/** What the window and the main process say to each other. */

import type { FollowChange, FollowRun, ProofRules, Route, WorkflowCheck, WayActs, WayPiece, Workflow, WorkflowEdit, WorkflowOp, WorkflowSummary } from './workflow'

export type Role = 'user' | 'assistant'

/** A photo or file attached to a user message, kept inline. */
export interface Attachment {
  id: string
  /** image/pdf go to the model as files; text, sheet and doc go as text (sheet/doc converted on this PC). */
  kind: 'image' | 'pdf' | 'text' | 'sheet' | 'doc'
  name: string
  mime: string
  size: number
  /** data:<mime>;base64,... for image and pdf; readable text for text, sheet and doc. */
  data: string
  /** The original file as a data URL (sheet, doc, csv…), so Python can open it. */
  raw?: string
  /** Spreadsheets: every sheet as CSV (Python reads them as /data/<file>__<sheet>.csv). */
  sheets?: { name: string; csv: string }[]
}

/** Something Plotter did with one of its own tools while answering (shown in the reply as a card). */
/** A research, a flow or a prototype a chat made, as a project lists it (screens: a research's references). */
export interface BuildItem {
  kind: 'research' | 'flow' | 'prototype'
  id: string
  title: string
  chatId?: string
  projectId?: string
  screens: number
  updatedAt: number
}

export interface ToolRun {
  id: string
  kind: 'python' | 'memory' | 'connector' | 'market' | 'side' | 'image' | 'kit' | 'skill' | 'page' | 'workflow' | 'todo' | 'prototype' | 'flow' | 'recipe' | 'sample' | 'research' | 'plan'
  /** One line, e.g. "Ran Python", "Saved to memory", "Searched Gmail". */
  title: string
  /** Python: the code; connector: the request. */
  code?: string
  /** Text the tool produced (stdout, result, list…). */
  output?: string
  error?: string
  /** Python: PNG figures as data URLs. */
  figures?: string[]
  /** Workflow: the chat's mapper moved from its new, empty workflow to an existing tree (the empty one is gone). */
  switch?: { from: string; to: string }
  /** A build plan the coding AI proposed: its workflow (one step per line) and the steps' names. */
  plan?: { workflowId: string; steps: string[] }
}

/** A chat's playable sample: one page of HTML shown in the Build panel's Screens (main/sample.ts). */
export interface Sample {
  chatId: string
  title: string
  html: string
  updatedAt: number
}

/** A picture of the pane's page in the dev browser mode (the pane cannot hold pages there; main draws it off screen). */
/** The dev browser mode's page off screen: laid out at the pane's size (in points, within bounds) at full size, as an
 * ordinary browser would, and drawn at its screen's pixels per point (scale), so it is sharp on a scaled screen. */
export interface MirrorBox { width: number; height: number; scale: number }
/** The smallest a page is laid out at: as wide as the narrowest phones sites are made for (narrower, they spill out
 *  sideways), and a short screen's height. */
const MIRROR_MIN_WIDTH = 360
const MIRROR_MIN_HEIGHT = 320
export const mirrorBox = (width: number, height: number, scale: number): MirrorBox => ({
  width: Math.max(MIRROR_MIN_WIDTH, Math.min(1600, Math.round(width) || 560)),
  height: Math.max(MIRROR_MIN_HEIGHT, Math.min(1600, Math.round(height) || 800)),
  scale: Math.max(1, Math.min(3, scale || 1))
})
/**
 * The size a pane asks its page to be laid out at: its own, or, when the pane is narrower or shorter than a page can
 * be, that size grown evenly until it fits (zoom: how much bigger), so its picture shrinks to fill the pane whole,
 * never cropped at its right or bottom.
 */
export function mirrorLayout(width: number, height: number): { width: number; height: number; zoom: number } {
  const zoom = width > 0 && height > 0 ? Math.max(1, MIRROR_MIN_WIDTH / width, MIRROR_MIN_HEIGHT / height) : 1
  return { width: Math.round(width * zoom), height: Math.round(height * zoom), zoom }
}
const MIRROR_PICTURE_WIDTH = 1800
/** The size of its pictures: its pixels, at most MIRROR_PICTURE_WIDTH wide. */
export function mirrorPicture(b: MirrorBox): { width: number; height: number } {
  const width = Math.round(b.width * b.scale)
  const height = Math.round(b.height * b.scale)
  return width <= MIRROR_PICTURE_WIDTH ? { width, height } : { width: MIRROR_PICTURE_WIDTH, height: Math.round((height * MIRROR_PICTURE_WIDTH) / width) }
}
/** The dev browser mode: the window event fired when the dev bridge connects again (main restarted), so the pane says
 *  its size again and opens its page anew. */
export const MIRROR_BRIDGE_BACK = 'plotter-bridge-back'
/** A shell in the terminal panel (one per tab). */
export interface TerminalSession {
  id: string
  /** The tab's name: its folder's. */
  title: string
  /** The folder it started in. */
  cwd: string
  /** Its size in characters when handed over: the window draws it at this size until it fits it to its box, since a
   * shell's output only lines up in a screen of its own width (ConPTY leaves long lines to wrap at its edge). */
  cols: number
  rows: number
  /** On Windows: the pseudo-terminal is ConPTY on this build (xterm.js handles its screen to match). */
  windowsPty?: { backend: 'conpty'; buildNumber: number }
}

export interface BrowserMirror {
  image: string
  url: string
  title: string
  /** A chat just opened it. */
  opened: boolean
  loading: boolean
  back: boolean
  forward: boolean
}

/** What the user does in the dev browser mode's pane, done on the page drawn off screen. */
export type MirrorInput =
  | { kind: 'move'; x: number; y: number }
  | { kind: 'wheel'; x: number; y: number; dx: number; dy: number }
  | { kind: 'click'; x: number; y: number }
  | { kind: 'key'; key: string }
  /** Typed text, with what an input method (Korean, Japanese) composed and what is pasted. */
  | { kind: 'text'; text: string }
  /** ifNone: only when main has no page yet (it restarted), so a view coming back never reloads a page that is there */
  | { kind: 'go'; url: string; ifNone?: boolean }
  | { kind: 'nav'; to: 'back' | 'forward' | 'reload' }
  /** A view is showing the page's pictures (its pane open and on screen), or stopped; id '' with on false: every view
   * went away (the dev bridge lost its last client). Nobody watching, the page rests (muted, paused, not drawn). */
  | { kind: 'watch'; id: string; on: boolean }

export interface ChatMessage {
  id: string
  role: Role
  text: string
  attachments?: Attachment[]
  /** How long the model worked before the first words appeared. */
  thoughtMs?: number
  /** Web pages a reply cited (web search). */
  sources?: { url: string; title: string }[]
  /** What the reply took from the model service (its calls' tokens), shown on hover. */
  usage?: ReplyUsage
  /** Tool runs shown in the reply at [[tool:<id>]] markers. */
  toolRuns?: ToolRun[]
  /** The message was sent in deep research mode. */
  research?: boolean
  /** Set when a reply stopped early: the user stopped it, or it failed. */
  error?: string
  /** A reply still being written (it is saved as it goes). Still set once it is no longer running: it was cut off. */
  partial?: boolean
  /** A Claude Code reply: its live steps and state (text holds its final answer). */
  cc?: ClaudeCodeTurn
  /** A ChatGPT reply handed to Claude Code with this message (shown as a card; sent along as context). */
  from?: HandOff
  /** The user meant this message for the chat beside (the "→" toggle): this chat writes it up and sends it there. */
  toSide?: boolean
  /** What the user picked in the + menu for this message (shown as chips on it). */
  modes?: MessageModes
  /** In a team chat: the role that wrote this reply, and who it was speaking to (a member's name, or "you"). */
  speaker?: string
  speakerTo?: string
  /** Sent with this message but not shown: what changed in the chat's workflow since its mapper last looked. */
  context?: string
  /** Steps the user pointed at in the chat's workflow diagram when sending (shown as a chip; their details go in context). */
  pointed?: { copy: string; steps: string[] }
  /** A reply offered to call in a guest role (shown as a button under it). */
  offer?: { guest: 'workflow'; why: string }
  /** A reply talking a source through (learning from it): a button under it asks for the takeaway cards. */
  offerTakeaways?: boolean
  /**
   * A line in the chat, not a message: a guest joined or left; a mapper session was started from this chat
   * (session, with its chat id and title), or this session was started from a chat (started, with that chat's).
   */
  event?: { guest: 'workflow' | 'claude'; kind: 'joined' | 'left' | 'started' | 'session'; chatId?: string; title?: string }
  /** A Claude Code reply in a Plotter chat: the chat that keeps its steps (its log). */
  log?: { chatId: string }
  /** A Claude Code reply that could not finish the step it was given: why, and what would unblock it. */
  blocked?: string
  /** It waits on something only the user can do (an install, a key): no try is spent sending it back. */
  blockedOn?: 'you'
  /** A build step's brief Plotter wrote for Claude Code (not the user's words): shown as a line naming the step, the brief on hover. */
  step?: { n: number; of: number; label: string; again?: boolean; playable?: boolean }
  /** A Claude Code reply in a Plotter chat with Auto effort: the effort it ran at, and why. */
  effort?: { effort: string; why: string }
  at: number
}

/** A reply (or a project brief) handed from a ChatGPT chat to Claude Code. */
export interface HandOff {
  /** The title of the chat it came from. */
  chat: string
  /** The reply's full text, or the brief (Markdown, visuals included). */
  text: string
  /** brief: a project brief made from a whole chat (older chats, from the retired Create project). side: sent by the chat beside it.
   *  chat: the Plotter chat Claude Code was called into, what was said there since its last turn (its log shows the user's own words, this folded). */
  kind?: 'reply' | 'brief' | 'side' | 'chat'
  /** For side: which kind of chat sent it. */
  sender?: ChatKind
  /** For chat: how many messages it holds. */
  count?: number
}

export interface Chat {
  id: string
  title: string
  /** True once the model has named the chat. */
  titled?: boolean
  model: string
  messages: ChatMessage[]
  createdAt: number
  updatedAt: number
  /** Kept at the top of the chat list. */
  pinned?: boolean
  /** Hidden from Recent; listed under Archived. */
  archived?: boolean
  /** chatgpt (default): Plotter's own chat. claude: a Claude Code session in a project folder. */
  kind?: ChatKind
  /** For a Claude Code chat: where it works, what it may do, and the session it continues. */
  cc?: ClaudeChatConfig
  /** The project it belongs to (its chats share the project's Decided list). */
  projectId?: string
  /** The role it talks as (a ChatGPT chat with a job, its own tools and its own look). */
  roleId?: string
  /** A team chat: several roles working on one purpose, talking to each other to get it done. */
  team?: TeamSetup
  /** A guest role in this one-on-one chat (it answers until dismissed), and the workflow it works on. */
  guest?: ChatGuest
  /** The chat's workflows (kept after the mapper is dismissed). */
  workflows?: string[]
  /** The workflow this chat is following while doing the work (its run keeps where it is). */
  follow?: { workflowId: string; copyId: string; runId: string }
  /** A chat started from a Lab suggestion's Build: the idea it builds (its plan and tools come with each reply). */
  build?: string
  /** What was decided in it (shown beside it; the reply notes them, the user edits them). */
  decisions?: Decision[]
  /** Its brainstorm board: the user's brain dump as clustered notes (captured while on). */
  board?: Board
  /** The chat this one was started from (a Workflow mapper session nests under it in the list). */
  parentId?: string
  /** Claude Code working in this chat: its replies come here, its steps go to its log chat (nested under this one). */
  coder?: ChatCoder
  /** The track build shown in this chat (its tracks' chats nest under it). */
  tracks?: string
  /** A followed step waits for the user: what it needs (written by the main process, kept over window saves). */
  needsYou?: string
}

/** Claude Code as a member of a Plotter chat. */
export interface ChatCoder {
  /** Its log: a Claude Code chat (in the folder it works in) holding every step of every turn. */
  chatId: string
  /** The folder it builds in. */
  folder: string
  joinedAt: number
  /** It answers the next message (the "Talking to" switch). */
  on?: boolean
  /** Its effort, shown and set under the message box while it is talked to, and sent with each of its turns. */
  effort?: string
}

/** What a team chat is for, and which roles are in it. */
export interface ChatGuest {
  id: 'workflow'
  workflowId: string
  /** The workflow version the guest last knew (it is told only what changed since). */
  seen: number
  joinedAt: number
  /** The chat was started for it (named after its workflow). */
  own?: boolean
  /** The user switched to Plotter: the chat's own assistant answers until they switch back (both read the whole chat). */
  away?: boolean
}

export interface TeamSetup {
  purpose: string
  members: string[]
  /**
   * tag: only the members a message tags answer (an untagged message goes to whoever it is for); auto: the
   * members take turns, a facilitator picking who speaks next (team chats made before tag mode work this way).
   */
  mode?: 'tag' | 'auto'
  /** Where Claude Code members work (a group with one needs a folder). */
  folder?: string
  /** The company it belongs to (unset: the first company). */
  companyId?: string
  /** What Claude Code members may do there: edit files, or only read and answer. */
  ccMode?: ClaudeCodeMode
}

/** Who answers a group message that tags nobody. */
export interface TeamRoute {
  answer: string[]
  why?: string
}

/** A member who did not take part in a round but may be needed: their part is affected, or they could add something. */
export interface TeamAlso {
  roleId: string
  why: string
  /** needed: their work is affected or a check they own is due; maybe: they could add something (shown folded). */
  level: 'needed' | 'maybe'
}

/** Who speaks next in a team chat (from the facilitator), or that the team is done for now. */
export interface TeamTurn {
  /** The member's role id, or null when the work is done or needs the user. */
  speaker: string | null
  /** Who they speak to: a member's name, or "you". */
  to?: string
  /** What they should do now, in a line. */
  note?: string
  /** When done: why it stopped (finished, or a question for the user). */
  done?: string
}

/** Settings › Images: which image model, and how good by default. */
/** A piece a reply made that the kit does not have (a <kit-new> in a ui block), offered to the user to add. */
export interface KitPieceOffer {
  name: string
  /** Self-contained HTML with its <style> (kit tags inside already filled in). */
  code: string
  useWhen?: string
  /** An alternative to this kit component (otherwise new). */
  of?: string
  /** Kit components it is built from. */
  uses?: string[]
}

export interface ImageOptions {
  model: string
  quality: 'low' | 'medium' | 'high'
}

/** Who makes the pictures, each with its own API key: 'openai', 'google', or the id of a provider the user added. */
export type ImageProvider = string

/** A provider the user added: any service with an OpenAI-compatible image API (e.g. one that hosts FLUX). */
export interface CustomImageProvider {
  id: string
  name: string
  /** The API's address, e.g. https://api.together.xyz/v1 (pictures come from <baseUrl>/images/generations). */
  baseUrl: string
  /** The model, as the provider writes it. */
  model: string
  /** Where to get a key (optional). */
  keyUrl?: string
}

/** A provider to pick: its name, where to make a key, what a key looks like, and its site (for its logo). */
export interface ImageProviderInfo {
  id: ImageProvider
  name: string
  keyUrl: string
  placeholder: string
  site: string
  /** Set for a provider the user added. */
  custom?: CustomImageProvider
}

/** What a tag says about a model, which sets its colour: how good, how fast, how cheap, how big, what else it can do. */
export type ModelTagTone = 'quality' | 'speed' | 'price' | 'size' | 'feature' | 'new'

/** An image model to choose from, with tags for what sets it apart. */
export interface ImageModelInfo {
  id: string
  provider: ImageProvider
  label: string
  tags: { text: string; tone: ModelTagTone }[]
  /** Plotter's pick within its provider (selected by default). */
  recommended?: boolean
}

export interface ImageKeyStatus {
  /** The chosen model's provider has a key saved (pictures from the image model are possible). */
  set: boolean
  /** Set up and switched on in the Market: chats can make pictures with the image model. */
  on: boolean
  /** The chosen provider's key, its last characters, to recognise it. */
  hint?: string
  /** Each provider's saved key, its last characters (missing: no key). */
  keys: Record<ImageProvider, string>
  /** When each provider's own model list was last checked (ms; missing: not yet, so its known models are shown). */
  checked: Record<ImageProvider, number>
  /** The providers to pick from, the recommended one first, then the user's own. */
  providers: ImageProviderInfo[]
  options: ImageOptions
  /** The image models to choose from, the recommended provider first (empty when this build has no image model). */
  models: ImageModelInfo[]
  /** The quality Plotter recommends. */
  recommendedQuality: ImageOptions['quality']
}

/** A connector or Market tool picked in the + menu ("$gmail"): the reply should use it. */
export interface ToolPick {
  id: string
  name: string
  kind: 'connector' | 'market'
  icon?: string
}

/** The + menu's choices for one message. */
export interface MessageModes {
  /** Image generation: the reply makes a picture. */
  image?: boolean
  /** Web search: the reply searches the web first. */
  search?: boolean
  tools?: ToolPick[]
}

/** Where a library item lives: a chat's message, and which file or picture in it. */
export interface LibraryRef {
  chatId: string
  messageId: string
  /** attachment: a file the user sent. figure: a picture in a reply (drawn, made, or from a tool). cc: a picture in a Claude Code reply. */
  source: 'attachment' | 'figure' | 'cc'
  index: number
}

/** A file or picture from any chat, to attach again ("Import from library"). */
export interface LibraryItem {
  ref: LibraryRef
  name: string
  kind: Attachment['kind']
  /** A small preview (pictures only). */
  thumb?: string
  size?: number
  chatTitle: string
  at: number
}

/** A group of chats (ChatGPT and Claude Code) that share one Decided list of what the project settled. */
export interface Project {
  id: string
  name: string
  /** What the project decided: one list every chat in it shares (the Decided panel, its page's Decided tab). */
  decisions?: Decision[]
  /** The design kit its chats build with (otherwise the default kit). */
  kitId?: string
  /** The brand its chats build with: a brand's id, 'none' (each app picks its own look), or unset (the default brand). */
  brandId?: string
  /** Roles working in this project, each a generic role with this project's own tool picks and notes. */
  roles?: RoleDeployment[]
  /** The company it belongs to (unset: the first company, as before there could be several). */
  companyId?: string
  /** The Recruiter's suggested team for this project (made when the project is made, or asked again). */
  recruit?: RecruitSuggestion
  /** What it is (chosen by the user; unset: guessed from its files and name), so its rules fit it. */
  kinds?: ProjectKind[]
  /** Changes to the tools picked for it by its kinds (from those set up in the Market): added by the user or asked for by Claude Code, or taken out. */
  tools?: ToolChanges
  /** Which version of a kit rule it builds with, per topic (topicKey → rule id); a topic with no pick: the builder picks by the case. */
  rulePicks?: Record<string, string>
  /** The workflow it follows as Plotter's way (unset: the way its kinds pick). */
  way?: string
  /** The user's word on steps of its way (by step id): skipped, done by hand, done another way. */
  wayMarks?: Record<string, WayMark>
  /** Who it is for, whether money moves, what it keeps: rules out the guidelines and release checks it does not need. */
  scope?: ProjectScope
  /** The user's word on its release checks: the ones they confirmed (by check id, when), and risks they accepted with why. */
  release?: { confirmed?: Record<string, number>; risks?: Record<string, { why: string; at: number }> }
  createdAt: number
  updatedAt: number
}

/** What a release check is about, in the order that matters most: legal and security first, after-sales last. */
export type ReleaseGroup = 'legal' | 'security' | 'money' | 'onboarding' | 'looks' | 'ease' | 'works' | 'support'
/** A check a program makes: the project's release-check script (secrets, paid APIs in what ships, privacy, audit) or Plotter itself. */
export type ReleaseRun = 'secrets' | 'paid-hosts' | 'privacy' | 'audit' | 'licences' | 'finish' | 'budget' | 'guards'

/** One thing that must hold before people get the app: the line the builder follows, and how it is checked. */
export interface ReleaseCheck {
  id: string
  group: ReleaseGroup
  /** A few words on its row. */
  name: string
  /** The line the builder follows (the release skill). */
  text: string
  /** A program checks it (free, run by Plotter), the AI reviewer by using the app, or the user says it holds. */
  how: 'program' | 'review' | 'you'
  run?: ReleaseRun
  appliesTo?: ProjectKind[]
  /** The scope it is for (unset: every project). */
  scope?: ScopeTag[]
}

/** What a program check found the last time it ran, and the print of what it read. */
export interface ReleaseResult {
  state: 'pass' | 'fail' | 'unknown'
  said: string
  where?: string[]
  at: number
}

/** Where one check stands: passed, holding the release, only warning, not run yet, or a risk the user accepted. */
export interface ReleaseItem {
  check: ReleaseCheck
  state: 'pass' | 'held' | 'warns' | 'not-run' | 'risk'
  said?: string
  where?: string[]
  at?: number
  risk?: { why: string; at: number }
}

/** A project's release checks in order, the ones its scope rules out, and how many hold the release. */
export interface ReleaseStanding {
  groups: { group: ReleaseGroup; name: string; holds: boolean; items: ReleaseItem[] }[]
  ruledOut: ReleaseCheck[]
  held: number
  /** No project folder yet: program checks have nothing to read. */
  noFolder?: boolean
}

/** The user's word on a step of a project's way: it is passed without its made thing, and why. */
export interface WayMark {
  as: 'skipped' | 'byHand' | 'other'
  note?: string
  at: number
}

/** A step of a project's way as it stands: done (its made thing is there), marked by the user, the one now, or open. */
export interface WayStep {
  id: string
  label: string
  state: 'done' | 'marked' | 'now' | 'open'
  mark?: WayMark
  /** What showed it done, in a few words ("Pocket Catnap flow, 9 screens"). */
  by?: string
  ask?: string
  piece?: WayPiece
  tool?: string
  /** How Plotter acts on it (unset: offers). */
  acts?: WayActs
  /** Who works it: Claude Code, you, or Plotter. */
  who?: 'coder' | 'you' | 'plotter'
  /** The release step: how many release checks hold it. */
  held?: number
}

/** Where a project stands on its way, read from what it holds with no model call. */
export interface ProjectWay {
  workflowId: string
  title: string
  steps: WayStep[]
  /** The step now (the first open one after the furthest done or marked), and the one after it. */
  now?: string
  next?: string
}

/** A project's changes to its automatic tool set (tool ids from the Market's making tools). */
export interface ToolChanges {
  add: string[]
  remove: string[]
  /** the tools Claude Code asked for, and why (shown to the user as a card until set up or dismissed) */
  asked?: { id: string; why: string; at: number }[]
}

/** One making tool for a project: how it stands on this PC, whether the project uses it, and why. */
export interface ProjectTool extends StackPartState {
  on: boolean
  /** kind: picked by the project's kinds; added: added for it (by the user, or asked for by Claude Code) */
  why?: 'kind' | 'added'
  /** Claude Code asked for it: what for (until it is set up or the card is dismissed) */
  asked?: string
}

/** How a stack part stands on this PC. */
export interface StackPartState {
  id: string
  /** ready: usable; missing: not installed; key: needs an API key */
  state: 'ready' | 'missing' | 'key'
  /** what was found (a version, a path) or what is left */
  detail?: string
  /** the saved key's last characters */
  keyHint?: string
}

/** A game tool as the Market shows it: how it stands on this PC, and the projects that use it. */
/** A making tool found on the web for this user (private add-on): its fields, as the add-on defines them. */
export type FoundTool = { id: string; name: string; group: string } & Record<string, unknown>

export interface GameToolState extends StackPartState {
  usedIn: { id: string; name: string }[]
}

/** One thing to do, for a project or a whole company, with when and who. */
export interface Todo {
  id: string
  title: string
  notes?: string
  /** The day it is due (YYYY-MM-DD, local) and, optionally, the time (HH:MM). */
  due?: string
  time?: string
  /** Who does it: "you" or a role's id. */
  assignee?: string
  /** The project it belongs to; without one, a company-wide to-do (companyId). */
  projectId?: string
  companyId?: string
  /** When it was ticked off. */
  doneAt?: number
  /** Who added it (You, ChatGPT, a role's name) and the chat it came from. */
  by?: string
  chatId?: string
  createdAt: number
  updatedAt: number
}

/** Which to-dos: a project's, or a company's (its own and those of the projects given). */
export interface TodoFilter {
  projectId?: string
  companyId?: string
  projectIds?: string[]
}

/** The team the Recruiter suggests for a project. */
export interface RecruitSuggestion {
  at: number
  /** Still working on it. */
  pending?: boolean
  /** One line on what the project needs. */
  summary?: string
  picks: RecruitPick[]
  error?: string
}

/** One role the Recruiter suggests: one of yours to reuse, or a new one; with this project's tools and skills. */
export interface RecruitPick {
  /** One of your roles to reuse (its id), or none: a new role to create (draft). */
  roleId?: string
  name: string
  why: string
  engine: 'chatgpt' | 'claude'
  /** The tools it should use in this project (from what its job usually uses). */
  tools: RoleTool[]
  /** Specific skills or know-how it needs for this project that it does not have (become its notes, and ideas for the role). */
  skills: string[]
  /** Of the role's own skills and Market tools, the ones this project needs (by id). */
  useSkills?: string[]
  useTools?: string[]
  /** For a new role: what to create. */
  draft?: RoleDraft
  /** Added to the project. */
  added?: boolean
}

/** A generic role put to work in one project: the tools this project picked (from the role's usual ones) and how it works here. */
export interface RoleDeployment {
  roleId: string
  tools: RoleTool[]
  /** Which of the role's own skills and Market tools it uses here (by id); unset: all of them. */
  skillIds?: string[]
  marketIds?: string[]
  /** What is different in this project (tone, audience, conventions…), added to the role's instructions here. */
  notes?: string
}

/**
 * A design kit: your design theme, kept once and reused in every app you build. Rules are your design
 * principles; components are reusable pieces (a close button…), each with the situation it is for.
 */
export interface Kit {
  id: string
  name: string
  description?: string
  /** Design tokens, as CSS custom properties without the leading -- (accent: #e8590c). */
  tokens: Record<string, string>
  rules: KitRule[]
  components: KitComponent[]
  /** Sets of components added once from Plotter itself (so they are not added again after you delete them). */
  imported?: string[]
  createdAt: number
  updatedAt: number
  /** How many changes the kit has had (its version), counted since versions were kept. */
  version?: number
  /** Set when this is a project's own copy of the kit (its id is "<kit id>~<project id>"). */
  scope?: KitScope
}

/**
 * A project's own copy of a kit: it starts as the kit, and nothing the kit later changes reaches it until the
 * project takes that change (each one apart, so a project can take one and skip another). What the project changes
 * stays in the project until it is offered to the kit.
 */
export interface KitScope {
  projectId: string
  projectName: string
  kitId: string
  kitName: string
  /** The kit's version now. */
  version: number
  /** The project's own changes, and the kit's changes it has not decided on yet. */
  own: number
  waiting: number
}

export type KitItemKind = 'component' | 'rule' | 'tokens'

/** One change to a kit: one component, rule or the tokens, before and after. */
export interface KitChangeView {
  id: string
  /** The kit's version this change made. */
  n: number
  at: number
  by: string
  kind: KitItemKind
  /** Which piece: c:<component id>, r:<rule id> or t (the tokens). */
  key: string
  name: string
  why?: string
  /** Offered from a project (its id and name). */
  fromProject?: string
  fromProjectName?: string
  added?: boolean
  removed?: boolean
}

/** A kit change a project has not taken: clean (nothing of its own there), mergeable (its own change and this one touch different parts) or a conflict. */
export interface KitUpdate extends KitChangeView {
  state: 'clean' | 'mergeable' | 'conflict'
  skipped?: boolean
  /** How often this project's chats used the piece. */
  usedHere: number
}

/** A change a project made to its copy of the kit (not in the kit yet). */
export interface KitOwnChange {
  key: string
  kind: KitItemKind
  name: string
  why?: string
  at: number
  by: string
  added?: boolean
  removed?: boolean
}

export interface ProjectKitState {
  projectId: string
  kitId: string
  kitName: string
  /** The id to open the project's copy with (kits.get, saveComponent… on it change only this project). */
  scopedId: string
  version: number
  updates: KitUpdate[]
  own: KitOwnChange[]
}

/** One piece three ways, as text: the kit before a change, after it, this project's, and a merge of the two when one could be made. */
export interface KitCompare {
  kind: KitItemKind
  name: string
  before: string
  after: string
  mine: string
  merged?: string
}

/**
 * A brand: one app's identity (its colours, type, logo, imagery and voice), kept apart from the design kit,
 * whose rules hold for every app. A project picks its brand as it picks its kit.
 */
export interface Brand {
  id: string
  name: string
  description?: string
  /** Colours and fonts, as CSS custom properties without the leading -- (accent: #e8590c). */
  tokens: Record<string, string>
  rules: KitRule[]
  createdAt: number
  updatedAt: number
}

export interface BrandSummary {
  id: string
  name: string
  description?: string
  rules: number
  /** Its colour tokens, for swatches. */
  colours: string[]
  isDefault: boolean
}

export type BrandPatch = { name?: string; description?: string; tokens?: Record<string, string> }

/** A performance budget: how fast something must be, and how to measure it ("A click answers": "within 100 ms"). */
export interface PerfBudget {
  id: string
  name: string
  limit: string
  measure?: string
  why?: string
  /** Who saved it last (You, Plotter, ChatGPT, Claude Code): an AI's newer version joins one you did not change. */
  by?: string
}

/** A reusable piece of code that keeps an app fast (a lazy page, a virtual list), with when to use it. */
export interface PerfPattern {
  id: string
  name: string
  category: string
  useWhen: string
  /** Markdown: the code in a fenced block, then how to adapt it. */
  code: string
  by?: string
  updatedAt?: number
}

/** The performance kit: for every app, how fast it must be (budgets), how (rules) and code to reuse (patterns). */
export interface PerfKit {
  budgets: PerfBudget[]
  rules: KitRule[]
  patterns: PerfPattern[]
  /** Plotter's practices already delivered (perf-N), so what the user removed is not added again. */
  imported?: string[]
  createdAt: number
  updatedAt: number
}

/**
 * The parts library: what earlier projects proved, so a new one starts from working code. A starter is a small app
 * that already runs (one per type of project: its files, commands and checks); a part is a proven module with its
 * test. Each works only within its stack.
 */
export interface Part {
  id: string
  kind: 'starter' | 'part'
  name: string
  /** what it is built with: "Electron + React + Vite" */
  stack: string
  appliesTo: ProjectKind[]
  /** when to reach for it, a few words */
  useWhen: string
  /** what it does and how to wire it in */
  about: string
  /** its files, as paths inside the project they are copied into */
  files: string[]
  /** the file that tests it, or the command (a starter: "npm test") */
  test?: string
  /** names of the performance kit's patterns it implements */
  implements?: string[]
  /** offered to a project only where one of these holds (a payment part: paid), never on a guess */
  scope?: ScopeTag[]
  /** offered only where the project ships through this channel (its kind picks it: a desktop app, the Microsoft Store) */
  channel?: string
  /** goes up whenever its files change */
  version: number
  /** Plotter's own (kept up to date from Plotter's code) or harvested from a project */
  source: 'plotter' | 'harvested'
  from?: { projectId?: string; folder: string }
  updatedAt: number
}

/** A part copied into a project: which version, so a newer one can be offered later. */
export interface PartUse {
  partId: string
  version: number
  projectId?: string
  folder: string
  at: number
}

/** What a study looked at: a game or app on disk, a website, a video or a store page. */
export type StudyTargetKind = 'folder' | 'site' | 'video' | 'store' | 'window'

/**
 * A study: how a game, app or website is made and why it works, written up so the user can build their own. Made by
 * a chat (study_save) with the method that fits; kept in the library's Studies.
 */
export interface Study {
  id: string
  name: string
  target: { kind: StudyTargetKind; where: string }
  /** What it is made with (engine, stack, version where known). */
  madeWith: { engine?: string; stack: string[]; version?: string }
  kinds: ProjectKind[]
  /** The method skill it followed (study-game, study-website…). */
  method: string
  sections: { title: string; body: string }[]
  /** How to build your own, step by step. */
  buildPlan: { step: string; why: string }[]
  /** Parts from the library it would build on (ids). */
  parts: string[]
  sources: { url?: string; title: string; at?: number }[]
  /** The project started from it. */
  projectId?: string
  /** A played study (Claude Code played it): each moment met, as facts. */
  moments?: StudyMoment[]
  /** Working out the effects: under way, or why it failed (the moments are kept either way). */
  effectsState?: { state: 'working' | 'failed'; why?: string }
  /** A code study (Claude Code read its code): the map of what it is made of, kept as data rather than in a context. */
  code?: StudyCode
  /** The quick study's breakdown: its features and their parts, with what the user ticked and how deep to study each. */
  breakdown?: StudyBreakdown
  createdAt: number
  updatedAt: number
}

/** How thoroughly a feature is studied: 1 Glance, 2 Look, 3 Study, 4 Deep (STUDY_DEPTHS). */
export type StudyDepth = 1 | 2 | 3 | 4

/** What a part of a feature is. */
export type BreakdownPartKind = 'rules' | 'content' | 'look' | 'motion' | 'sound' | 'music' | 'ui'

/** A feature of the thing studied: a system its players meet (the battle, capture), judged rather than copied. */
export interface BreakdownFeature {
  id: string
  name: string
  /** What it is, in a line. */
  what: string
  /** What it does well, could do better, and lacks (first impressions; the deeper study firms them up). */
  well: string[]
  weak: string[]
  missing: string[]
  /** The depth the quick study suggests, the depth the user set, and how deep it has been studied so far. */
  suggested: StudyDepth
  depth: StudyDepth
  studied: StudyDepth
  /** The user wants it in their own (ticked). */
  picked: boolean
  /** Features it cannot work without (capture needs the battle): its track waits for theirs. */
  needs?: string[]
  /** The deeper study's reference standard: its moments, each judged, with what the user's own does about it. */
  standard?: StandardMoment[]
  /** Its rules' numbers that matter (damage, curves, drop rates), each measured, seen or guessed. */
  numbers?: StandardNumber[]
}

/** A number of a reference, and how it is known. */
export interface StandardNumber {
  what: string
  value: string
  how: 'measured' | 'seen' | 'guessed'
}

/** What the reference does with a moment: done well, could be better, missing (it should have had it), or not wanted. */
export type StandardVerdict = 'well' | 'better' | 'missing' | 'unwanted'

/**
 * What the user's own does about a moment: catch up to it (Follow), weigh it against a way the library keeps (Compare),
 * aim past it its own way (Improve), add its own idea (Add), or leave it out (Skip). Only Skip stays out of the feel work.
 */
export type StandardDecision = 'follow' | 'compare' | 'improve' | 'add' | 'skip'

/** One moment of a feature's reference standard: what sets it off, what changes and when, and the feeling it is for. */
export interface StandardMoment {
  id: string
  trigger: string
  /** What changes, in order, each with its time where measured. */
  changes: string[]
  /** Its targets as numbers (hit-stop 80 ms; the result 0.4 s after the last hit). */
  targets: StandardNumber[]
  /** The feeling it is for. */
  feeling: string
  verdict: StandardVerdict
  /** Set from the verdict; the user may change it (decidedBy), and a later study keeps their choice. */
  decision: StandardDecision
  decidedBy?: 'you'
  /** A kept effect whose ways do the same (what Compare weighs it against). */
  effectId?: string
  /** Our own way, for Improve or Add, in a line. */
  idea?: string
  /** Where it was seen (a video, at a second). */
  source?: { url?: string; title: string; at?: number }
}

/** A part features are made of; one that serves more than one ticked feature is shared (built once, first). */
export interface BreakdownPart {
  id: string
  name: string
  kind: BreakdownPartKind
  what: string
  /** The features it serves (their ids). */
  features: string[]
  picked: boolean
}

export interface StudyBreakdown {
  features: BreakdownFeature[]
  parts: BreakdownPart[]
}

/** A tick or a depth the user changed on a breakdown, or their decision on a moment of a feature's standard. */
export type BreakdownChange = { feature: string; picked?: boolean; depth?: StudyDepth } | { part: string; picked: boolean } | { feature: string; moment: string; decision: StandardDecision }

/**
 * Where a track stands: waiting for room or for the tracks it needs; Claude Code building it; its checks running; the
 * Overseer playing it (feel work, the whole game); being merged into the project; merged; or waiting for the user
 * (blocked, out of tries, moments set aside, or Plotter closed under it).
 */
export type TrackState = 'waiting' | 'running' | 'checking' | 'playing' | 'merging' | 'done' | 'needs'

/** How a moment of the standard came out in the Overseer's check of a feature (near: close to its targets, not there). */
export type GapResult = 'pass' | 'near' | 'fail'

/**
 * One moment of a feature's standard in its feel work: what the build does there now, the way built for it, each check's
 * score, and, when it waits for the user, why (stopped: out of tries or not rising; assets: none it can get free, with
 * the options; unsure: the Overseer could not tell whether ours beats the kept way it was compared with).
 */
export interface FeelGap {
  /** The standard moment's id (the whole game's check names its own). */
  moment: string
  trigger: string
  decision: StandardDecision
  /** What changes, in order, and the targets, as the standard says. */
  changes: string[]
  targets: StandardNumber[]
  feeling: string
  /** Our idea (Improve, Add) and the kept effect it is weighed against (Compare). */
  idea?: string
  effectId?: string
  /** What the build did there before the feel work, and the way built for it (Claude Code, in the gap file). */
  now?: string
  way?: string
  /** Each check's score, oldest first: the figure measured beside the target. */
  scores: { result: GapResult; measured?: string; why: string; at: number }[]
  aside?: { why: 'stopped' | 'assets' | 'unsure'; note: string; options?: string[] }
}

/**
 * One track of a build: the project's set-up, a part several features share, one feature, a feature's feel work (its
 * standard's moments, built and checked by the Overseer), or the whole game's check once every feature passes.
 */
export interface BuildTrack {
  id: string
  name: string
  kind: 'setup' | 'shared' | 'feature' | 'feel' | 'game'
  /** What it is, in a line (the feature's or part's own). */
  what: string
  /** Tracks it waits for (their ids). */
  needs: string[]
  state: TrackState
  /** Its Claude Code chat (nested under the build chat). */
  chatId?: string
  /** Its worktree and branch (the set-up works in the project's folder itself). */
  dir?: string
  branch?: string
  /** The commit it started from (its work is what came after). */
  from?: string
  tries: number
  /** Why it waits for you, or what its checks said. */
  note?: string
  /** Feel work and the whole game's check: the moments it checks (a feel track's come with its feature's standard). */
  gaps?: FeelGap[]
  startedAt?: number
  endedAt?: number
}

/** A project built from a study's ticked breakdown, in tracks side by side, each merged when its checks pass. */
export interface TrackBuild {
  id: string
  projectId: string
  studyId: string
  /** The chat it shows in, the tracks' chats nested under it. */
  chatId: string
  /** The project's folder and the branch tracks merge into. */
  folder: string
  base: string
  tracks: BuildTrack[]
  /** How many may run at once now, and why no more (the PC, or the plan's window). */
  room: { most: number; why: string }
  /** Built into a project that already had code (its folder as it was), not a new one. */
  existing?: boolean
  /** The chat where stand-ins are found with the user, once opened. */
  hunt?: string
  /** How many stand-ins its tracks still need (and feel moments set aside for assets): read from its folder, never stored. */
  toFind?: number
  at: number
}

/**
 * A code study's map, kept as Claude Code reads (study_system after each area), so a later area is read knowing the
 * earlier ones: its systems with their facts and links, and what is still open.
 */
export interface StudyCode {
  /** Claude Code is reading it, or has covered it */
  state: 'reading' | 'read'
  /** The folder Claude Code reads in: its copy of the code (code/) and INVENTORY.md. */
  run: string
  /** The part the user asked to study (battle system, map…): only it and what it leans on are read. */
  part?: string
  systems: StudySystem[]
  /** The areas to read, planned first, read by sessions side by side (each claims a few), then judged in the lead chat. */
  plan?: StudyReadArea[]
  /** The chat that planned it and judges it; its readers are chats nested under it. */
  lead?: string
  /** The judging session has started (once). */
  judging?: boolean
  questions: StudyQuestion[]
  /** What it does well and badly and what the user's own would do, judged from the map, by area. */
  findings?: StudyFinding[]
  /** Each area's verdict in a line. */
  summaries?: Partial<Record<StudyArea, string>>
  /** How its groups fit together: the steps a user goes through in order, what they stand on, and what is around it (making and running it). */
  flow?: StudyFlow
  /** What its build holds besides code, by kind (counted by Plotter, no model): its files are listed by studies.assets. */
  assets?: { kind: StudyAssetKind; count: number; bytes: number }[]
  /** Readers Claude Code asked for while reading (a Reading code tool's id), each a card on the study page until set up. */
  asks?: { tool: string; why: string; at: number }[]
}

/** A reader a code study needs that is not set up (a Reading code tool's id), and what it gives back. */
export interface ReaderNeed {
  id: string
  why: string
}

/** What the user takes from a finding: learn it, do it better, avoid it, or leave it. */
export type FindingPick = 'learn' | 'better' | 'avoid' | 'skip'

/**
 * One finding of a code study: what is good, how they did it, what is lacking, and what the user's own would do. Its
 * lesson for how the user builds (a line for one of their skills, or a change to Plotter) goes to Library › Inbox when
 * the user picks it.
 */
export interface StudyFinding {
  id: string
  area: StudyArea
  title: string
  /** The systems it is about (ids). */
  about: string[]
  /** What is good, in a line. */
  good: string
  /** What to watch: what is lacking there, in a line. */
  lacking: string
  /** What the user's own would do, in a line or two. */
  ours: string
  /** The pick Claude Code would make. */
  suggest: Exclude<FindingPick, 'skip'>
  lesson?: { as: 'line'; skill: string; text: string } | { as: 'change'; text: string }
  pick?: FindingPick
  /** Its lesson went to Library › Inbox. */
  sent?: boolean
}

/** Where a piece of a code study belongs: how it is built, what its people meet, or how it was made. */
export type StudyArea = 'tech' | 'product' | 'process'

/**
 * One system, content set or practice a code study found: for the user, its group and what it does in a plain line;
 * for the builder, the kinds of logic it uses with where each is (it opens the code there), and only what the code at
 * those places does not make plain.
 */
export interface StudySystem {
  /** A short slug (rng, saves), the id links use. */
  id: string
  /** A short plain name (Saves, Dungeon generation). */
  name: string
  /** What it is for in the product, a few plain words shared by systems alike (Runs and saves, Combat, How it was made). */
  group: string
  /** What it does, one plain line. */
  does: string
  /** The kinds of logic it uses (seeded random stack, write to a temp file then swap), what each is for, where (path:line in code/). */
  patterns: StudyPattern[]
  /** What the code at those places does not make plain (a catch found across files), a line each. */
  notes: string[]
  /** The systems it uses or shares state with (one not read yet may be named). */
  links: { to: string; how: string }[]
  /** A few of its assets as examples of how it looks, sounds and moves: when each is used and how. */
  looks?: StudyLook[]
  updatedAt: number
}

/** What an asset file of a build is: a picture, a sound, a font, a shader, animation data, a 3D model, a video, or text (translations, data). */
export type StudyAssetKind = 'picture' | 'sound' | 'font' | 'shader' | 'anim' | 'model' | 'video' | 'text'

/** One asset file a code study found in its build; pictures and sounds are copied out to open (studies.asset). */
export interface StudyAssetFile {
  path: string
  kind: StudyAssetKind
  bytes: number
  /** a picture's size in pixels */
  w?: number
  h?: number
  /** copied out, so it can be shown or played */
  kept?: boolean
  /** where its code names it (found by Plotter, no model), the first few */
  uses?: StudyAssetUse[]
  /** how many places in its code name it */
  usedIn?: number
  /** the part of the game its code sits in (Mobs, Weapons, Levels), from the folder of what uses it */
  area?: string
  /** the systems of the study whose code uses it, most first (worked out when listed) */
  systems?: string[]
  /** the situation it is used in, in plain words (its first use, or the AI's when) */
  when?: string
}

/** Where a build's code names an asset: the line, the class and method there, and the classes that use that class. */
export interface StudyAssetUse {
  /** path:line under code/ */
  at: string
  /** Class.method (or Class) */
  in: string
  /** files that use that class (a sprite's monster), under code/ */
  by?: string[]
}

/** One asset as an example of a system's look or sound: when it is used and how it moves. */
export interface StudyLook {
  /** its path as listed in the study's assets */
  asset: string
  /** the situation, a few plain words */
  when: string
  /** how it is shown or played, a few plain words (a tween, particles, a shader, looped music) */
  how?: string
  /** a sheet's frame size in pixels, with its clips */
  frame?: [number, number]
  clips?: { name: string; fps: number; frames: number[]; loop?: boolean }[]
}

/** One area a code study reads: its id is the system it is saved as; a reading session claims it, then it is done. */
export interface StudyReadArea {
  id: string
  name: string
  /** where to start: folders or files under code/ */
  start?: string
  state: 'todo' | 'reading' | 'done' | 'missed'
  /** the chat reading it */
  chat?: string
}

/** A download from the browser pane: it waits (ask) for the user's OK, then runs and is saved, or is declined. */
export interface BrowserDownload {
  id: string
  name: string
  /** its size, when the site says it (0: not known) */
  bytes: number
  received: number
  host: string
  state: 'ask' | 'running' | 'done' | 'declined' | 'failed'
  /** the AI whose click started it */
  who?: string
  /** where it is saved (once allowed) */
  path?: string
  /** its site is allowed in Plotter: it downloaded without asking */
  allowed?: boolean
  /** the address it came from (a tab opened at it has no page of its own) */
  link?: string
}

/** A site allowed to download from the browser pane without asking, and when the user allowed it. */
export interface DownloadSite {
  host: string
  at: number
}

/** A code study's groups as a picture: steps in the order a user meets them, the base they stand on, the rest around. */
export interface StudyFlow {
  steps: string[]
  base: string[]
  around: string[]
  /** Each group's picture (one of STUDY_ICONS); a group without one gets one guessed from its name. */
  icons?: Record<string, StudyIcon>
}

/** The pictures a code study's groups can take on its map (each its own icon and hue). */
export const STUDY_ICONS = ['hero', 'dungeon', 'monster', 'combat', 'loot', 'save', 'engine', 'screen', 'controls', 'sound', 'news', 'tools', 'online', 'people', 'story', 'progress', 'shop', 'data', 'security', 'world', 'speed', 'box'] as const
export type StudyIcon = (typeof STUDY_ICONS)[number]

export interface StudyPattern {
  kind: string
  for?: string
  at?: string
}

/** A question a code study could not settle yet, about some of its systems, and its answer once found. */
export interface StudyQuestion {
  id: string
  text: string
  about: string[]
  answer?: string
}

/**
 * One moment of a played study, as facts only (Claude Code records them from its own play): what the player did,
 * what the game did back, and the same told without the game's art, so another game can do it with its own.
 */
export interface StudyMoment {
  id: string
  /** The kind of moment: first success, wrong move, level end, a reward, a nudge to pay… */
  situation: string
  /** What the player did, as the play log has it. */
  did: string
  /** What the game did back, in order, with times where measured. */
  seen: string[]
  /** Numbers and words it showed. */
  shown: string[]
  /** The moment without the game's art: what any game needs to do the same. */
  mechanism: string
  /** What it needs to be made (a face, particles, a sound). */
  needs: string[]
  /** Pictures of it (names in the effects' frames store). */
  frames: string[]
}

/**
 * An effect a moment aims for in the player (the why, worked out by ChatGPT), with the ways games make it happen (the
 * what, recorded by Claude Code). Kept across studies in Library › Effects, so a builder can give any moment of the
 * user's own game the effect it needs, by a way that fits, even where no study played that moment.
 */
export interface Effect {
  id: string
  /** A finish that feels earned. */
  name: string
  /** What the player should feel. */
  feeling: string
  /** The psychology: why that feeling works on players. */
  why: string
  /** The kinds of moment it fits (level end, wrong move…). */
  situations: string[]
  ways: EffectWay[]
  createdAt: number
  updatedAt: number
}

/** One way a game makes an effect happen (a moment of a study, a strategy a video shows, or one the user knows). */
export interface EffectWay {
  id: string
  /** What it does, without the game's art. */
  mechanism: string
  /** What the game it came from showed (its own art); empty when there is none to tell. */
  seen: string
  /** What in it carries the effect. */
  carries?: string
  /** What it needs to be made (a face, particles, a sound). */
  needs: string[]
  /** Pictures (names in the frames store). */
  frames: string[]
  source: ItemSource
  /** The part it was built as, once it was (the next game copies the code). */
  partId?: string
  at: number
}

/**
 * An effect or a way to keep, by hand (Library › Effects), from a chat, or from a source an AI learned from: id adds the
 * way to that effect; else an effect of the same name gets it, or a new effect is made from name, feeling, why and situations.
 */
export interface EffectDraft {
  id?: string
  name?: string
  feeling?: string
  why?: string
  situations?: string[]
  way: { mechanism: string; carries?: string; needs: string[]; seen?: string; frames?: string[]; source: ItemSource }
}

/** Effects kept at most (the least recently changed go first), and ways per effect (the oldest go first). */
export const EFFECT_CAP = 300
export const EFFECT_WAYS_CAP = 12

/** Studies kept at most (the oldest go first). */
export const STUDY_CAP = 200
/** How the Study box starts a study (its chat follows a study method, never the learning skill as well). */
export const STUDY_ASK = 'Study this so I can make my own: '
/** The Study box's ask: what to study and the one part the user wants from it. */
export const studyAsk = (target: string, part: string): string => `${STUDY_ASK}${target} (the part: ${part})`

export interface KitRule {
  id: string
  /** Copy, Layout, Icons, Buttons… (a brand's: Colour, Type, Logo, Imagery, Voice) */
  category: string
  text: string
  /** The kinds of project it is for (unset: every project). Only projects of a matching kind get it. */
  appliesTo?: ProjectKind[]
  /** What it is about, to sort a growing kit by (Diagrams, Chat, Forms, Navigation…) */
  area?: string
  /**
   * The decision it settles (Mouse wheel, Dragging a card). Rules of one topic are versions of each other: none is
   * wrong, each fits its case, said in `when`; a project may pick one, else the builder picks by the case.
   */
  topic?: string
  /** The case this version is for (a tall diagram read top to bottom; a map that spreads both ways) */
  when?: string
  /**
   * What a performance line rests on: the measurement or incident behind it (before → after). Kept and shown with the
   * line, never sent with the rules, so a lesson costs every later call one line, not its story.
   */
  measured?: string
  /** How much it matters, rated once by whoever measured it (RULE_IMPACTS); sent with the rule as a short tag. */
  impact?: RuleImpact
}

/**
 * How much a rule matters, on a fixed scale (so each line is rated once, never re-ranked against the others): high
 * breaks a budget, costs a whole extra round, about 10k tokens or 100 ms or more, or grows without limit; medium is a
 * clear measured gain below that; low is small or not measured.
 */
export type RuleImpact = 'high' | 'medium' | 'low'
export const RULE_IMPACTS: RuleImpact[] = ['high', 'medium', 'low']
export const isRuleImpact = (x: unknown): x is RuleImpact => RULE_IMPACTS.includes(x as RuleImpact)
/** A line to save: unset fields stay as they are; impact null takes the tag off (only performance lines keep one). */
export type RulePatch = Omit<Partial<KitRule>, 'impact'> & { text: string; impact?: RuleImpact | null }

/**
 * The area a rule is sorted under: its own, else one read from its words (first match), else from its kind of rule, so
 * a kit from before areas is sorted at once and the user only moves what is misplaced.
 */
const AREA_WORDS: [string, RegExp][] = [
  ['Prototypes', /\bprototype/i],
  ['Games', /\b(game|player|levels?|pickups?|hazards?)\b/i],
  ['Diagrams', /\b(diagram|canvas|flow map|maps?|steps?|ways?|nodes?)\b/i],
  ['Chat & AI', /\b(chats?|repl(y|ies)|assistant|models?|AI|messages?|brainstorm|roles?)\b/],
  ['Design kit', /\b(kits?|components?|brands?|tokens?)\b/i],
  ['Projects & companies', /\b(projects?|compan(y|ies))\b/i],
  ['Pages & navigation', /\b(pages?|sidebar|rail|tabs?|navigation)\b/i],
  ['Lists & menus', /\b(lists?|menus?|rows?|catalogue|chips?)\b/i],
  ['Forms & keys', /\b(keys?|fields?|forms?|dialogs?)\b/i]
]
const AREA_OF_CATEGORY: Record<string, string> = { Copy: 'Words', Motion: 'Motion' }
export const ruleArea = (r: Pick<KitRule, 'area' | 'text' | 'category'>): string => r.area?.trim() || AREA_WORDS.find(([, re]) => re.test(r.text))?.[0] || AREA_OF_CATEGORY[r.category] || 'Look & layout'

/** Which topic a rule is a version of (its area and topic, in any case). */
export const topicKey = (r: Pick<KitRule, 'area' | 'topic'>): string => `${(r.area ?? '').trim().toLowerCase()}·${(r.topic ?? '').trim().toLowerCase()}`

/** What a project is, so the rules it builds with are only the ones that fit (a game gets no chat-list rules). */
export type ProjectKind = 'app' | 'desktop' | 'ai' | 'canvas' | 'game' | 'game2d' | 'game3d' | 'mobile' | 'site'
export const PROJECT_KINDS: { id: ProjectKind; label: string; hint: string }[] = [
  { id: 'app', label: 'App', hint: 'Pages, lists, menus and settings (desktop or web)' },
  { id: 'desktop', label: 'Desktop app', hint: 'Installed on a computer, with its own window' },
  { id: 'ai', label: 'Chat & AI', hint: 'Chats, assistants and model calls' },
  { id: 'canvas', label: 'Diagrams', hint: 'Diagrams, boards and canvases you drag on' },
  { id: 'game', label: 'Game', hint: 'Play, levels, characters (any game)' },
  { id: 'game2d', label: '2D game', hint: 'Sprites, tiles, pixel art' },
  { id: 'game3d', label: '3D game', hint: 'Models, scenes, cameras' },
  { id: 'mobile', label: 'Mobile', hint: 'A phone or tablet app' },
  { id: 'site', label: 'Website', hint: 'Pages people read: a landing page, a blog, docs' }
]
export const isProjectKind = (x: unknown): x is ProjectKind => PROJECT_KINDS.some((k) => k.id === x)
/** A 2D or a 3D game is a game too: what is said for every game fits both. */
export const withParentKinds = (kinds: ProjectKind[]): ProjectKind[] => (kinds.some((k) => k === 'game2d' || k === 'game3d') && !kinds.includes('game') ? [...kinds, 'game'] : kinds)

export interface KitComponent {
  id: string
  name: string
  category: string
  /** The situation it is for: how one is chosen over another, and whether a new one is needed. */
  useWhen: string
  /** element: one piece (a button). pattern: made of elements (a sidebar). feature: a piece that behaves (drag to split). */
  level?: KitLevel
  /** The kit components it is built from, by name (so they are reused, not redrawn). */
  uses?: string[]
  /** Self-contained HTML (with a <style>); adjustable values are CSS variables: var(--name, default). */
  code: string
  /** What was changed and why (so the same edit is never asked for twice). */
  notes?: string
  variants?: KitVariant[]
  /** Who saved it last (you, a chat's title, Claude Code). */
  by?: string
  updatedAt: number
  /** The current version (1 when first saved); each code change makes a new one, kept in history. */
  version?: number
  /** Every saved version, oldest first (its code is read with kits.versionCode). */
  history?: KitVersion[]
  /** Same situation, different design: the name of the component this is an alternative to. */
  alternativeOf?: string
}

/** One saved version of a component's code. */
export interface KitVersion {
  version: number
  at: number
  by: string
  /** What changed and why. */
  note?: string
}

/**
 * How a component was used:
 * as-is: the code as it is; variant: one of its variants (or new CSS values); adapted: changed a little for this place;
 * other-use: used for a situation its "use when" does not describe.
 */
export type KitUseHow = 'as-is' | 'variant' | 'adapted' | 'other-use'

/** One use of a kit component, by a chat, somewhere. */
export interface KitUse {
  id: string
  componentId: string
  /** Its name when used. */
  component: string
  version: number
  at: number
  /** ChatGPT or Claude Code. */
  by: string
  chatId?: string
  chatTitle?: string
  /** Where it went: a file in the project, a page, "a reply". */
  where?: string
  /** The project folder (Claude Code). */
  folder?: string
  how: KitUseHow
  variant?: string
  /** What was changed, or (other-use) the situation it was used for. */
  note?: string
}

export type KitLevel = 'element' | 'pattern' | 'feature'

/** Named values for a component's variables (a red close button, a small one…). */
export interface KitVariant {
  name: string
  vars: Record<string, string>
  /** A variant whose code differs a little (not only its CSS values). */
  code?: string
  /** What is different and when to pick it. */
  note?: string
  by?: string
  at?: number
}

/** The tools a role may use (each one switched on for its chats, the rest off). */
export type RoleTool = 'web' | 'python' | 'memory' | 'pictures' | 'kit' | 'connectors' | 'market' | 'project' | 'browser' | 'skills' | 'workflow'

/** What each role tool gives its chats. */
export const ROLE_TOOL_INFO: Record<RoleTool, { label: string; hint: string }> = {
  web: { label: 'Web search', hint: 'Looks things up on the web and cites them.' },
  python: { label: 'Python', hint: 'Runs code: maths, data, charts and the files you attach.' },
  memory: { label: 'About you', hint: 'Remembers lasting facts about you across chats.' },
  pictures: { label: 'Pictures', hint: 'Draws pictures, and makes images with your key if you set one.' },
  kit: { label: 'Design kit', hint: 'Uses and updates your design kit for anything visual.' },
  connectors: { label: 'Connected apps', hint: 'Uses the apps you connected (mail, calendar, files…).' },
  market: { label: 'Market tools', hint: 'Uses the tools you added from the Market.' },
  project: { label: 'Project', hint: "Reads and adds to what its project decided." },
  browser: { label: 'Browser', hint: 'Opens, reads and uses web pages in the browser pane beside the chat.' },
  skills: { label: 'Skills', hint: 'Follows the skills you added in the Market when a job matches one.' },
  workflow: { label: 'Workflow diagrams', hint: 'Draws, measures and changes a workflow diagram beside the chat it is called into.' }
}

/** Abilities only Plotter's own roles have (the role editor does not offer them). */
export const OWN_ROLE_TOOLS: RoleTool[] = ['workflow']

/** A role's look: the sprout-bot in a colour and a costume. */
export interface RoleIdentity {
  /** Body colour (hex). */
  color: string
  hat: string
  eyes: string
  neck: string
  hand: string
}

/** The Workflow mapper's look: it ships with Plotter, so its face is right before the roles have loaded. */
export const MAPPER_IDENTITY: RoleIdentity = { color: '#2f9e44', hat: 'none', eyes: 'square', neck: 'none', hand: 'chart' }
/** The Overseer's look, known before roles load (it judges steps while a workflow is followed). */
export const OVERSEER_IDENTITY: RoleIdentity = { color: '#5f3dc4', hat: 'none', eyes: 'monocle', neck: 'tie', hand: 'magnifier' }

/** A ChatGPT chat with a job: who it is, what it is responsible for, and which tools it gets. */
/** Plotter's own roles that ship as they are and cannot be changed, combined or given tools. */
export const lockedRole = (r: { builtin?: string } | undefined): boolean => r?.builtin === 'workflow-mapper' || r?.builtin === 'overseer'

export interface RoleEntity {
  id: string
  name: string
  /** One line: what it is for, shown under its name. */
  tagline: string
  /** What it does and for whom (its main instructions). */
  purpose: string
  responsibilities: string[]
  /** What it should not do, or hand back to you. */
  boundaries?: string
  /** How it talks. */
  style?: string
  tools: RoleTool[]
  /** The tools commonly used for this job: a project using the role picks from these (tools are the defaults). */
  toolOptions?: RoleTool[]
  /** Which AI it works in: ChatGPT (default), or Claude Code for roles that build in a project folder (programming…). */
  engine?: 'chatgpt' | 'claude'
  identity: RoleIdentity
  /** Replies it has written (it grows with them). */
  replies: number
  /** Tools it said would have helped while working (or a suggestion asked for), newest first. */
  wishes?: RoleWish[]
  /** Its own skills and Market tools (by id): its chats see only these, not every skill and tool you have. */
  skillIds?: string[]
  marketIds?: string[]
  /** Skills and tools ChatGPT said would be good to have for its job (asked for with Suggest more). */
  ideas?: RoleIdea[]
  /** What its replies cost, measured: tokens in and out over all replies (for the trade-off of combining). */
  stats?: { replies: number; input: number; output: number }
  /** The roles it was combined from (by name). */
  mergedFrom?: string[]
  /** Retired (combined into another role): hidden from the lists, its old chats keep its look. */
  retired?: boolean
  /** One of Plotter's own roles, made for you: the Recruiter (yours to edit), the Workflow mapper (locked). */
  builtin?: 'recruiter' | 'workflow-mapper' | 'overseer'
  /** A role Plotter added once for you (the Optimizer): yours like any other, and not added again once you delete it. */
  seed?: 'optimizer'
  createdAt: number
  updatedAt: number
}

/** A tool a role wished it had: one of Plotter's (it can be given) or an idea Plotter does not have yet. */
/** A skill or tool that would be good for a role's job, named by ChatGPT when asked. */
export interface RoleIdea {
  kind: 'skill' | 'tool'
  name: string
  why: string
  /** For a skill: what it should cover. */
  covers?: string
  at: number
}

/**
 * Something good for a role to have: a skill or tool you have (to link), one you can add (Plotter's catalogue, a
 * popular service), or one to make. With why: the words its job shares with it, or what the role asked for.
 */
export interface RoleKitSuggestion {
  kind: 'skill' | 'catalog-skill' | 'plugin' | 'catalog-plugin' | 'tool' | 'popular' | 'make-skill' | 'make-tool'
  /** The thing's id (skill, plugin, tool, catalogue entry or popular service); none for something to make. */
  ref?: string
  name: string
  why: string
  /** How it came up: matched to the job, asked for while working, or named by Suggest more. */
  from: 'match' | 'wish' | 'idea'
  /** For a skill to make: what it should cover. */
  covers?: string
}

/** A role's skills and tools: what it has, and what would be good to have. */
export interface RoleKit {
  skills: { id: string; name: string; description: string; maker: string }[]
  tools: { id: string; name: string; description: string; plugin?: string }[]
  good: RoleKitSuggestion[]
}

export interface RoleWish {
  tool: RoleTool | string
  why: string
  /** How often it came up. */
  count: number
  at: number
  /** From its work in a chat, or from a "suggest tools" review. */
  from: 'work' | 'review'
}

/** What combining two roles would change: measured or estimated per-message and per-task cost, and what is lost. */
export interface RoleMergeTradeoff {
  /** Set-up sent with each of its messages, in tokens: the two now, and the combined role. */
  setupTokens: { a: number; b: number; merged: number }
  /** Cost of one reply in tokens (input + output): measured from their replies where there are any. */
  replyTokens: { a: number; b: number; measured: boolean }
  /** What a hand-off between them costs in a team chat (the facilitator's call and the turn handing it back), saved by combining. */
  handoffTokens: number
  /** Extra tokens per task for the combined role: one role's heavy tools (extra rounds) now carry the other's work too. */
  heavyPenalty: number
  /** One typical task, in tokens, with the hand-offs they usually make: as two roles, and as one. */
  perTask: { handoffs: number; separate: number; combined: number }
  /** Hand-offs per task from which one role costs less than two (null: always, or it never does). */
  breakEven: number | null
  /** Why to combine them, or keep them apart (by the rules on the Roles page). */
  advice: CombineAdvice
  responsibilities: number
  tools: number
  /** Plain warnings: an independent review lost, too broad, many tools… */
  warnings: string[]
}
/** Your company: its name and who reports to whom (the roles' org chart, with you at the top). */
export interface Company {
  id: string
  name: string
  /** What the user wants to do with it (the idea), in their words; optional. */
  about?: string
  /** A role's id → the id of the role it reports to, or "you". Roles not in here are not on the chart yet. */
  reportsTo: Record<string, string>
  /** What the line from a role's manager to it means ("manages" when not set): role id → label. */
  lineLabels?: Record<string, string>
  /** Working relations between roles, beside who reports to whom. */
  links?: RoleLink[]
  /** Hand-offs counted in team chats, per pair of roles ("a|b", ids sorted): how often and in how many tasks. */
  pairs?: Record<string, { handoffs: number; rounds: number; lastRound?: string }>
  /** What matters more when roles could be combined: tokens (cost) or turns (speed). */
  prefer?: 'cost' | 'speed'
  /** Combine suggestions you said "not now" to ("a|b"). */
  dismissedCombos?: string[]
  updatedAt: number
}

/** A company as the Companies tab and the switchers list it. */
export interface CompanySummary {
  id: string
  name: string
  about?: string
  /** The one open on the Company page. */
  active: boolean
  /** Roles on its chart. */
  onChart: number
  updatedAt: number
}

/** Why two roles should, or should not, become one. */
export interface CombineAdvice {
  combine: string[]
  separate: string[]
}

/** A pair of roles Plotter suggests combining, and why. */
export interface CombineSuggestion {
  a: string
  b: string
  reasons: string[]
}

/** A kind of working relation between two roles (or custom, with its own label). */
export type RoleLinkKind = 'hands-off' | 'reviews' | 'advises' | 'works-with' | 'depends' | 'custom'

/** How each kind of relation is said and drawn. works-with goes both ways; the rest point from → to. */
export const ROLE_LINK_KINDS: Record<RoleLinkKind, { label: string; color: string; both?: boolean }> = {
  'hands-off': { label: 'hands work to', color: '#e8590c' },
  reviews: { label: 'reviews the work of', color: '#0c8599' },
  advises: { label: 'advises', color: '#7048e8' },
  'works-with': { label: 'works with', color: '#2f9e44', both: true },
  depends: { label: 'depends on', color: '#495057' },
  custom: { label: '', color: '#d6336c' }
}

/** A working relation: from one role to another, of a kind, with its own words if wanted. */
export interface RoleLink {
  id: string
  from: string
  to: string
  kind: RoleLinkKind
  /** Shown on the diagram instead of the kind's words (e.g. "hands designs to"). */
  label?: string
}

export type RoleDraft = Omit<RoleEntity, 'id' | 'replies' | 'createdAt' | 'updatedAt'>

export interface KitSummary {
  id: string
  name: string
  description?: string
  rules: number
  components: number
  isDefault: boolean
}

export type KitPatch = { name?: string; description?: string; tokens?: Record<string, string> }

/** The chat open on the other side, so a chat can send something to it. */
export interface BesideChat {
  pane: 'left' | 'right'
  chatId: string | null
  kind: ChatKind
  title: string
}

/** Something one chat sent to the chat beside it. */
export interface SideDelivery {
  pane: 'left' | 'right'
  from: HandOff
}

export type ChatKind = 'chatgpt' | 'claude'

export interface ClaudeChatConfig {
  folder: string
  mode: ClaudeCodeMode
  /** Claude Code's effort level (--effort): low, medium, high, xhigh or max; auto: Plotter picks one for each turn. */
  effort?: string
  /** Claude Code's session id, so each new message continues the same session (--resume). */
  sessionId?: string
  /** When the project (its decisions) was last sent to this session (it is sent again only after it changes). */
  projectSeenAt?: number
  /** When the design kit was last sent to this session (sent again only after it changes). */
  kitSeenAt?: number
  /** Plotter's tools as this session last had them (name → a print of what it was told of each): one changed since is named to it. */
  toolSigs?: Record<string, string>
  /** When how to build and what was settled in Build were last sent to this session (sent again only after Build changes). */
  buildSeenAt?: number
  /** For the log of Claude Code in a Plotter chat: the time of the last message of that chat it was given. */
  sharedSeenAt?: number
  /** A played study (the Study box's Play a window): its record goes to the Library, so no next message is suggested. */
  study?: boolean
  /** The model its sessions run on (--model: sonnet, opus), where Plotter picks one for the job (a code study's reading). */
  model?: string
  /** Fix it's run (a ProjectFix's id): judged by its checks, its turns recorded as claude-code:fix. */
  fix?: string
  /** A track of a build (TrackBuild's and its track's id): it works in a worktree, never the project's folder. */
  track?: { build: string; id: string }
  /** It places what the app shows (a build's stand-ins): it gets the Overseer's play to see it as people will. */
  plays?: boolean
}

/** "Send to Claude Code": edit = may change files; plan = reads and answers only. */
export type ClaudeCodeMode = 'edit' | 'plan'

export interface ClaudeCodeStep {
  at: number
  /** text = what Claude Code said; tool = what it did ("Edit src/App.tsx"); image = a picture a tool returned (text is a data URL). */
  kind: 'text' | 'tool' | 'image'
  text: string
  /** A run it made (a shell command, or a tool such as the engine's): whether it passed and the end of its output, recorded as proof. */
  result?: { ok: boolean; out: string }
}

/** A Claude Code reply while it works and after. */
/** What one reply took from the model service, summed over its calls (its tool rounds). */
export interface ReplyUsage {
  calls: number
  input: number
  cached: number
  output: number
  /** Claude Code's own estimate of what this turn would cost at API prices (on a Claude plan it counts toward limits). */
  costUsd?: number
  /** Claude Code's estimate for its whole session so far (what it reports): the next turn's cost is counted from it. */
  sessionCostUsd?: number
  /** The input of its last call: what its session carries now, on every call of its next turn (Claude Code). */
  context?: number
}

export interface ClaudeCodeTurn {
  state: 'running' | 'done' | 'failed' | 'stopped'
  steps: ClaudeCodeStep[]
  startedAt: number
  endedAt?: number
  turns?: number
  /** What the run took (Claude Code's result: tokens and its cost estimate). */
  usage?: ReplyUsage
  /** Shell commands it was refused (nothing can approve one mid-run): offered to the user to run in the terminal. */
  denied?: string[]
  /** Auto effort: the effort this turn ran at, and why it was picked (a build, a quick ask, stuck). */
  effort?: string
  effortWhy?: string
}

/** A Claude Code reply changed (sent while it works, and once at the end). */
/**
 * A Claude Code reply's progress. Only the steps that are new or changed since the last update come with it (a
 * step's `at` is unique within its reply), so each picture and command output crosses once; mergeSteps puts the
 * list back together, and claudeCode.live gives the whole reply when an update was missed.
 */
export interface ClaudeCodeUpdate {
  chatId: string
  /** The reply as it is now, with its steps left out (cc.steps is empty: they are in `steps`). */
  message: ChatMessage
  sessionId?: string
  /** first: the oldest step still kept (the oldest drop off past a cap); count: how many the list holds. */
  steps: { first: number; changed: ClaudeCodeStep[]; count: number }
}

/** A reply's steps after an update, or null when they do not add up (an update was missed: ask for the whole reply). */
export function mergeSteps(old: ClaudeCodeStep[], d: ClaudeCodeUpdate['steps']): ClaudeCodeStep[] | null {
  if (!d.count) return []
  const fresh = new Set(d.changed.map((s) => s.at))
  const steps = old
    .filter((s) => s.at >= d.first && !fresh.has(s.at))
    .concat(d.changed)
    .sort((a, b) => a.at - b.at)
  return steps.length === d.count && steps[0]!.at === d.first ? steps : null
}

/** ---------------------------------------------------------------- Market: tools you register and connect */

/** One input a Web API tool takes (sent as a query parameter for GET, a JSON field for POST). */
export interface ApiParam {
  name: string
  type: 'string' | 'number' | 'boolean'
  description: string
  required: boolean
}

/**
 * A tool in the market. Web API: Plotter calls your URL with the inputs the model fills in.
 * MCP server: any Model Context Protocol server (remote URL, or a command run on this PC); its own
 * tools are offered to the chat. Connected tools are used by ChatGPT chats and Claude Code chats.
 */
export interface MarketTool {
  id: string
  name: string
  /** What it does, for you and for the model (it decides when to use the tool from this). */
  description: string
  /** One emoji or character shown on its card. */
  icon?: string
  kind: 'api' | 'mcp'
  connected: boolean
  api?: { url: string; method: 'GET' | 'POST'; params: ApiParam[]; authHeader?: string }
  mcp?: { transport: 'http' | 'stdio'; url?: string; command?: string; args?: string[]; /** oauth: you sign in to the service's account (an online server) */ auth?: 'oauth' | 'key' | 'none' }
  /** oauth servers: signed in (the account's tokens are stored, encrypted on this PC). */
  signedIn?: boolean
  /** A secret (API key or token) is stored, encrypted on this PC; it is never sent back to the window. */
  hasSecret: boolean
  /** When a chat must ask you before using it (default: low-risk tools freely). */
  approval?: ToolApproval
  /** The plugin it came with (removed with it). */
  pluginId?: string
  createdAt: number
}

/**
 * When a chat must ask before using a tool, as in ChatGPT: ask = always; read = reads freely, asks before
 * changes; low = low-risk freely, asks before anything marked destructive; all = never asks (riskier).
 */
export type ToolApproval = 'ask' | 'read' | 'low' | 'all'

/** A skill: a folder with SKILL.md (name, when to use it, instructions) and optional references, scripts and assets. */
/** When a skill loads: always (with every call), with files (when the work touches matching files; a chat opens it when the talk is about them), or when needed (the AI opens it when a job matches). */
export type SkillLoads = 'always' | 'files' | 'needed'

export interface SkillInfo {
  id: string
  name: string
  /** What it does and when to use it: chats see this, and open the skill when a job matches. */
  description: string
  enabled: boolean
  /** builtin: comes with Plotter; catalog: added from Plotter's catalogue; you / chat / upload; plugin: came with a plugin; kit: guidelines kept in a kit. */
  source: 'builtin' | 'catalog' | 'you' | 'chat' | 'upload' | 'plugin' | 'kit'
  pluginId?: string
  loads: SkillLoads
  /** With files: which files (globs). */
  paths?: string[]
  /** The kinds of project it is for (none: every project). */
  appliesTo?: ProjectKind[]
  /** A kit's guidelines: where they are kept (a kit, a brand, or 'performance') and how many lines. */
  kitId?: string
  lines?: number
  /** Its files (paths inside the skill folder), SKILL.md first. */
  files: string[]
  /** Times a chat opened it, and when last. */
  uses: number
  lastUsed?: number
  addedAt: number
}

/** A skill with its instructions (for viewing and editing). */
export interface SkillDetail extends SkillInfo {
  /** SKILL.md without its front matter. */
  body: string
  /** What a model reads instead of body, where Plotter ships a form written for models (its built-in methods). */
  sent?: string
  folder: string
}

/** Writing a skill (new, or an edit when id is given). */
export interface SkillDraft {
  id?: string
  name: string
  description: string
  body: string
  /** Other files (references/…, scripts/…, assets/…), text only. */
  files?: { path: string; content: string }[]
  /** Unchanged when left out (a new skill: when needed). */
  loads?: SkillLoads
  paths?: string[]
  appliesTo?: ProjectKind[]
}

/** A plugin: tools and skills that go together, with prompts to try it. */
export interface PluginInfo {
  id: string
  name: string
  description: string
  /** Its logo, an image data URL: the plugin's own, or one Plotter made (madeIcon) when it came without one. */
  icon?: string
  madeIcon?: boolean
  version?: string
  /** Prompts to try it in a chat. */
  examples: string[]
  /** Its page, as a listing (all optional; the Market guides you to fill them): a paragraph, main uses, where it belongs, links. */
  about?: string
  features?: { title: string; text: string }[]
  category?: string
  developer?: string
  website?: string
  privacy?: string
  terms?: string
  /** You closed the guide that suggests filling in its page. */
  guideHidden?: boolean
  toolIds: string[]
  skillIds: string[]
  /** Roles it brought (removed with it). */
  roleIds?: string[]
  /** Workflows that go with it (followed from their own pages; kept when the plugin goes). */
  workflowIds?: string[]
  /** How and when an AI uses it, written when it is made: what an AI reads when it opens the plugin. */
  guide?: string
  /** The whole plugin switched off: gone from every model call. On unless false. */
  enabled?: boolean
  /** The folder Claude Code built it in: it runs from there, and registering that folder again updates it. */
  folder?: string
  /** Its own screen, opened beside a chat: a page from its folder, run sandboxed with no network (main/pluginFrames). */
  screen?: PluginScreen
  /** What its screen may reach beyond its own tools and storage, as the user agreed when adding it. */
  grants?: PluginGrant[]
  source: 'you' | 'chat' | 'upload' | 'catalog'
  catalogId?: string
  addedAt: number
}

/** One tool an MCP server offers, by what it may do (from the server's own hints). */
export interface ServerTool {
  name: string
  title?: string
  description: string
  kind: 'read' | 'write' | 'destructive'
}

/** What an MCP server says about itself: its details, tools, skills and prompts (cached on this PC). */
export interface ServerDetails {
  title?: string
  version?: string
  description?: string
  website?: string
  instructions?: string
  tools: ServerTool[]
  /** Skills the server offers (skill://…/SKILL.md). */
  skills: { name: string; description: string; uri: string }[]
  prompts: { name: string; description?: string }[]
  at: number
  /** It tells nothing until you sign in (account sign-in). */
  needsSignIn?: boolean
  error?: string
}

/** A plugin's page details you can change (all optional). */
export interface PluginScreen {
  title: string
  /** The page's path inside the plugin's folder (index.html). */
  entry: string
}

/** What a plugin's screen may be granted beyond its own tools and storage. */
export type PluginGrant = 'project-files'
export const PLUGIN_GRANTS: Record<PluginGrant, string> = { 'project-files': "Read and write its own folder in the chat's project (.plotter/plugins)" }

/** What a plugin's screen asks the chat beside it for, through its bridge (window.plotter in the screen). */
export type PluginCall = { kind: 'tool'; name: string; args: Record<string, unknown> } | { kind: 'get'; key: string } | { kind: 'set'; key: string; value: unknown } | { kind: 'read'; path: string; chatId?: string } | { kind: 'write'; path: string; text: string; chatId?: string }

/** Plotter's own features, listed with the plugins as built in, each with an off switch (a Features key). */
export const BUILTIN_PLUGINS: { key: 'mapper' | 'prototypes' | 'lab' | 'pixel' | 'way'; name: string; short: string }[] = [
  { key: 'way', name: 'Plotter’s way', short: 'What helps next, step by step' },
  { key: 'mapper', name: 'Workflow mapper', short: 'Map and improve a workflow' },
  { key: 'prototypes', name: 'Prototypes', short: 'Flow, then a clickable prototype' },
  { key: 'lab', name: 'Lab', short: 'Ideas to test, things to build' },
  { key: 'pixel', name: 'Pixel art', short: 'Draw and animate sprites' }
]

export type PluginDetailsPatch = Partial<Pick<PluginInfo, 'name' | 'description' | 'examples' | 'about' | 'features' | 'category' | 'developer' | 'website' | 'privacy' | 'terms' | 'version' | 'guideHidden' | 'guide'>>

/** A popular service with an official MCP server, ready to add (sign in, or paste a key). */
export interface PopularService {
  id: string
  name: string
  description: string
  category: string
  /** oauth: sign in to your account; key: paste an API key or token; none: nothing needed. */
  auth: 'oauth' | 'key' | 'none'
  /** In the Market's Popular group. */
  featured?: boolean
  /** key services: what to paste and where to make it. */
  keyLabel?: string
  keyHelp?: string
  /** key services: how to get the key (shown one step at a time), each with the page that does it. */
  keySteps?: KeyStep[]
  /** The service's own website. */
  site: string
  examples: string[]
  /** What it does, in a few words each. */
  abilities: string[]
  /** A few words for the line under its name on its page. */
  tagline: string
  /** A paragraph about it, and its main uses (a title and a line each). */
  about: string
  features: { title: string; text: string }[]
  privacy?: string
  terms?: string
  added: boolean
}

/** Something in Plotter's own catalogue of skills and plugins. */
/** One step of getting a key: what it is, and the page where you do it. */
export interface KeyStep {
  title: string
  detail?: string
  url?: string
  /** The button's words (default: Open). */
  link?: string
}

export interface CatalogEntry {
  kind: 'skill' | 'plugin'
  id: string
  name: string
  description: string
  /** Plugins: a few words for its line in the list. */
  short?: string
  category: string
  /** Plugins: logo, prompts to try, and the skills that come with it. */
  icon?: string
  examples?: string[]
  skills?: { name: string; description: string }[]
  /** Already added. */
  added: boolean
}

/** A chat wants to use a tool that needs your OK. */
export interface ApprovalAsk {
  id: string
  /** Who asks (ChatGPT, Claude Code). */
  who: string
  tool: string
  /** What it is about to do, in a line. */
  what: string
  /** Its inputs, as JSON. */
  args: string
}

/** Registering or editing a tool. secret: undefined keeps the stored one, '' removes it. */
export interface MarketToolInput {
  id?: string
  name: string
  description: string
  icon?: string
  kind: 'api' | 'mcp'
  api?: MarketTool['api']
  mcp?: MarketTool['mcp']
  secret?: string
}

/** What checking a tool found: the MCP server's tool names, or why it failed. */
export interface MarketCheck {
  ok: boolean
  tools?: { name: string; description?: string }[]
  error?: string
  /** An MCP server's trial: one tool that only reads, called on a sample folder (ok false when it failed), or why none was. */
  tried?: { tool: string; ok: boolean; text: string }
  untried?: string
}

/** What the chat list's ⋯ menu can change. */
export interface ChatMetaPatch {
  title?: string
  pinned?: boolean
  archived?: boolean
  /** Move into a project; null takes it out. */
  projectId?: string | null
}

export interface ChatSummary {
  id: string
  title: string
  updatedAt: number
  pinned?: boolean
  archived?: boolean
  kind?: ChatKind
  projectId?: string
  roleId?: string
  /** A team chat's members (role ids). */
  teamMembers?: string[]
  /** A team chat's company (unset: the first company). */
  teamCompanyId?: string
  /** The chat it was started from (it nests under it in the list). */
  parentId?: string
  /** A Workflow mapper session (shown in the mapper's colour). */
  mapper?: boolean
  /** A followed step in it waits for you (your word, or it kept failing). */
  needsYou?: string
  /** It has a brainstorm board: how many notes are on it. */
  board?: number
  /** How many workflow diagrams were made in it. */
  workflows?: number
}

export interface Account {
  email?: string
  name?: string
  picture?: string
}

export type AuthState =
  | { signedIn: false }
  | { signedIn: true; account: Account; planUsage: boolean; welcomeSeen: boolean }

/** The one error a model call gives once the ChatGPT sign-in has ended: a failed reply carrying it offers Sign in. */
export const SIGNED_OUT = 'Your ChatGPT sign-in ended.'

export interface EffortLevel {
  effort: string
  description: string
}

/** The one model Plotter uses: the plan's first listed model. */
export interface Model {
  slug: string
  displayName: string
  defaultEffort: string
  efforts: EffortLevel[]
  images: boolean
}

/** Streamed reply events, keyed by the request id the window chose. */
export type ReplyEvent =
  | { requestId: string; type: 'delta'; text: string }
  | { requestId: string; type: 'activity'; label: string | null }
  /** The heading of the model's latest thinking summary, while it thinks. */
  | { requestId: string; type: 'thought'; title: string }
  | { requestId: string; type: 'source'; url: string; title: string }
  | { requestId: string; type: 'tool'; run: ToolRun }
  | { requestId: string; type: 'done'; usage?: ReplyUsage }
  | { requestId: string; type: 'error'; code: string; message: string }

export interface HistoryItem {
  role: Role
  text: string
  attachments?: Attachment[]
  /** In a team chat: which role wrote this reply (its id). */
  speaker?: string
}

export interface CanvasDoc {
  title: string
  text: string
  /** Empty for a document; a language name (python, js …) for code. */
  lang: string
}

export interface SendRequest {
  requestId: string
  chatId: string
  model: string
  effort: string
  /** The whole conversation so far, the new user message last (no previous_response_id in the preview). */
  history: HistoryItem[]
  /** Deep research: many searches, a long cited report. */
  research?: boolean
  /** The canvas as it is now (the user may have edited it), when it is open. */
  canvas?: CanvasDoc | null
  /** The chat open beside this one, when the user typed this message (so the reply may send something to it). */
  beside?: BesideChat
  /** The user meant this message for the chat beside: the reply must send it there. */
  toSide?: boolean
  /** Picked in the + menu for this message: make a picture, search the web, use these tools. */
  modes?: MessageModes
  /** In a team chat: the member who writes this reply, who it speaks to, and what the facilitator asked of it. */
  asRole?: string
  speakTo?: string
  teamNote?: string
  /** Sent from the chat beside a page: which page the user is on (that page's tools come with the reply). */
  page?: PageKind
  /** The chat's guest role answers this message (its own set-up and tools), on this workflow and copy. */
  guest?: { id: 'workflow'; workflowId: string; copyId?: string; own?: boolean }
  /** Plotter answers in a chat the Workflow mapper is in: the diagram it can read (opened on demand). */
  diagram?: { workflowId: string; copyId?: string }
  /** The chat is following a workflow: where it is goes with the reply, and its follow tools. check: the Overseer judging the step. */
  /** proof: what Plotter recorded in the step being checked (proofOf), with the check. */
  follow?: { workflowId: string; runId: string; check?: boolean; progress?: boolean; proof?: { lines: string[]; pictures: string[] } }
  /** Plotter answers in a chat Claude Code is in (it builds in this folder). */
  coder?: { folder: string }
}

/**
 * Whether the Overseer can use what a coding AI built (found with no model call): ready, with what is on screen; or not,
 * with why (missing: no way in yet; broken: its way in fails; none: nothing on a screen shows it) and, when the way in is
 * the builder's to make or mend, the play contract's file.
 */
/** checked: the step was judged by a check of its own with no model call (a decompilation's compare), its verdict given. */
export type PlayReadiness = { ready: true; what: string } | { ready: false; kind: 'missing' | 'broken' | 'none'; why: string; contract?: string } | { ready: false; kind: 'checked'; verdict: 'done' | 'not_yet'; why: string; missing?: string[] }

/** How a built app was opened: started (Godot, Electron) or already running, or what the window does (a command in the terminal, a page in the browser, its folder), or why it could not be. */
export type AppRun = { how: 'started'; what: string } | { how: 'running'; what: string } | { how: 'terminal'; command: string } | { how: 'page'; file: string } | { how: 'folder' } | { how: 'none'; why: string }

/** A way to start the app its builder listed in .plotter/launch.json (a mode, a test scene, flags): args go to the app; a command runs in the terminal instead. */
export interface AppLaunch {
  id: string
  name: string
  args: string[]
  command?: string
  note?: string
}

/** The App panel beside the chats, for the folder of the chat being worked in. */
export interface AppPanel {
  folder: string
  kind: 'godot' | 'electron' | 'terminal' | 'page' | 'folder'
  /** The kind in a word, or the command a script app starts with. */
  kindName: string
  /** Started by Plotter and still running. */
  running: { since: number; launch?: string } | null
  launches: AppLaunch[]
  /** The build's tracks and where each stands (none outside a build). */
  ready: { name: string; state: TrackState; note?: string }[]
  /** The newest screenshots as thumbnails (the first larger, as the panel's cover), how many there are and where. */
  shots: { path: string; at: number; thumb: string }[]
  shotCount: number
  shotDir: string | null
  commits: { hash: string; subject: string; at: number }[]
  /** Commits a day over the last two weeks, oldest first. */
  activity: number[]
  credits: string | null
}

/** The pages the chat beside a page can be opened on. */
export type PageKind = 'company' | 'market' | 'pixel' | 'assets' | 'kits' | 'settings' | 'project'

/** Settings → Features. */
export interface Features {
  webSearch: boolean
  memory: boolean
  python: boolean
  canvas: boolean
  /** Plotter's own features listed as built-in plugins (BUILTIN_PLUGINS): off hides them and leaves them out of every call. */
  mapper: boolean
  prototypes: boolean
  lab: boolean
  pixel: boolean
  way: boolean
}

export const DEFAULT_FEATURES: Features = { webSearch: true, memory: true, python: true, canvas: true, mapper: true, prototypes: true, lab: true, pixel: true, way: true }

export type ConnectorId = 'google' | 'notion'

export interface ConnectorStatus {
  id: ConnectorId
  name: string
  /** What it lets Plotter read. */
  covers: string
  /** Credentials entered (Google: OAuth client; Notion: integration secret). */
  configured: boolean
  connected: boolean
  /** The user lets Plotter use it in chats. */
  enabled: boolean
  account?: string
}

/** Local Python (Pyodide) progress. */
export type PythonStatus = { state: 'idle' } | { state: 'loading'; detail: string } | { state: 'ready' } | { state: 'error'; message: string }

/** Local speech-to-text progress: the model downloads once, then loads. */
export type SpeechStatus =
  | { state: 'idle' }
  | { state: 'downloading'; percent: number }
  | { state: 'loading' }
  | { state: 'ready' }
  | { state: 'error'; message: string }

/**
 * The Lab: ideas (the user's, or a chat's) whose real effect is not known until tried. Testing everything at once
 * costs time and tokens, so they are listed with what a test would cost, and the user picks which to run.
 */
export type LabArmSetup = { type: 'plain' } | { type: 'role'; roleId: string } | { type: 'team'; roleIds: string[] }

/** One way of doing the task in a comparison. */
export interface LabArm {
  label: string
  setup: LabArmSetup
}

/** check: ChatGPT tests the claim (Python, the web) and says what it missed. compare: the same task done each way, measured, then judged. */
export type LabTest = { kind: 'check' } | { kind: 'compare'; task: string; arms: LabArm[] }

export interface LabArmResult {
  label: string
  type: LabArmSetup['type']
  input: number
  cached: number
  output: number
  calls: number
  ms: number
  /** What it produced (clipped). */
  answer: string
  /** The judge's mark for how well it did the task (1 to 5), and why. */
  score?: number
  note?: string
}

export type LabVerdict = 'holds' | 'partly' | 'fails' | 'unclear'

export interface LabResult {
  at: number
  verdict: LabVerdict
  summary: string
  /** What the idea did not take into account. */
  considerations: string[]
  arms?: LabArmResult[]
  winner?: string
  /** What the test itself cost. */
  cost: { input: number; cached: number; output: number; calls: number; ms: number }
  /** What it was expected to cost (tokens). */
  estimate: number
  /** The tester's own write-up (a check). */
  report?: string
}

/** What a suggestion becomes when it is built. */
export { IDEA_BECOMES, IDEA_GROUPS, isIdeaBecomes, type IdeaBecomes } from './kinds'

/** What a capability's recipe is made of: each piece and who makes it (a found tool, ChatGPT, Claude Code). */
export type RecipeKind = 'tool' | 'skill' | 'role' | 'workflow' | 'code' | 'screen'
export const RECIPE_KINDS: Record<RecipeKind, { label: string; by: string }> = {
  tool: { label: 'Tool', by: 'found on the web' },
  skill: { label: 'Skill', by: 'made by ChatGPT' },
  role: { label: 'Role', by: 'made by ChatGPT' },
  workflow: { label: 'Workflow', by: 'mapped by the Workflow mapper' },
  code: { label: 'Code', by: 'built by Claude Code' },
  screen: { label: 'Screen', by: 'built by Claude Code' }
}
export interface RecipePiece {
  kind: RecipeKind
  name: string
  /** What it does in the capability, a few words. */
  does: string
  /** How it is made or set up, in a line or two. */
  how: string
  /** A found tool: the page that confirmed it. */
  from?: string
  /** A found tool: its MCP server as the search found and checked it (never as a chat sends it). */
  mcp?: { url: string } | { command: string; args: string[] }
  /** What it is among the user's things (its name in the Market, Skills, the team or Workflows): one they already had, or once built. */
  made?: string
}

/** Whether a recipe has a piece only Claude Code builds (code or a screen): the capability is then built in a folder of its own. */
export const recipeNeedsCode = (recipe: RecipePiece[] | undefined): boolean => (recipe ?? []).some((p) => p.kind === 'code' || p.kind === 'screen')

/** The skills a line can go into (their lines live in the design kit, the brand and the performance kit). */
export const GUIDELINE_SKILLS = ['design-ui', 'design-ux', 'design-copy', 'brand', 'performance'] as const

/** The Build sheet's groups: how big a move each kind is. */
/** How the user chose to build a suggestion (the Build sheet). */
export interface IdeaPlan {
  becomes: IdeaBecomes
  name: string
  /** What it will hold, in a few lines. */
  how: string
  /** A project it is for (a change, or a piece only that project uses); none: the Market, for every chat. */
  projectId?: string
  /** A line: the guideline skill it goes into (one of GUIDELINE_SKILLS). */
  into?: string
}

/** Something on the Analysis page that can be measured again later, from the records. */
export type AnalysisMetric =
  /** These parts' tokens a week on a plan's calls. */
  | { kind: 'parts'; who: PlanWho; parts: string[]; label: string }
  /** A page's slow frames (over 50 ms) a week. */
  | { kind: 'slow'; page: string }
  /** The window's usual start-up, in ms. */
  | { kind: 'start' }
  /** The caches' size, in bytes (the day's last snapshot). */
  | { kind: 'caches' }
  /** A project's start code in kB (its last npm run budget). */
  | { kind: 'startCode' }
  /** Days a project's app recorded anything (its record is wired in). */
  | { kind: 'recording' }
/** What a change should do to a measured figure: where it stood when the idea was saved, and where it should go. */
export interface LabPrediction {
  metric: AnalysisMetric
  /** Measured over the `days` before the idea was saved (the page's range then). */
  from: number
  to: number
  days: number
  /** Why `to` is expected. */
  basis: string
  /** Measured from this project's records (its app's and its chats'), not Plotter's own. */
  projectId?: string
}
/** A finding handed to Claude Code in a project's folder (Fix it), judged by a program and a figure. */
export interface ProjectFix {
  id: string
  projectId: string
  at: number
  title: string
  /** Its Claude Code chat (in the project), with its log. */
  chatId: string
  metric: AnalysisMetric
  /** The figure when it started, where it should go, and after (read at once where a check gives it). */
  from: number
  to: number
  after?: number
  /** running: Claude Code works on it; checking: its checks run; done: committed, checks pass; needs: it waits for you; undone: reverted. */
  state: 'running' | 'checking' | 'done' | 'needs' | 'undone'
  /** Tries sent so far (the first included), and how many it may take. */
  tries: number
  most: number
  /** The checks' last word: why not yet, what passed, or what it needs. */
  note?: string
  /** The commit it started from (none: the folder had none yet), and what it committed since (oldest first), for Undo. */
  base?: string
  commits?: string[]
  ideaId?: string
}
/** The same figure measured again over the whole days since the idea was saved (or built), at most its `days`. */
export interface LabMeasured {
  value: number
  days: number
}
/** Something the Analysis page warns about before it hurts; dismissed until its mark changes. */
export type AnalysisWarning = { id: string; mark: string } & (
  /** A plan's window fills before it resets, at the recent rate. */
  | { kind: 'limit'; who: PlanWho; window: string; fullAt: number; resetsAt: number }
  /** Caches are most of this copy's data folder (from the last snapshot). */
  | { kind: 'caches'; bytes: number; of: number }
  /** A feature that is on rode on every reply for four weeks and none used it. */
  | { kind: 'idle'; feature: keyof Features; replies: number; tokens: number }
  /** The window's usual start-up this week is over the performance kit's Opens budget. */
  | { kind: 'start'; ms: number; budget: number }
  /** A project's start code (its last npm run budget) is over its budget. */
  | { kind: 'startCode'; kb: number; budget: number }
  /** A project's app had frames over 50 ms this week: the page with the most. */
  | { kind: 'slow'; page: string; frames: number; worst: number }
)
/** An item's pictures, clip and sound, copied into Plotter when it was offered (read with lab.media). */
export interface LabShow {
  pictures?: string[]
  clip?: string
  sound?: string
}

export interface LabIdea {
  id: string
  at: number
  /** A figure the change should move (Analysis' Look into this), measured again after. */
  predicted?: LabPrediction
  title: string
  /** What is expected to happen, in a way a test can settle. */
  claim: string
  /** What might also matter (from whoever proposed it). */
  consider?: string[]
  from: { by: string; chatId?: string; chatTitle?: string }
  /** How many times it came up. */
  seen: number
  /** Where it came from (a video or page at its second, a project, a chat). */
  source?: ItemSource
  /** Waiting to be kept: the item itself, as each route gave it (an effect seen again adds a way). */
  drafts?: Record<string, unknown>[]
  /** Waiting to be kept: the item already kept it would add to, or (version) become the next version of. */
  adds?: { name: string; version?: boolean }
  /** What shows it, so it is judged at a glance: pictures (several play in turn), a short clip, a sound (names in Plotter's store). */
  show?: LabShow
  /** A suggestion: what it would become, and how it would be built. */
  becomes?: IdeaBecomes
  how?: string
  /** A line: the guideline skill it would go into. */
  into?: string
  /** A capability: the pieces it is made of, in the order they are built. */
  recipe?: RecipePiece[]
  /** How the user chose to build it (set on Build). */
  plan?: IdeaPlan
  /** What was made from it. */
  built?: { becomes: IdeaBecomes; name: string; at: number; chatId?: string; projectId?: string; /** Buy or build: what was chosen. */ decision?: string }
  /** suggested: offered from a project's work, waiting on that project's For the library tab before it goes to the inbox (new). */
  status: 'suggested' | 'new' | 'running' | 'done' | 'failed' | 'dismissed' | 'built'
  test?: LabTest
  /** While running: what it is doing. */
  progress?: string
  result?: LabResult
  error?: string
}

/** A sprite file the pixel editor can open. */
export interface PixelFile {
  path: string
  name: string
  folder: string
  modified: number
}

/** How a sprite is written out for a game (see the pixel editor's export). */
export interface PixelExport {
  as: 'png' | 'frames' | 'sheet' | 'godot'
  out?: string
  frame?: number
  tag?: string
  scale?: number
  layout?: 'horizontal' | 'vertical' | 'grid'
  columns?: number
  padding?: number
  json?: 'hash' | 'array'
}

export interface LabState {
  ideas: LabIdea[]
  capture: boolean
  /** Items that joined ones already kept (a way to an effect), newest first, each with its undo. */
  joined: JoinRecord[]
}

export interface LabEstimate {
  tokens: number
  seconds: number
  /** Measured: from past Lab runs; typical: before there are any. */
  basis: 'measured' | 'typical'
}

/** Ideas waiting in the Lab, at most (the oldest untested ones go first). */
export const LAB_CAP = 60

export interface PlotterApi {
  auth: {
    state: () => Promise<AuthState>
    signIn: () => Promise<AuthState>
    cancelSignIn: () => Promise<void>
    signOut: () => Promise<AuthState>
    markWelcomeSeen: () => Promise<void>
    /** The sign-in ended, started again or changed (the other Plotter's). */
    onChanged: (listener: (state: AuthState) => void) => () => void
  }
  model: () => Promise<Model>
  projects: {
    list: () => Promise<Project[]>
    create: (name: string) => Promise<Project>
    rename: (id: string, name: string) => Promise<Project[]>
    /** Deletes the project; its chats stay, outside any project. */
    remove: (id: string) => Promise<Project[]>
    /** The user changed the project's Decided list. */
    setDecisions: (id: string, list: Decision[]) => Promise<Project>
    /** The design kit the project's chats build with (null: the default kit). */
    setKit: (id: string, kitId: string | null) => Promise<Project>
    /** A brand's id, 'none' (no brand), or null for the default brand. */
    setBrand: (id: string, brandId: string | null) => Promise<Project>
    /** What the project is, chosen (null: back to the guess). */
    setKinds: (id: string, kinds: ProjectKind[] | null) => Promise<Project>
    /** Sets its scope (null: not said); set by the user, it also confirms what the project is (its kinds). */
    setScope: (id: string, scope: ProjectScope | null) => Promise<Project>
    /** Picks the version of a kit rule it builds with for one topic (null: none picked, the builder picks by the case). */
    pickRule: (id: string, topic: string, ruleId: string | null) => Promise<Project>
    /** What the project is: chosen, or guessed from its folders and name. */
    kinds: (id: string) => Promise<{ kinds: ProjectKind[]; guessed: boolean }>
    /** Where the project stands on Plotter's way (null: the feature is off, or no way to follow). */
    way: (id: string) => Promise<ProjectWay | null>
    /** The user's word on a step of its way: skipped, done by hand, another way (null: taken back). */
    markWay: (id: string, stepId: string, mark: Omit<WayMark, 'at'> | null) => Promise<ProjectWay | null>
    /** The workflow it follows as its way (null: the one its kinds pick). */
    setWay: (id: string, workflowId: string | null) => Promise<ProjectWay | null>
    /** Plotter's own ways, as workflows of the user's (a game's and an app's). */
    ways: () => Promise<{ game?: string; app?: string }>
    /** Its release checks as they stand (null: none, the feature is off). */
    release: (id: string) => Promise<ReleaseStanding | null>
    /** Runs its program checks (all, or these; the slow ones too when asked), each only when what it reads changed. */
    releaseRun: (id: string, slow: boolean) => Promise<ReleaseStanding | null>
    /** The user says a check holds (or takes it back). */
    releaseConfirm: (id: string, checkId: string, yes: boolean) => Promise<ReleaseStanding | null>
    /** Accepts the risk of a held check, with why (null: takes it back). */
    releaseRisk: (id: string, checkId: string, why: string | null) => Promise<ReleaseStanding | null>
    /** The Recruiter suggests the team this project needs (again). */
    recruit: (id: string) => Promise<Project>
    /** Adds one of the Recruiter's picks to the project (creating the role first if it is new). */
    hire: (id: string, pick: number) => Promise<Project>
    /** Puts a role to work in the project with its own tool picks and notes (or updates them). */
    setRole: (id: string, deployment: RoleDeployment) => Promise<Project>
    removeRole: (id: string, roleId: string) => Promise<Project>
    /** A project changed (a chat saved a note, a chat moved in or out). */
    onChanged: (listener: () => void) => () => void
  }
  images: {
    status: () => Promise<ImageKeyStatus>
    /** Checks the key with its provider (OpenAI unless given), then saves it encrypted. */
    setKey: (key: string, provider?: ImageProvider) => Promise<ImageKeyStatus>
    clearKey: (provider?: ImageProvider) => Promise<ImageKeyStatus>
    setOptions: (patch: Partial<ImageOptions>) => Promise<ImageKeyStatus>
    /** Switches the image model on or off for chats (the key stays saved). */
    setOn: (on: boolean) => Promise<ImageKeyStatus>
    /** Each provider's own logo (data URL, '' when none could be had), fetched once from its site and cached. */
    icons: () => Promise<Record<ImageProvider, string>>
    /** Adds a provider of the user's own (an OpenAI-compatible image API), checks the key, and picks its model. */
    addCustom: (p: { name: string; baseUrl: string; model: string; key: string; keyUrl?: string }) => Promise<ImageKeyStatus>
    removeCustom: (id: string) => Promise<ImageKeyStatus>
  }
  library: {
    /** Files and pictures from every chat, newest first. */
    list: () => Promise<LibraryItem[]>
    /** One of them, ready to attach. */
    get: (ref: LibraryRef) => Promise<Attachment>
  }
  team: {
    /** Who speaks next in a team chat (ChatGPT as facilitator), given the conversation so far. */
    next: (chatId: string, history: HistoryItem[], turnsLeft: number) => Promise<TeamTurn>
    /** ChatGPT picks the roles a purpose needs (role ids). */
    suggest: (purpose: string) => Promise<string[]>
    /** Tag mode: who should answer a message that tags nobody. */
    route: (chatId: string, history: HistoryItem[]) => Promise<TeamRoute>
    /** Tag mode, after a round: members who did not take part but may be needed. */
    also: (chatId: string, history: HistoryItem[], spoke: string[]) => Promise<TeamAlso[]>
  }
  /** To-dos: a schedule for a project or a company. */
  todos: {
    list: (filter: TodoFilter) => Promise<Todo[]>
    /** Adds one (no id) or changes one; an empty string clears a field, doneAt 0 un-ticks it. */
    save: (todo: Partial<Todo> & { title?: string }) => Promise<Todo>
    remove: (id: string) => Promise<void>
    onChanged: (listener: () => void) => () => void
  }
  /** Research before building (shared/research.ts): the Research tab of a chat's brainstorm. */
  research: {
    forChat: (chatId: string) => Promise<Research | null>
    pick: (id: string, ideaId: string, pick: IdeaPick) => Promise<Research | null>
    /** A kept frame as a data URL. */
    still: (name: string) => Promise<string | null>
    /** Every kept reference, newest first. */
    refs: () => Promise<{ ref: Reference; researchId: string; research: string; chatId: string }[]>
    removeRef: (id: string, refId: string) => Promise<Research | null>
    onChanged: (listener: (e: { id: string; chatId: string }) => void) => () => void
  }
  /** A chat's playable sample (one page), shown in the Build panel's Screens. */
  sample: {
    get: (chatId: string) => Promise<Sample | null>
    onChanged: (listener: (e: { chatId: string }) => void) => () => void
  }
  /** Prototypes: screens that look like they work, beside a chat (see shared/prototype.ts). */
  prototype: {
    /** A chat's prototypes, newest first. */
    list: (chatId: string) => Promise<Prototype[]>
    get: (id: string) => Promise<Prototype | null>
    save: (p: Prototype) => Promise<Prototype>
    create: (input: { chatId?: string; title?: string; device?: Device }) => Promise<Prototype>
    /** Paints a screen's mockup with the user's image key; outline: a picture of the screen's layout to follow. */
    paint: (id: string, screen: string, outline?: string) => Promise<Prototype>
    /** Reads what the user wrote each piece does (changed notes only) and sets the pieces to match, in one AI call. */
    setUp: (id: string) => Promise<SetUpResult>
    /** Its saved versions, and the one the work on screen started from. */
    versions: (id: string) => Promise<ProtoVersions>
    /** Saves it as it is now as a new version. */
    saveVersion: (id: string, name?: string) => Promise<ProtoVersions>
    /** Brings version n back (unsaved changes are saved as a version first). */
    restore: (id: string, n: number) => Promise<{ prototype: Prototype; versions: ProtoVersions }>
    renameVersion: (id: string, n: number, name: string) => Promise<ProtoVersions>
    /** A chat drafted or changed one, or a painting finished. */
    onChanged: (listener: (e: { id: string; fromFlow?: boolean }) => void) => () => void
  }
  /** What chats have made to try (flows and prototypes), in a project or everywhere. */
  build: {
    list: (filter: { projectId?: string; chatId?: string }) => Promise<BuildItem[]>
  }
  /** A chat's project flow: its screens and the ways between them (see shared/flow.ts), drawn from the brainstorm. */
  flow: {
    /** A chat's flows, newest first. */
    list: (chatId: string) => Promise<Flow[]>
    get: (id: string) => Promise<Flow | null>
    save: (f: Flow) => Promise<Flow>
    /** Gives every screen of the prototype that has no card on its flow one (with the ways it leads along); true if any. */
    adopt: (protoId: string) => Promise<boolean>
    /** Its saved versions; Save keeps one, Go back brings one back (unsaved changes saved first). */
    versions: (id: string) => Promise<FlowVersions>
    saveVersion: (id: string, name?: string) => Promise<FlowVersions>
    restore: (id: string, n: number) => Promise<{ flow: Flow; versions: FlowVersions }>
    renameVersion: (id: string, n: number, name: string) => Promise<FlowVersions>
    /** A reply drew or changed one (followed: it only took in the prototype's screens). */
    onChanged: (listener: (e: { id: string; chatId: string; followed?: boolean }) => void) => () => void
  }
  /** The asset library: built-in pieces and sounds, and the pictures, sounds, music and voice the user imported. */
  assets: {
    /** The best matches for a search, of one kind or all. */
    find: (query: string, kind?: AssetKind) => Promise<Asset[]>
    /** What the AI picks for a search that plain search found little for (one call). */
    aiFind: (query: string, kind?: AssetKind) => Promise<Asset[]>
    /** How many of each kind the library holds. */
    counts: () => Promise<Record<AssetKind, number>>
    /** A stored asset's file as a data URL (null for built-ins). */
    data: (id: string) => Promise<string | null>
    /** A picture's thumbnail as a data URL, the size lists show it (null: not a stored picture). */
    thumb: (id: string) => Promise<string | null>
    /** Brings files in (data URLs); the AI names and sorts them after (later: the caller sends the rest first, then organize). */
    import: (files: { name: string; mime: string; data: string; from?: string; license?: string }[], later?: boolean) => Promise<Asset[]>
    /** The packs in the library (top folders brought in), with how many of each kind. */
    packs: () => Promise<{ pack: string; counts: Partial<Record<AssetKind, number>> }[]>
    /** The AI's pick of a sound for each game moment, from one pack (or all sound effects). */
    matchSounds: (pack?: string) => Promise<Partial<Record<SoundOn, string>>>
    organize: (ids: string[]) => Promise<void>
    update: (id: string, patch: Partial<Pick<Asset, 'name' | 'area' | 'tags' | 'about' | 'does' | 'license'>>) => Promise<Asset>
    remove: (id: string) => Promise<void>
    /** What the AI can make now (by whose key), and making one: a draft, kept when the user keeps or uses it. */
    makeStatus: () => Promise<MakeStatus>
    /** look: the art style in words; styleOf: a library picture to draw like (sent as the model's reference); using: who draws a picture (the image model, or PixelLab). */
    make: (kind: AssetKind, about: string, look?: string, styleOf?: string, using?: 'image' | 'pixellab') => Promise<AssetDraft>
    keep: (draft: AssetDraft) => Promise<Asset>
    onChanged: (listener: () => void) => () => void
  }
  /** A game's stack (private add-on): which tools it uses, how each stands on this PC, and their keys. */
  stack: {
    /** A project's folder (its Claude Code chats'), its kinds, and every making tool: whether it uses it, and why. */
    state: (projectId: string) => Promise<{ folder: string | null; kinds: ProjectKind[]; tools: ProjectTool[] }>
    /** Uses a tool in a project, or stops using it (a change to its automatic set). */
    use: (projectId: string, toolId: string, on: boolean) => Promise<ProjectTool[]>
    /** Every making tool (a Market plugin): how it stands on this PC, and the projects that use it. */
    tools: () => Promise<GameToolState[]>
    /** The tools' logos (from their own sites, kept on this PC), by tool id. */
    icons: () => Promise<Record<string, string>>
    /** Puts away the card for a tool Claude Code asked for. */
    dismiss: (projectId: string, toolId: string) => Promise<ProjectTool[]>
    /** The tools Claude Code asked for in this project that are still not set up (names). */
    waitingOn: (projectId: string) => Promise<string[]>
    /** Saves (or with null removes) a game tool's API key, from its Market page (kept encrypted on this PC). */
    saveKey: (partId: string, key: string | null) => Promise<void>
    /** The tools this user found on the web (beyond Plotter's own), as the window adds them to its list. */
    found: () => Promise<FoundTool[]>
    /** ChatGPT searches the web for tools that fit an ask, in one group of the stack (up to 3, none kept yet). */
    find: (ask: string, group: string) => Promise<FoundTool[]>
    /** Keeps a found tool in the list (a Market plugin from now on) and uses it in the project it was found for. */
    keepFound: (tool: FoundTool, projectId?: string) => Promise<FoundTool[]>
    /** Takes a found tool out of the list and out of every project. */
    forgetFound: (id: string) => Promise<FoundTool[]>
  }
  /** The pixel editor: .aseprite sprites, read and written by the window's own engine. */
  pixel: {
    /** Sprites in Plotter's folder and the Claude Code project folders, newest first. */
    list: () => Promise<{ files: PixelFile[]; folders: string[] }>
    /** The file's bytes (base64). */
    open: (path: string) => Promise<{ data: string; modified: number }>
    save: (path: string, data: string) => Promise<{ modified: number }>
    /** A free path for a new sprite (Plotter's folder when no folder is given). */
    newPath: (folder: string | null, name: string) => Promise<string>
    /** Chooses a sprite with the system's dialog (null: none, or no window). */
    pick: () => Promise<string | null>
    export: (path: string, options: PixelExport) => Promise<string[]>
    reveal: (path: string) => Promise<void>
    /** Watches the open sprite for changes made outside the editor (by Claude Code); null stops. */
    watch: (path: string | null) => Promise<void>
    onChanged: (listener: (e: { path: string; modified: number }) => void) => () => void
  }
  lab: {
    get: () => Promise<LabState>
    /** An idea of yours, to test later; from Analysis' Look into this, with the figure it should move (its from is measured). */
    add: (idea: { title: string; claim: string; predicted?: Omit<LabPrediction, 'from'> }) => Promise<LabState>
    update: (id: string, change: Partial<Pick<LabIdea, 'title' | 'claim' | 'test' | 'status' | 'plan'>>) => Promise<LabState>
    remove: (id: string) => Promise<LabState>
    /** A suggestion that becomes a project: made at once with the suggestion as its notes; gives the project's id. */
    startProject: (id: string) => Promise<string>
    /** A capability that needs code: a new folder for Claude Code to build it in, and the task to give it. */
    buildFolder: (id: string) => Promise<{ folder: string; task: string }>
    /** A suggestion was made outside a build chat (a workflow, once its mapper started there). */
    built: (id: string, chatId?: string) => Promise<LabState>
    /** Whether chats note untested ideas for the Lab (a short line in their set-up). */
    setCapture: (on: boolean) => Promise<LabState>
    /** What a test would cost, from past Lab runs (or typical figures before there are any). */
    estimate: (test: LabTest) => Promise<LabEstimate>
    /** Starts the test; progress and the result arrive through onChanged. */
    run: (id: string, test: LabTest) => Promise<void>
    stop: (id: string) => Promise<void>
    /** Keeps an item waiting in the inbox (as it was given, or as edited in the Keep form); gives where it went. */
    keep: (id: string, draft?: Record<string, unknown>) => Promise<{ kept: string; where: string }>
    /** Keeps an item added by hand (the Keep form on a library's page). */
    keepNew: (kind: KeepKind, draft: Record<string, unknown>) => Promise<{ kept: string; where: string }>
    /** Items suggested on a project's For the library tab, sent on to the inbox for a yes. */
    toInbox: (ids: string[]) => Promise<LabState>
    /** A picture, clip or sound an item shows, as a data address (loaded when it is shown or played). */
    media: (name: string) => Promise<string | null>
    /** Takes back an item that joined one already kept. */
    undo: (joinId: string) => Promise<LabState>
    onChanged: (listener: () => void) => () => void
  }
  page: {
    /** The chat beside a page did something on it: which action, with what. */
    onActed: (listener: (e: { action: string; args: unknown[] }) => void) => () => void
  }
  company: {
    /** The company open on the Company page. */
    get: () => Promise<Company>
    /** All companies, one per idea (roles are shared between them). */
    list: () => Promise<CompanySummary[]>
    /** A new company, which becomes the open one: its name, and what you want to do with it (optional). */
    create: (name: string, about?: string) => Promise<Company>
    /** What the open company is for, in your words (empty: nothing said). */
    setAbout: (about: string) => Promise<Company>
    switchTo: (id: string) => Promise<Company>
    /** Removes a company (never the last); its projects and team chats move to the first. */
    remove: (id: string) => Promise<Company>
    rename: (name: string) => Promise<Company>
    /** Puts a role on the chart under someone ("you" or a role's id), or takes it off (null). */
    place: (roleId: string, reportsTo: string | null) => Promise<Company>
    /** What the line from a role's manager to it says (empty: "manages"). */
    labelLine: (roleId: string, label: string) => Promise<Company>
    /** Whether combining roles should favour fewer tokens or fewer turns. */
    setPrefer: (prefer: 'cost' | 'speed') => Promise<Company>
    link: (link: Omit<RoleLink, 'id'>) => Promise<Company>
    unlink: (linkId: string) => Promise<Company>
    onChanged: (listener: () => void) => () => void
  }
  roles: {
    list: () => Promise<RoleEntity[]>
    /** Adds a role, or updates the one with this id. */
    save: (role: RoleDraft & { id?: string }) => Promise<RoleEntity>
    remove: (id: string) => Promise<RoleEntity[]>
    /** ChatGPT fills in a role from its name and purpose: responsibilities, tools, tone and its costume. */
    draft: (input: { name: string; purpose: string }) => Promise<RoleDraft>
    /** Making a role by chatting: the conversation so far in, the next reply and (once it knows enough) the role out. */
    interview: (messages: { role: 'user' | 'assistant'; text: string }[]) => Promise<{ reply: string; draft?: RoleDraft }>
    /** ChatGPT reviews which tools a role's job needs; the result lands in its wishes. */
    suggestTools: (id: string) => Promise<RoleEntity>
    /** A role's skills and tools, and what would be good to have (matched to its job; no model call). */
    kit: (id: string) => Promise<RoleKit>
    /** Links a skill, Market tool or plugin (its tools and skills) to a role, or unlinks it. */
    link: (id: string, kind: 'skill' | 'tool' | 'plugin', ref: string, on: boolean) => Promise<RoleEntity>
    /** ChatGPT names skills and tools that would be good for the role's job (one call); they land in its ideas. */
    suggestMore: (id: string) => Promise<RoleEntity>
    /** Dismisses a suggestion (an idea or a wish) by name. */
    dismissIdea: (id: string, name: string) => Promise<RoleEntity>
    /** Gives a role a tool it wished for (or dismisses the wish). */
    grantWish: (id: string, tool: string, give: boolean) => Promise<RoleEntity>
    /** ChatGPT drafts one role combining two, and what that would change. */
    combineDraft: (a: string, b: string) => Promise<{ draft: RoleDraft; tradeoff: RoleMergeTradeoff }>
    /** Saves the combined role; the two are retired (kept, hidden) and it takes their place on the chart. */
    combine: (a: string, b: string, draft: RoleDraft) => Promise<RoleEntity>
    /** Brings a retired role back. */
    restore: (id: string) => Promise<RoleEntity>
    /** Pairs of roles worth combining now (hand work back and forth, same tools, speed preferred), with the reasons. */
    combineSuggestions: () => Promise<CombineSuggestion[]>
    /** "Not now" to a combine suggestion. */
    dismissCombo: (a: string, b: string) => Promise<void>
    onChanged: (listener: () => void) => () => void
  }
  /** The performance kit (one, for every app): budgets, rules and patterns, kept apart from the design kits. */
  /** The parts library: starters and proven code from earlier projects. */
  parts: {
    list: () => Promise<{ parts: Part[]; uses: PartUse[] }>
    /** an item's files with their code */
    files: (id: string) => Promise<{ path: string; text: string }[]>
    remove: (id: string) => Promise<void>
    /** opens the library's folder (an item's, given its id) in the file explorer */
    openFolder: (id?: string) => Promise<void>
  }
  /** The App panel: the app built in a chat's folder (else its project's), started, stopped and restarted here. */
  app: {
    panel: (chatId: string | null, projectId: string | null) => Promise<AppPanel | null>
    /** Starts it (launch: one of its listed ways); a Godot or Electron app runs as a process Plotter keeps. */
    start: (folder: string, launch?: string) => Promise<AppRun>
    stop: (folder: string) => Promise<boolean>
    /** Stops it and starts it again the way it was started. */
    restart: (folder: string) => Promise<AppRun>
    /** Each project's newest screenshot, small, as its card's cover (null: none yet). */
    covers: (projectIds: string[]) => Promise<Record<string, string | null>>
    /** An app Plotter started began or ended (its folder). */
    onChanged: (listener: (folder: string) => void) => () => void
  }
  tracks: {
    /** the folder a study's build would go in, how many features it would build, and the chat of its build so far if it
     * has one (then the folder is a new one, for building it again) */
    plan: (studyId: string) => Promise<{ folder: string; features: number; most: number; built?: string }>
    /** builds a study's ticked features in tracks, in its project (again: in a new project and folder beside the first,
     * the study's link kept): the chat it shows in */
    start: (studyId: string, again?: boolean) => Promise<{ chatId: string; projectId: string }>
    get: (buildId: string) => Promise<TrackBuild | null>
    /** a track that waits for the user goes on (a fresh try) */
    again: (buildId: string, trackId: string) => Promise<TrackBuild>
    /** the moments a feel track set aside for the user stay as they are: the track is done */
    leave: (buildId: string, trackId: string) => Promise<TrackBuild>
    /** the chat where the build's stand-ins are found with the user (opened, or sent what is still to find) */
    findAssets: (buildId: string) => Promise<{ chatId: string }>
    onChanged: (listener: (build: TrackBuild) => void) => () => void
  }
  studies: {
    list: () => Promise<Study[]>
    remove: (id: string) => Promise<void>
    /** Makes the user's own project from a study (the study kept with it), and the first message for a Plotter chat there. */
    startProject: (id: string) => Promise<{ projectId: string; ask: string }>
    /** the windows open on this PC that a study could play (the Android emulator first) */
    windows: () => Promise<{ title: string; app: string }[]>
    /** a played study of a window: its folder and the task for the Claude Code chat that plays it */
    play: (window: string, part: string) => Promise<{ folder: string; task: string }>
    /** a code study of a folder (a build or its source): its folder with the code copied for reading, and Claude Code's task */
    /** reads the part asked for of a build's code into a map: without, even when a reader it needs is missing (else those come back as needs) */
    readCode: (folder: string, part: string, without?: boolean) => Promise<{ folder: string; task: string } | { needs: ReaderNeed[]; unknown?: string }>
    /** builds the browser pane saved (zips in Downloads › Plotter), newest three */
    downloaded: () => Promise<{ path: string; name: string }[]>
    /** the user's pick on a code study's finding (null takes it back); a picked lesson goes to Library › Inbox */
    pick: (id: string, findingId: string, pick: FindingPick | null) => Promise<Study>
    /** a tick or depth the user changed on a study's breakdown */
    breakdown: (id: string, change: BreakdownChange) => Promise<Study>
    /** works out a played study's effects again (after a failure) */
    interpret: (id: string) => Promise<void>
    /** a frame of a moment or an effect, as a data URL */
    frame: (name: string) => Promise<string | null>
    /** a code study's asset files (pictures, sounds, fonts…), as its build holds them */
    assets: (id: string) => Promise<StudyAssetFile[]>
    /** one kept asset of a code study (a picture or a sound) as a data URL (null: not kept) */
    asset: (id: string, path: string) => Promise<string | null>
  }
  effects: {
    list: () => Promise<Effect[]>
    remove: (id: string) => Promise<void>
    removeWay: (id: string, wayId: string) => Promise<void>
    /** effects or studies changed (a study's effects worked out) */
    onChanged: (cb: () => void) => () => void
  }
  perf: {
    get: () => Promise<PerfKit>
    saveRule: (rule: RulePatch) => Promise<PerfKit>
    saveBudget: (budget: Partial<PerfBudget> & { name: string; limit: string }) => Promise<PerfKit>
    savePattern: (pattern: Partial<PerfPattern> & { name: string; code: string }) => Promise<PerfKit>
    remove: (kind: 'rule' | 'budget' | 'pattern', id: string) => Promise<PerfKit>
  }
  brands: {
    list: () => Promise<BrandSummary[]>
    get: (id: string) => Promise<Brand>
    /** A new brand, empty or copied from another. */
    create: (name: string, copyFrom?: string) => Promise<Brand>
    update: (id: string, patch: BrandPatch) => Promise<Brand>
    remove: (id: string) => Promise<BrandSummary[]>
    setDefault: (id: string) => Promise<BrandSummary[]>
    saveRule: (id: string, rule: RulePatch) => Promise<Brand>
    removeRule: (id: string, ruleId: string) => Promise<Brand>
  }
  kits: {
    list: () => Promise<KitSummary[]>
    get: (id: string) => Promise<Kit>
    /** A new kit, empty or copied from another. */
    create: (name: string, copyFrom?: string) => Promise<Kit>
    update: (id: string, patch: KitPatch) => Promise<Kit>
    remove: (id: string) => Promise<KitSummary[]>
    setDefault: (id: string) => Promise<KitSummary[]>
    saveRule: (id: string, rule: RulePatch) => Promise<Kit>
    removeRule: (id: string, ruleId: string) => Promise<Kit>
    saveComponent: (id: string, component: Partial<KitComponent> & { name: string; code: string }) => Promise<Kit>
    removeComponent: (id: string, componentId: string) => Promise<Kit>
    /** Opens the kit's folder (its files, which Claude Code reads and saves to). */
    openFolder: (id: string) => Promise<void>
    /** Every recorded use of the kit's components (newest first). */
    usage: (id: string) => Promise<KitUse[]>
    /** The code of one saved version of a component. */
    versionCode: (id: string, componentId: string, version: number) => Promise<string>
    /** Makes an old version the current one (as a new version). */
    restoreVersion: (id: string, componentId: string, version: number) => Promise<Kit>
    /** Adds a situation to a component's "use when" (from an other-use). */
    addUseWhen: (id: string, componentId: string, situation: string) => Promise<Kit>
    /** Something saved to a kit (a chat or Claude Code): the kit's id. */
    onChanged: (listener: (kitId: string) => void) => () => void
    /** Adds a piece a reply made to the kit of the chat's project (or the default kit). Returns the kit's name. */
    addFromReply: (projectId: string | null, piece: KitPieceOffer, chatTitle?: string) => Promise<string>
    /** A project's copy of its kit: the kit's changes it has not taken, and its own changes. */
    projectState: (projectId: string) => Promise<ProjectKitState>
    /** One kit change against the project's copy (before, after, the project's, and a merge when one can be made). */
    compare: (projectId: string, changeId: string) => Promise<KitCompare>
    /** Takes a kit change into the project (merged with its own change when they touch different parts; or the merge given). */
    take: (projectId: string, changeId: string, merged?: string) => Promise<ProjectKitState>
    /** Leaves a kit change out of the project (it can be taken later). */
    skip: (projectId: string, changeId: string) => Promise<ProjectKitState>
    /** A merge of a kit change and the project's own change of the same piece, written by the model (shown before it is taken). */
    mergeWithAI: (projectId: string, changeId: string) => Promise<string>
    /** Offers the project's own change to the kit (every other project then gets it as an update); or a component as a variant. */
    offer: (projectId: string, key: string, asVariant?: boolean) => Promise<ProjectKitState>
    /** Drops the project's own change: the piece is the kit's again. */
    dropOwn: (projectId: string, key: string) => Promise<ProjectKitState>
  }
  /** A chat sent something to the chat beside it. */
  onSideDelivery: (listener: (d: SideDelivery) => void) => () => void
  chats: {
    list: () => Promise<ChatSummary[]>
    /** Deletes every chat (pinned, archived and in projects too). Only the chats: workflow diagrams, projects, to-dos, what was decided, roles and code folders stay. Returns what is left. */
    removeAll: () => Promise<ChatSummary[]>
    get: (id: string) => Promise<Chat | null>
    save: (chat: Chat) => Promise<void>
    remove: (id: string) => Promise<void>
    /** Rename, pin or archive a chat (its place in Recent is kept). */
    update: (id: string, patch: ChatMetaPatch) => Promise<ChatSummary[]>
    /** A short title for a new chat, written by the model from the first exchange. */
    title: (userText: string, replyText: string) => Promise<string>
    /** A followed step started or stopped waiting for you (needs: what it needs; open: you clicked its notification). */
    onNeedsYou: (listener: (e: { chatId: string; needs: string | null; open?: boolean }) => void) => () => void
    /** A one-line guess at the user's next message, shown greyed out in an empty message box (Tab fills it in). */
    /** A guess at the next message after a reply in this chat: the next step of Plotter's way when one just finished (no model call), else a quick model guess. */
    suggest: (kind: ChatKind, userText: string, replyText: string, chatId?: string) => Promise<string>
  }
  /** Workflow diagrams (the Workflow mapper's, or made by hand). */
  workflow: {
    list: (filter: { chatId?: string; projectId?: string; companyId?: string }) => Promise<WorkflowSummary[]>
    get: (id: string) => Promise<Workflow | null>
    create: (input: { chatId?: string; projectId?: string; title?: string; goal?: string }) => Promise<Workflow>
    /** Your changes (ids left empty are filled in); returns them numbered, as played in every window. */
    apply: (id: string, edits: WorkflowEdit[]) => Promise<WorkflowOp[]>
    remove: (id: string) => Promise<void>
    /** Puts the workflow back as it was before its last change (redo: forward again). */
    undo: (id: string, redo?: boolean) => Promise<Workflow | null>
    /** What Undo and Redo would do now, in a few words (missing: nothing to do). */
    undoInfo: (id: string) => Promise<{ undo?: string; redo?: string }>
    /** What the mapper is told with the next message: the changes since it last looked. */
    note: (id: string, seen: number, copyId?: string, point?: { copyId: string; ids: string[] }) => Promise<{ note: string; version: number }>
    /** Opens a .plotter-workflow.json file as a new workflow. */
    importFile: (text: string, projectId?: string) => Promise<Workflow>
    /** The last workflow check (steps to merge or split), with only the changes still waiting. */
    check: () => Promise<WorkflowCheck | null>
    /** Checks every workflow at once (one ChatGPT call). */
    runCheck: () => Promise<WorkflowCheck>
    /** Makes one suggested change (undoable on the workflow) or drops it. */
    applyChange: (id: string) => Promise<WorkflowCheck | null>
    dismissChange: (id: string) => Promise<WorkflowCheck | null>
    /** Following it: start a run, move on, note, go off the map, end. Returns the run as it is now. */
    follow: (id: string, change: FollowChange) => Promise<FollowRun>
    onRun: (listener: (e: { workflowId: string; run: FollowRun; routes?: Route[] }) => void) => () => void
    onOps: (listener: (e: { workflowId: string; ops: WorkflowOp[] }) => void) => () => void
  }
  reply: {
    send: (request: SendRequest) => Promise<void>
    stop: (requestId: string) => Promise<void>
    onEvent: (listener: (event: ReplyEvent) => void) => () => void
  }
  features: {
    get: () => Promise<Features>
    set: (patch: Partial<Features>) => Promise<Features>
  }
  /** How each type of proof is checked in followed workflows (yours, over the defaults); set replaces them all. */
  proofRules: {
    get: () => Promise<ProofRules>
    set: (rules: ProofRules) => Promise<ProofRules>
  }
  decided: {
    /** About you: lasting facts about the user, which every chat reads. */
    you: () => Promise<Decision[]>
    setYou: (list: Decision[]) => Promise<Decision[]>
    /** Puts a reply's decisions for About you and the chat's project in their lists (the chat's own stay with the chat). */
    apply: (chatId: string, items: { you: DecidedItem[]; project: DecidedItem[] }, msgId: string) => Promise<{ you: Decision[]; project?: Decision[]; fresh: string[] }>
  }
  connectors: {
    list: () => Promise<ConnectorStatus[]>
    /** Google: save the OAuth client the user created in Google Cloud. */
    setGoogleClient: (clientId: string, clientSecret: string) => Promise<ConnectorStatus[]>
    /** Notion: save the internal integration secret. */
    setNotionToken: (token: string) => Promise<ConnectorStatus[]>
    /** Google: open the browser to sign in and allow read-only access. */
    connect: (id: ConnectorId) => Promise<ConnectorStatus[]>
    disconnect: (id: ConnectorId) => Promise<ConnectorStatus[]>
    setEnabled: (id: ConnectorId, enabled: boolean) => Promise<ConnectorStatus[]>
  }
  market: {
    list: () => Promise<MarketTool[]>
    save: (tool: MarketToolInput) => Promise<MarketTool[]>
    remove: (id: string) => Promise<MarketTool[]>
    setConnected: (id: string, connected: boolean) => Promise<MarketTool[]>
    /** Connects to an MCP server and lists its tools (a Web API tool is not called: it may have effects). */
    check: (id: string) => Promise<MarketCheck>
    /** When chats must ask before using it. */
    setApproval: (id: string, level: ToolApproval) => Promise<MarketTool[]>
    /** Online MCP servers that use account sign-in: opens your browser to sign in; resolves when done. */
    signIn: (id: string) => Promise<MarketTool[]>
    signOut: (id: string) => Promise<MarketTool[]>
  }
  skills: {
    list: () => Promise<SkillInfo[]>
    get: (id: string) => Promise<SkillDetail>
    /** One file of a skill, as text. */
    readFile: (id: string, path: string) => Promise<string>
    save: (draft: SkillDraft) => Promise<SkillInfo[]>
    setEnabled: (id: string, enabled: boolean) => Promise<SkillInfo[]>
    remove: (id: string) => Promise<SkillInfo[]>
    /** Adds skills from files you picked (a folder, or a .zip as base64). Returns the skills added. */
    upload: (input: { zip?: string; files?: { path: string; base64: string }[] }) => Promise<SkillInfo[]>
    /** Common mistakes in a draft (name, description, instructions, files), each a short note; none stops a save. */
    check: (draft: SkillDraft) => Promise<string[]>
    /** The skill as a .zip (its folder, SKILL.md at the top), which ChatGPT and Claude also take: name and base64. */
    download: (id: string) => Promise<{ name: string; zip: string }>
    onChanged: (listener: () => void) => () => void
  }
  plugins: {
    list: () => Promise<PluginInfo[]>
    save: (plugin: Omit<PluginInfo, 'id' | 'addedAt' | 'source'> & { id?: string }) => Promise<PluginInfo[]>
    /** Removes the plugin with the skills and tools that came with it. */
    remove: (id: string) => Promise<PluginInfo[]>
    /** Changes a plugin's page details (any of them; an empty value clears it). */
    edit: (id: string, patch: PluginDetailsPatch) => Promise<PluginInfo[]>
    /** Switches a whole plugin on or off (off: gone from every model call, its screen put away). */
    setEnabled: (id: string, on: boolean) => Promise<PluginInfo[]>
    /** Sets a plugin's logo (an image data URL), or null for one Plotter makes. */
    setIcon: (id: string, icon: string | null) => Promise<PluginInfo[]>
    /** Adds a plugin from files you picked (a folder, or a .zip as base64): its skills, and its MCP servers (off until you check them). */
    upload: (input: { zip?: string; files?: { path: string; base64: string }[] }) => Promise<PluginInfo[]>
    catalog: () => Promise<CatalogEntry[]>
    /** Popular services with official MCP servers. */
    popular: () => Promise<PopularService[]>
    /** Adds one as a plugin (its server as a tool); key services need the key. Returns the plugin's id. */
    addPopular: (id: string, key?: string) => Promise<string>
    /** What a server says about itself (a popular service by id, or an added tool); cached, refetched with refresh. */
    serverDetails: (target: { popularId?: string; toolId?: string }, refresh?: boolean) => Promise<ServerDetails>
    /** One of a server's skills, its SKILL.md. */
    serverSkill: (target: { popularId?: string; toolId?: string }, uri: string) => Promise<string>
    /** The services' official icons (id → data URL; '' when none), fetched from their own sites and cached. */
    popularIcons: () => Promise<Record<string, string>>
    /** Adds a skill or plugin from Plotter's catalogue. */
    addFromCatalog: (kind: 'skill' | 'plugin', id: string) => Promise<void>
    /** A plugin screen's address (served sandboxed from the plugin's folder). */
    screenUrl: (id: string, entry: string) => string
    /** A plugin screen's request: its own tools, its own storage, and (with the grant) its folder in the chat's project. */
    call: (id: string, call: PluginCall) => Promise<unknown>
    /** Approval levels of Plotter's own tools (the browser). */
    builtinApproval: () => Promise<Record<string, ToolApproval>>
    setBuiltinApproval: (id: string, level: ToolApproval) => Promise<Record<string, ToolApproval>>
    onChanged: (listener: () => void) => () => void
  }
  approvals: {
    onAsk: (listener: (ask: ApprovalAsk) => void) => () => void
    answer: (id: string, allow: boolean) => Promise<void>
  }
  /** Claude Code chats: each message is sent to the user's own installed Claude Code (`claude -p`) in the chat's folder. */
  play: {
    /** Whether the Overseer can use what was built in this folder (opened fresh, kept open for the check when it can). */
    ready: (folder: string, chatId?: string) => Promise<PlayReadiness>
  }
  claudeCode: {
    available: () => Promise<{ ok: boolean; version?: string; error?: string }>
    folders: () => Promise<string[]>
    /** Folder chooser: the folder, null if cancelled, false where there is no window to open it on (the test view). */
    pickFolder: () => Promise<string | null | false>
    /** Runs the chat's last user message; the reply is the message with this id (already saved, cc.state running). */
    /** beside: the chat open on the other side, when the user typed the message (so Claude Code may send to it). */
    send: (chatId: string, messageId: string, beside?: BesideChat) => Promise<void>
    /** Claude Code's turn in a Plotter chat: it is told what was said since its last turn; its reply fills the message with this id. */
    sendShared: (chatId: string, messageId: string) => Promise<void>
    /** Claude Code's reply in a Plotter chat arrived (its steps are in its log). */
    onShared: (listener: (e: { chatId: string; message: ChatMessage }) => void) => () => void
    /** A Claude Code member's turn in a group chat: the reply is the message with this id. by: who tagged it. */
    sendMember: (chatId: string, messageId: string, roleId: string, by: string) => Promise<void>
    /** Stops a chat's run (for a group member: memberKey(chatId, roleId)). */
    stop: (chatId: string) => Promise<void>
    openFolder: (folder: string) => Promise<void>
    /** Where a new project folder with this name would go (next to recent projects; not created yet). */
    suggestFolder: (name: string) => Promise<string>
    /** Creates a new, empty project folder and returns its path. */
    makeFolder: (path: string) => Promise<string>
    /** Whether a folder is there yet (a new chat's folder is made on its first run). */
    folderExists: (path: string) => Promise<boolean>
    onUpdate: (listener: (update: ClaudeCodeUpdate) => void) => () => void
    /** A running reply as it is now, steps and all (null once it has finished: it is in the chat file). */
    live: (messageId: string) => Promise<ChatMessage | null>
  }
  python: {
    status: () => Promise<PythonStatus>
    onStatus: (listener: (status: PythonStatus) => void) => () => void
  }
  speech: {
    /** 16 kHz mono samples → text (language detected). */
    transcribe: (samples: Float32Array) => Promise<string>
    status: () => Promise<SpeechStatus>
    /** Begin loading the model (on mic press), so it is ready when the user stops talking. */
    warm: () => Promise<void>
    onStatus: (listener: (status: SpeechStatus) => void) => () => void
  }
  /** Interactive previews: store the HTML in the main process, then load it from frameUrl(id). */
  /** The browser pane: screenshots of its pages, for the user's marks. */
  browser: {
    capture: (webContentsId: number) => Promise<string>
    /** Dev browser mode: a screenshot of an address, at a size (pages there are iframes). */
    captureUrl: (url: string, width: number, height: number) => Promise<string>
    /** Saves a marked-up page (PNG data URL) as a file; returns its path. */
    saveMarkup: (dataUrl: string) => Promise<string>
    /** Open an address in the pane (a new tab; the pane opens if it is closed). */
    show: (url: string) => Promise<void>
    /** The pane's downloads changed (each waits for the user's OK, then saves to Downloads/Plotter). */
    onDownloads: (listener: (list: BrowserDownload[]) => void) => () => void
    /** The downloads now (the bar asks once when it mounts). */
    downloads: () => Promise<BrowserDownload[]>
    /** The user's answer to a download waiting for their OK (always: allow its site from now on). */
    answerDownload: (id: string, ok: boolean, always?: boolean) => Promise<void>
    /** The sites allowed to download without asking (Settings › Downloads). */
    downloadSites: () => Promise<DownloadSite[]>
    /** Takes a site off that list: its downloads ask again. */
    removeDownloadSite: (host: string) => Promise<DownloadSite[]>
    /** Takes an ended download off the bar. */
    dismissDownload: (id: string) => Promise<void>
    /** Shows a saved download in its folder. */
    showDownload: (id: string) => Promise<void>
    /** A page in the pane opened a link in a new window, or a chat opens an address: open it as a tab (of chat, when a chat's AI asked). */
    onOpen: (listener: (url: string, chat: string | null) => void) => () => void
    /** A chat's AI works its tabs while the pane shows another chat's: hold that chat's tabs out of sight. */
    onWork: (listener: (chat: string) => void) => () => void
    /** The pane's tabs, for chats that use the browser (webContentsId: the tab's page); others: chats' tabs held out of sight. */
    report: (state: {
      open: boolean
      active: number | null
      activeTab?: string | null
      tabs: { webContentsId: number | null; url: string; title: string }[]
      chat?: string | null
      others?: { chat: string; active: number | null; activeTab: string | null; tabs: { webContentsId: number | null; url: string; title: string }[] }[]
    }) => Promise<void>
    /** Ctrl+Shift+S was pressed inside a page in the pane: toggle marking it up. */
    onMarkShortcut: (listener: () => void) => () => void
    /** A chat is using the browser (who, and what it is doing). */
    onAgent: (listener: (a: { who: string; what: string }) => void) => () => void
    /** The dev browser mode: pictures of the pane's page, drawn off screen (opened: a chat just opened it). */
    onMirror: (listener: (m: BrowserMirror) => void) => () => void
    /** The dev browser mode: the size that page is shown at. */
    mirrorSize: (width: number, height: number, scale: number) => Promise<void>
    /** The dev browser mode: the user goes to an address, moves back or forward, or points, scrolls, clicks or types on
     * the page's picture (at its own pixels). Pointing, scrolling and clicking answer with the page's pointer shape there
     * (a CSS cursor). */
    mirrorInput: (input: MirrorInput) => Promise<string | void>
  }
  /** The terminal panel beside the chat: PowerShell sessions in the main process, one per tab. */
  terminal: {
    /** A new shell in a folder (the chat's; the home folder when none), at the panel's size in characters. */
    open: (cwd: string | null, cols: number, rows: number) => Promise<TerminalSession>
    /** The open shells, each with its screen as it is now (the panel opening again). */
    list: () => Promise<(TerminalSession & { screen: string })[]>
    /** What the user typed, or a command a Run button typed for them. */
    write: (id: string, data: string) => Promise<void>
    resize: (id: string, cols: number, rows: number) => Promise<void>
    /** Closes a tab: its shell ends. */
    close: (id: string) => Promise<void>
    onData: (listener: (e: { id: string; data: string }) => void) => () => void
    /** A shell ended by itself (exit typed): its tab goes. */
    onExit: (listener: (e: { id: string }) => void) => () => void
  }
  ui: {
    /** live: a page that shows a preview while it is being written (post { plotterUiLive: html } to it). */
    put: (html: string, dark: boolean, live?: boolean) => Promise<string>
    frameUrl: (id: string) => string
    /** The iframe sandbox for previews (the dev browser mode needs allow-same-origin; see devBridgeClient). */
    sandbox: string
  }
  /** Window frame and Windows title bar follow the chosen theme. */
  setTheme: (theme: 'light' | 'dark') => Promise<void>
  /** How much of each plan is used, as far as Plotter knows (planUsage in the main process); its usage page opens with open. */
  plan: {
    usage: () => Promise<PlanUsage>
    /** Where the plans' tokens went over the last days (1, 7 or 28), and what one group's calls carried. */
    summary: (days: number, focus?: { who: PlanWho; group: string }) => Promise<UsageSummary>
    open: (who: PlanWho) => Promise<void>
    onChanged: (listener: (u: PlanUsage) => void) => () => void
  }
  /** The event record: what the window saw (a page opened, a feature asked for, slow frames, its first paint). */
  events: {
    track: (kind: 'open' | 'use' | 'slow' | 'start', name: string, n?: number, ms?: number) => Promise<void>
  }
  /** Settings › Analysis: each section's figures over the last days (1, 7 or 28), summed when it opens. */
  analysis: {
    features: (days: number) => Promise<FeaturesSummary>
    costs: (days: number) => Promise<CostsSummary>
    /** Opens a paid service's own page in the browser. */
    openSite: (url: string) => Promise<void>
    speed: (days: number) => Promise<SpeedSummary>
    /** Plotter's processes' CPU over that many ms (% of one core, summed). */
    cpu: (ms: number) => Promise<number>
    disk: (days: number) => Promise<DiskSummary>
    /** Clears the caches of the window and the browser pane (sign-ins and site data stay); the data folder after. */
    clearCaches: (days: number) => Promise<DiskSummary>
    /** What to warn about now (not the dismissed ones). */
    warnings: () => Promise<AnalysisWarning[]>
    /** Puts a warning away until its mark changes. */
    dismiss: (id: string, mark: string) => Promise<void>
    /** A Lab idea's figure measured again over the whole days since `since` (null: no whole day yet). */
    measured: (p: LabPrediction, since: number) => Promise<LabMeasured | null>
    /** A project's Analysis tab: what building it cost (its chats) and what its app recorded in its folder. */
    project: {
      state: (projectId: string) => Promise<ProjectAnalysisState>
      tokens: (projectId: string, days: number, focus?: { who: PlanWho; group: string }) => Promise<UsageSummary & { countedFrom?: string }>
      /** Each chat and its runs: time, tokens, cache and cost, the costliest first (removed chats too). */
      runs: (projectId: string, days: number) => Promise<ProjectRun[]>
      /** One run told whole: its goal, result and each turn's steps (kept for a removed chat too); null when nothing is kept. */
      run: (projectId: string, chatId: string) => Promise<RunStory | null>
      /** The run in plain words: the kept one (null: none, or stale), or with make one small AI call that writes and keeps it. */
      words: (projectId: string, chatId: string, make?: boolean) => Promise<RunWords | null>
      features: (projectId: string, days: number) => Promise<AppFeatures>
      costs: (projectId: string, days: number) => Promise<CostsSummary>
      speed: (projectId: string, days: number) => Promise<SpeedSummary>
      disk: (projectId: string, days: number) => Promise<AppDisk>
      /** Runs the project's start-code budget (npm run budget) and notes it in its record. */
      budget: (projectId: string) => Promise<BudgetCheck>
      /** What its Analysis warns about, from its records (worked out when its page opens); dismissed through analysis.dismiss. */
      warnings: (projectId: string) => Promise<AnalysisWarning[]>
      /** Its fixes, newest first (a reverted one shows as undone). */
      fixes: (projectId: string) => Promise<ProjectFix[]>
      /** What a try usually costs (Claude Code's own estimate, over its recent turns), and how many tries a fix may take. */
      fixCost: (projectId: string) => Promise<{ usd: number | null; tries: number }>
      /** Fix it: Claude Code works on the finding in the project's folder until its checks pass or it needs you. */
      fix: (projectId: string, finding: { title: string; claim: string; predicted: Omit<LabPrediction, 'projectId'>; /** How to go about it, for Claude Code only. */ how?: string }) => Promise<ProjectFix>
      /** A fix changed (its state, a try, its result). */
      onFix: (listener: (fix: ProjectFix) => void) => () => void
    }
  }
  /** PDF export: make() draws the chat (or one reply and its question) in a hidden window and prints it,
   *  for a preview; save() asks where to put it. */
  pdf: {
    make: (chatId: string, messageId?: string) => Promise<Uint8Array>
    /** Called by the hidden print page once everything is drawn. */
    ready: () => void
    /** Saves into Downloads (like a browser download) and returns the file's path. */
    save: (name: string) => Promise<string | null>
    /** Opens File Explorer with the saved PDF selected. */
    show: (path: string) => Promise<void>
    discard: () => Promise<void>
  }
}

export const USAGE_URL = 'https://chatgpt.com/settings/usage'
export const CLAUDE_USAGE_URL = 'https://claude.ai/settings/usage'

export type PlanWho = 'chatgpt' | 'claude'
/** One window of a plan's limit (Claude's five_hour, seven_day…) as its service last reported it. */
export interface PlanWindow {
  /** 0 to 1 */
  used: number
  /** ms epoch */
  resetsAt?: number
  /** allowed, allowed_warning or rejected */
  status?: string
}
/**
 * One entry of the usage record (main/usageRecord.ts): a ChatGPT model call, or a Claude Code turn (its calls
 * summed). Sizes are characters of what was sent, by part, so what each part costs and how often it was used can be
 * read without asking a model.
 */
export interface UsageCall {
  at: number
  who: 'chatgpt' | 'claude'
  /** What it was for: chat, role:<name>, guest:workflow, a check's role, claude-code:build… */
  tag: string
  /** The reply it was a round of (its rounds share it), or the Claude Code turn's message. */
  reply?: string
  chat?: string
  /** Claude Code: model calls in the turn. */
  calls?: number
  input: number
  cached: number
  output: number
  ms?: number
  /** Claude Code's estimate at API prices. */
  costUsd?: number
  /** Characters sent by part: the set-up's parts, history (the conversation), ask (a turn's own message). */
  parts?: Record<string, number>
  /** Characters of tool specs offered, by pack (web: the service's web search, whose preamble the service adds). */
  tools?: Record<string, number>
  /** What the call used: pack.tool, with what it opened (skills.open_skill:design-ui); web.search. */
  used?: string[]
  /** How the reply it belongs to ended, when not as asked (a line of its own, or on a turn stopped before its result):
   *  failed, stopped by the user, blocked (a build step that could not go on), again (a build step's rework). */
  outcome?: UsageOutcome
}
export type UsageOutcome = 'failed' | 'stopped' | 'blocked' | 'again'
/**
 * One event of the app's event record (main/eventRecord.ts): a page opened, a feature used, a call to a paid service
 * (ok, time, dollars where it says), start-up (ms from the process's start), slow frames (n of them, the worst's ms, on
 * a page), a store's size on disk (n bytes) and a plan's limit reached (n: tokens spent in the window before it).
 */
export type AppEventKind = 'open' | 'use' | 'paid' | 'start' | 'slow' | 'disk' | 'limit'
export interface AppEvent {
  at: number
  kind: AppEventKind
  name: string
  ms?: number
  n?: number
  ok?: boolean
  usd?: number
}
/** What a plan's calls were for, summed (Settings › Usage). */
export interface UsageGroup {
  key: string
  label: string
  tokens: number
  calls: number
  costUsd?: number
  /** Tokens of its replies that did not end as asked (stopped, failed, blocked, reworked). */
  lost?: number
}
/** A plan's limit window, where it stands and when it would be full at the recent rate (main/forecast.ts). */
export interface PlanForecast {
  who: PlanWho
  window: string
  /** 0 to 1, estimated now; absent while the limit is not known (ChatGPT before its first refusal). */
  used?: number
  /** Where it would stand at its reset at the recent rate (ChatGPT's rolling window: where that rate holds it). */
  ahead?: number
  fullAt?: number
  resetsAt?: number
  /** ChatGPT: tokens spent in the last 5 hours, the limit learned from past refusals and how many there were. */
  spent?: number
  limit?: number
  hits?: number
}
/** One part a group's calls carried: its size, how often a reply used it, and what loading it when needed would change. */
export interface UsagePart {
  name: string
  label: string
  /** Characters per call that carried it (its text and its tools' specs). */
  chars: number
  /** Its tokens over the range, estimated from its characters. */
  tokens: number
  /** Replies (Claude Code: turns) that carried it. */
  replies: number
  /** Replies that used it, where use can be seen (a tool it brings, a block it asks for); absent: cannot be seen. */
  used?: number
  /** Tokens over the range it would save if opened only when a reply needs it (negative: keeping it costs less). */
  saving?: number
  /** Never used, and over enough replies that it is all but sure opening it when needed costs less. */
  idle?: boolean
}
export interface UsagePlan {
  who: PlanWho
  tokens: number
  cached: number
  calls: number
  costUsd?: number
  groups: UsageGroup[]
  /** Replies that did not end as asked, by how they ended: their tokens and how many. */
  lost: Partial<Record<UsageOutcome, { tokens: number; replies: number }>>
  /** Replies timed in the range, their time summed and the slowest (ms). */
  timed: number
  ms: number
  slowest: number
  /** Per day (per hour for one day), oldest first: label and totals. */
  steps: { label: string; tokens: number; calls: number }[]
}
export interface UsageSummary {
  days: number
  plans: UsagePlan[]
  /** The group looked into: its parts, biggest first. */
  focus?: { who: PlanWho; group: string; label: string; replies: number; calls: number; parts: UsagePart[] }
  /** Each plan limit: where it stands now and when it would be full at the recent rate. */
  forecast?: PlanForecast[]
}
/** A project's Analysis › Runs: one chat (with the Claude Code runs under it) and what it took over the range. */
export interface ProjectRun {
  chatId: string
  title: string
  /** Removed since: what it cost still counts. */
  removed?: boolean
  /** All its calls: tokens in and out, of them cached, calls, cost at API prices, replies or turns. */
  tokens: number
  cached: number
  calls: number
  costUsd: number
  replies: number
  /** Time spent replying (its replies' or turns' times summed) and the slowest one. */
  ms: number
  slowest: number
  /** What its tokens went on (build steps, checks, chats…), most first. */
  work: { label: string; tokens: number; costUsd: number }[]
}
/** What a step of a run was doing: reading the code, changing it, running something, looking at it, writing to the user, other. */
export type RunPhase = 'read' | 'edit' | 'run' | 'look' | 'say' | 'other'
/** One ask and what came of it (a reply, or a Claude Code turn). */
export interface RunTurn {
  at: number
  /** What was asked: the user's words, or a build step as "Step 2 of 3: …". */
  ask: string
  /** The answer's start, and how the turn ended. */
  answer: string
  state: 'done' | 'failed' | 'stopped' | 'blocked' | 'running'
  ms: number
  costUsd?: number
  calls?: number
  /** The Overseer's verdict on the step this turn did, with its reason. */
  check?: { verdict: string; why: string }
  /** Time by what it was doing, in order (a strip), and how many steps of each kind. */
  phases: { kind: RunPhase; ms: number }[]
  counts: Partial<Record<RunPhase, number>>
  /** What mattered on the way: commands with whether they passed, files changed (how often), pictures looked at. */
  moments: { at: number; kind: RunPhase; text: string; ok?: boolean; n?: number }[]
}
/** A run told whole: what it set out to do, how it ended, and each turn on the way (Analysis › Runs, opened). */
export interface RunStory {
  chatId: string
  title: string
  removed?: boolean
  /** The first ask and the last answer as plain lines ("\n" between them; a list item starts "- "). */
  goal: string
  result: { answer: string; state: RunTurn['state'] }
  turns: RunTurn[]
  /** The last pictures it looked at or made (screenshots, frames), small JPEGs as data URLs, oldest first. */
  pictures?: { at: number; src: string }[]
}
/** A run said in plain words by one small AI call, made only when the user asks, kept with the run. */
export interface RunWords {
  /** What was asked, and what came of it, a plain sentence each. */
  asked: string
  outcome: string
  /** Each thing asked for and whether it was met: by a check that ran, an Overseer's verdict, or only the run's own word. */
  points: { asked: string; status: 'met' | 'not_met' | 'unclear'; why: string; basis: 'checked' | 'verdict' | 'own_word' }[]
  /** The run's last turn it was made for: a later turn makes it stale. */
  for: number
}
/** Analysis › Features: each built-in feature's use and what it carries while on, and the pages opened. */
export interface FeatureUse {
  key: keyof Features
  on: boolean
  /** Replies that carried its parts and that used them, and its tokens on those calls (ChatGPT plan). */
  replies: number
  used: number
  tokens: number
  /** Times it was opened or asked for, and the latest. */
  opens: number
  seenAt?: number
}
export interface FeaturesSummary {
  features: FeatureUse[]
  /** Pages, panels and features opened, most first. */
  pages: { kind: 'open' | 'use'; name: string; n: number; seenAt: number }[]
  /** The first day the event record has (opens are counted from then). */
  since?: string
}
/** Analysis › Costs: paid services by name (dollars only where their answer gave them), per day, and Claude Code's API-price estimate. */
export interface CostsSummary {
  /** where: the files its project's code calls it from (a service found in the code). */
  services: { id: string; name: string; site?: string; calls: number; fails: number; ms: number; slowest: number; usd: number; where?: string[] }[]
  perDay: { day: string; calls: number; usd: number }[]
  claude: { usd: number; tokens: number }
}
/** A paid service a project's code calls, found in its files: where (the files), and whether only its server calls it. */
export interface FoundService {
  id: string
  name: string
  site: string
  where: string[]
  server: boolean
}
/** A part of Plotter's data folder by what it is: your work, caches, downloaded tools, sign-ins and site data, the other copy's. */
export interface DiskGroup {
  kind: 'work' | 'caches' | 'tools' | 'site' | 'other'
  bytes: number
  items: { name: string; bytes: number }[]
}
/** Analysis › Disk: the data folder now, by part, and its size per day of the range (from the daily snapshot). */
export interface DiskSummary {
  groups: DiskGroup[]
  perDay: { day: string; bytes: number }[]
}
/** A project's Analysis: its folder (its newest Claude Code chat's), and whether its app keeps a record there. */
export interface ProjectAnalysisState {
  folder: string | null
  recording: boolean
  /** Its start-code budget (npm run budget; null: it has none), with the last check its record kept. */
  budget: { last?: { kb: number; budget: number; at: number } } | null
}
/** What a project's app recorded opening (pages) and using (features), most first, with when last. */
export interface AppFeatures {
  pages: { name: string; n: number; lastAt: number }[]
  features: { name: string; n: number; lastAt: number }[]
}
/** A project's folder by its top entries (rebuildable: git ignores it, its tools make it again), and the app's data per day. */
export interface AppDisk {
  parts: { name: string; bytes: number; rebuildable: boolean }[]
  perDay: { day: string; bytes: number }[]
}
/** The start-code budget's answer: the first screen's script against its limit (kB), or why it could not run. */
export type BudgetCheck = { kb: number; budget: number; at: number } | { error: string }
/** Times summed from the records: how many, the usual (mean) and the slowest, in ms. */
export interface Timing {
  n: number
  usual: number
  slowest: number
}
/** Analysis › Speed: start-up, slow frames by page, and how long replies took. */
export interface SpeedSummary {
  /** From the process's start to the window ready, and to its first paint. */
  window: Timing
  paint: Timing
  /** The window's usual start-up per day of the range (0: not started that day). */
  perDay: { day: string; ms: number }[]
  /** Long frames (over 50 ms) by the page they happened on, most first, with the worst. */
  slow: { name: string; frames: number; worst: number }[]
  /** A ChatGPT reply (its rounds) and a Claude Code turn. */
  replies: { chatgpt: Timing; claude: Timing }
}
export interface PlanUsage {
  /** Plan sharing reports no usage: only when the limit was hit (cleared by the next call that goes through), and
   *  the tokens Plotter itself sent in the last 5 hours and 7 days. */
  chatgpt: { limitAt?: number; spent5h: number; spentWeek: number }
  /** What Claude Code last reported with a run (at: when), each window by its name. */
  claude: { at?: number; status?: string; windows: Record<string, PlanWindow> }
}
