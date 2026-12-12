import type { ClaudeCodeUpdate, ProjectFix, SideDelivery, TrackBuild } from '../shared/api'
import type { FollowRun, Route, WorkflowOp } from '../shared/workflow'

/** Events the main process sends to the window from deep inside a reply (set up once by index.ts). */
let emitter: (channel: string, payload: unknown) => void = () => undefined

export function setAppEmitter(fn: (channel: string, payload: unknown) => void): void {
  emitter = fn
}

/** The asset library changed (an import, the AI sorting it, a rename or removal). */
export const assetsChanged = (): void => emitter('assets:changed', {})

/** One chat sent something to the chat beside it. */
export const deliverToSide = (d: SideDelivery): void => emitter('side:deliver', d)

/** An app Plotter started in a folder began or ended. */
export const appChanged = (folder: string): void => emitter('app:changed', folder)

/** A project's chats or decisions changed. */
export const projectsChanged = (): void => emitter('projects:changed', {})

/** Something was saved to a design kit (by a chat, Claude Code or you); the main process can listen too. */
const kitWatchers = new Set<() => void>()
export const onKitsChanged = (fn: () => void): (() => void) => (kitWatchers.add(fn), () => void kitWatchers.delete(fn))
export const kitsChanged = (kitId: string): void => {
  emitter('kits:changed', { kitId })
  for (const w of kitWatchers) w()
}

/** A Claude Code run reported (for runs started with no click to report through: a build's feel work its standard woke). */
export const claudeCodeUpdated = (u: ClaudeCodeUpdate): void => emitter('claudeCode:update', u)

/** A study's reference standard was saved: a build's feel work waiting on it may start. */
const standardWatchers = new Set<(studyId: string) => void>()
export const onStandardSaved = (fn: (studyId: string) => void): (() => void) => (standardWatchers.add(fn), () => void standardWatchers.delete(fn))
export const standardSaved = (studyId: string): void => {
  for (const w of standardWatchers) w(studyId)
}

/** Files brought into a project were recorded with their licences: a build's stand-ins to find may have changed. */
const recordWatchers = new Set<(folder: string) => void>()
export const onAssetsRecorded = (fn: (folder: string) => void): (() => void) => (recordWatchers.add(fn), () => void recordWatchers.delete(fn))
export const assetsRecorded = (folder: string): void => {
  for (const w of recordWatchers) w(folder)
}

/** A role was made, changed or grew. */
export const rolesChanged = (): void => emitter('roles:changed', {})

/** The company's name or org chart changed. */
export const companyChanged = (): void => emitter('company:changed', {})

/** The chat beside a page did something on it (the window applies what it keeps itself, e.g. the theme, and refreshes the page). */
export const pageActed = (action: string, args: unknown[]): void => emitter('page:acted', { action, args })

/** A to-do was added, changed or removed (on a page, or by a chat). */
export const todosChanged = (): void => emitter('todos:changed', {})

/** A prototype was drafted or changed by a chat, or painted (the panel showing it reloads). */
/** A prototype changed; fromFlow when it only followed a hand edit on its flow (the panel stays on the flow then). */
export const prototypeChanged = (id: string, fromFlow?: boolean): void => emitter('prototype:changed', { id, ...(fromFlow ? { fromFlow: true } : {}) })

/** A chat's research changed (a reference kept, a section written, an idea picked). */
export const researchChanged = (id: string, chatId: string): void => emitter('research:changed', { id, chatId })

/** A chat's playable sample was made or replaced. */
export const sampleChanged = (chatId: string): void => emitter('sample:changed', { chatId })

/** A chat's flow was drawn or changed by a reply (the Build panel showing it reloads). */
/** A flow changed; followed when it only took in the prototype's screens (the panel stays where it is then). */
export const flowChanged = (id: string, chatId: string, followed?: boolean): void => emitter('flow:changed', { id, chatId, ...(followed ? { followed: true } : {}) })

/** The Lab's ideas, a test's progress or its result changed. */
export const labChanged = (): void => emitter('lab:changed', {})

/** Skills were added, changed or removed (in the Market, or by a chat). */
const skillWatchers = new Set<() => void>()
export const onSkillsChanged = (fn: () => void): (() => void) => (skillWatchers.add(fn), () => void skillWatchers.delete(fn))
export const skillsChanged = (): void => {
  emitter('skills:changed', {})
  for (const w of skillWatchers) w()
}

/** Plugins were added, changed or removed. */
export const pluginsChanged = (): void => emitter('plugins:changed', {})

/** A chat wants to use a tool that needs the user's OK. */
export const askApproval = (ask: unknown): void => emitter('approval:ask', ask)

/** A workflow changed (the mapper drew, or you edited it): the windows play the changes. */
export const workflowOps = (e: { workflowId: string; ops: WorkflowOp[] }): void => emitter('workflow:ops', e)

/** A run of a workflow being followed moved on, got a note or ended. */
export const workflowRun = (e: { workflowId: string; run: FollowRun; routes?: Route[] }): void => emitter('workflow:run', e)

/** A followed step started or stopped waiting for the user (open: they clicked its notification). */
export const needsYou = (e: { chatId: string; needs: string | null; open?: boolean }): void => emitter('chats:needsYou', e)

/** A project's fix changed (Fix it on its Analysis tab). */
export const fixChanged = (fix: ProjectFix): void => emitter('analysis:fix', fix)

/** A track build changed (a track started, was checked, merged or waits for the user). */
export const tracksChanged = (build: TrackBuild): void => emitter('tracks:changed', build)
