import type { FollowRun, WorkflowOp } from '../../shared/workflow'
import { MIRROR_BRIDGE_BACK, type ApprovalAsk, type AuthState, type BrowserDownload, type BrowserMirror, type ChatMessage, type ClaudeCodeUpdate, type PlanUsage, type PlotterApi, type ProjectFix, type TrackBuild, type PythonStatus, type ReplyEvent, type SideDelivery, type SpeechStatus, type TerminalSession } from '../../shared/api'

/**
 * Development only: when the UI is opened in an ordinary browser (no Electron preload), stand in for
 * window.plotter by calling the running Plotter process over its dev bridge (main/devBridge.ts).
 */

const BRIDGE = 'http://127.0.0.1:5199'

function encode(a: unknown): unknown {
  if (a instanceof Float32Array) {
    const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength)
    let s = ''
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return { $f32: btoa(s) }
  }
  return a
}

async function call<T>(channel: string, ...args: unknown[]): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BRIDGE}/rpc`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channel, args: args.map(encode) }) })
  } catch {
    throw new Error('Plotter’s dev process is not running (start it with npm run dev:browser).')
  }
  const body = (await res.json()) as { ok: boolean; result?: T; error?: string }
  if (!body.ok) throw new Error(body.error)
  return body.result as T
}

const listeners = {
  auth: new Set<(s: AuthState) => void>(),
  reply: new Set<(e: ReplyEvent) => void>(),
  speech: new Set<(s: SpeechStatus) => void>(),
  python: new Set<(s: PythonStatus) => void>(),
  claudeCode: new Set<(u: ClaudeCodeUpdate) => void>(),
  claudeShared: new Set<(e: { chatId: string; message: ChatMessage }) => void>(),
  prototype: new Set<(e: { id: string }) => void>(),
  sample: new Set<(e: { chatId: string }) => void>(),
  research: new Set<(e: { id: string; chatId: string }) => void>(),
  flow: new Set<(e: { id: string; chatId: string }) => void>(),
  side: new Set<(d: SideDelivery) => void>(),
  projects: new Set<() => void>(),
  kits: new Set<(kitId: string) => void>(),
  roles: new Set<() => void>(),
  company: new Set<() => void>(),
  pageActed: new Set<(e: { action: string; args: unknown[] }) => void>(),
  lab: new Set<() => void>(),
  effects: new Set<() => void>(),
  pixel: new Set<(e: { path: string; modified: number }) => void>(),
  todos: new Set<() => void>(),
  plan: new Set<(u: PlanUsage) => void>(),
  terminalData: new Set<(d: { id: string; data: string }) => void>(),
  terminalExit: new Set<(d: { id: string }) => void>(),
  browserOpen: new Set<(url: string, chat: string | null) => void>(),
  browserWork: new Set<(chat: string) => void>(),
  browserAgent: new Set<(a: { who: string; what: string }) => void>(),
  browserDownloads: new Set<(list: BrowserDownload[]) => void>(),
  browserMirror: new Set<(m: BrowserMirror) => void>(),
  skills: new Set<() => void>(),
  plugins: new Set<() => void>(),
  approval: new Set<(a: ApprovalAsk) => void>(),
  workflow: new Set<(e: { workflowId: string; ops: WorkflowOp[] }) => void>(),
  workflowRun: new Set<(e: { workflowId: string; run: FollowRun }) => void>(),
  needsYou: new Set<(e: { chatId: string; needs: string | null; open?: boolean }) => void>(),
  fix: new Set<(f: ProjectFix) => void>(),
  tracks: new Set<(b: TrackBuild) => void>(),
  app: new Set<(folder: string) => void>(),
  assets: new Set<() => void>()
}

/** The replies and shells this window follows: a restarted back end has lost them, so they end here when it is back
 * (else a reply waits on "Thinking" and a tab shows a shell that is gone). */
const liveReplies = new Set<string>()
const shells = new Set<string>()
const RESTARTED = 'Cut off: Plotter’s back end restarted.'

function endLost(): void {
  for (const requestId of liveReplies) listeners.reply.forEach((l) => l({ requestId, type: 'error', code: 'restarted', message: RESTARTED }))
  liveReplies.clear()
  void call<{ id: string }[]>('terminal:list')
    .then((list) => {
      const alive = new Set(list.map((s) => s.id))
      for (const id of [...shells])
        if (!alive.has(id)) {
          shells.delete(id)
          listeners.terminalExit.forEach((l) => l({ id }))
        }
    })
    .catch(() => undefined)
}

export function installDevBridge(): void {
  if (window.plotter) return
  const events = new EventSource(`${BRIDGE}/events`)
  // connected again after a drop (main restarted): replies and shells it lost end, and the browser pane says its size
  // and opens its page there anew
  let connected = false
  events.addEventListener('open', () => {
    if (connected) {
      endLost()
      window.dispatchEvent(new Event(MIRROR_BRIDGE_BACK))
    }
    connected = true
  })
  events.addEventListener('reply:event', (e) => {
    const ev = JSON.parse((e as MessageEvent).data) as ReplyEvent
    if (ev.type === 'done' || ev.type === 'error') liveReplies.delete(ev.requestId)
    listeners.reply.forEach((l) => l(ev))
  })
  events.addEventListener('python:status', (e) => listeners.python.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('claudeCode:update', (e) => listeners.claudeCode.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('research:changed', (e) => listeners.research.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('sample:changed', (e) => listeners.sample.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('prototype:changed', (e) => listeners.prototype.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('flow:changed', (e) => listeners.flow.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('assets:changed', () => listeners.assets.forEach((l) => l()))
  events.addEventListener('claudeCode:shared', (e) => listeners.claudeShared.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('side:deliver', (e) => listeners.side.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('auth:changed', (e) => listeners.auth.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('projects:changed', () => listeners.projects.forEach((l) => l()))
  events.addEventListener('company:changed', () => listeners.company.forEach((l) => l()))
  events.addEventListener('page:acted', (e) => listeners.pageActed.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('lab:changed', () => listeners.lab.forEach((l) => l()))
  events.addEventListener('effects:changed', () => listeners.effects.forEach((l) => l()))
  events.addEventListener('pixel:changed', (e) => listeners.pixel.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('todos:changed', () => listeners.todos.forEach((l) => l()))
  events.addEventListener('plan:changed', (e) => listeners.plan.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('terminal:data', (e) => listeners.terminalData.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('terminal:exit', (e) => {
    const ev = JSON.parse((e as MessageEvent).data) as { id: string }
    shells.delete(ev.id)
    listeners.terminalExit.forEach((l) => l(ev))
  })
  events.addEventListener('browser:open', (e) => {
    const p = JSON.parse((e as MessageEvent).data) as { url: string; chatId?: string | null }
    listeners.browserOpen.forEach((l) => l(p.url, p.chatId ?? null))
  })
  events.addEventListener('browser:work', (e) => listeners.browserWork.forEach((l) => l(String(JSON.parse((e as MessageEvent).data).chatId))))
  events.addEventListener('browser:agent', (e) => listeners.browserAgent.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('browser:downloads', (e) => listeners.browserDownloads.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('browser:mirror', (e) => listeners.browserMirror.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('skills:changed', () => listeners.skills.forEach((l) => l()))
  events.addEventListener('plugins:changed', () => listeners.plugins.forEach((l) => l()))
  events.addEventListener('approval:ask', (e) => listeners.approval.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('roles:changed', () => listeners.roles.forEach((l) => l()))
  events.addEventListener('kits:changed', (e) => listeners.kits.forEach((l) => l(JSON.parse((e as MessageEvent).data).kitId)))
  events.addEventListener('workflow:ops', (e) => listeners.workflow.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('workflow:run', (e) => listeners.workflowRun.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('chats:needsYou', (e) => listeners.needsYou.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('app:changed', (e) => listeners.app.forEach((l) => l(String(JSON.parse((e as MessageEvent).data)))))
  events.addEventListener('tracks:changed', (e) => listeners.tracks.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('analysis:fix', (e) => listeners.fix.forEach((l) => l(JSON.parse((e as MessageEvent).data))))
  events.addEventListener('speech:status', (e) => listeners.speech.forEach((l) => l(JSON.parse((e as MessageEvent).data))))

  const api: PlotterApi = {
    auth: {
      state: () => call('auth:state'),
      signIn: () => call('auth:signIn'),
      cancelSignIn: () => call('auth:cancelSignIn'),
      signOut: () => call('auth:signOut'),
      markWelcomeSeen: () => call('auth:welcomeSeen'),
      onChanged: (l) => {
        listeners.auth.add(l)
        return () => listeners.auth.delete(l)
      }
    },
    model: () => call('model'),
    projects: {
      list: () => call('projects:list'),
      create: (name) => call('projects:create', name),
      rename: (id, name) => call('projects:rename', id, name),
      remove: (id) => call('projects:remove', id),
      setDecisions: (id, list) => call('projects:setDecisions', id, list),
      setKit: (id, kitId) => call('projects:setKit', id, kitId),
      setBrand: (id, brandId) => call('projects:setBrand', id, brandId),
      setKinds: (id, kinds) => call('projects:setKinds', id, kinds),
      setScope: (id, scope) => call('projects:setScope', id, scope),
      pickRule: (id, topic, ruleId) => call('projects:pickRule', id, topic, ruleId),
      kinds: (id) => call('projects:kinds', id),
      way: (id) => call('projects:way', id),
      markWay: (id, stepId, mark) => call('projects:markWay', id, stepId, mark),
      setWay: (id, workflowId) => call('projects:setWay', id, workflowId),
      ways: () => call('projects:ways'),
      release: (id) => call('projects:release', id),
      releaseRun: (id, slow) => call('projects:releaseRun', id, slow),
      releaseConfirm: (id, checkId, yes) => call('projects:releaseConfirm', id, checkId, yes),
      releaseRisk: (id, checkId, why) => call('projects:releaseRisk', id, checkId, why),
      setRole: (id, deployment) => call('projects:setRole', id, deployment),
      recruit: (id) => call('projects:recruit', id),
      hire: (id, pick) => call('projects:hire', id, pick),
      removeRole: (id, roleId) => call('projects:removeRole', id, roleId),
      onChanged: (l) => {
        listeners.projects.add(l)
        return () => listeners.projects.delete(l)
      }
    },
    images: {
      status: () => call('images:status'),
      setKey: (key, provider) => call('images:setKey', key, provider),
      clearKey: (provider) => call('images:clearKey', provider),
      setOptions: (patch) => call('images:setOptions', patch),
      setOn: (on) => call('images:setOn', on),
      icons: () => call('images:icons'),
      addCustom: (p) => call('images:addCustom', p),
      removeCustom: (id) => call('images:removeCustom', id)
    },
    library: {
      list: () => call('library:list'),
      get: (ref) => call('library:get', ref)
    },
    team: {
      next: (chatId, history, turnsLeft) => call('team:next', chatId, history, turnsLeft),
      route: (chatId, history) => call('team:route', chatId, history),
      also: (chatId, history, spoke) => call('team:also', chatId, history, spoke),
      suggest: (purpose) => call('team:suggest', purpose)
    },
    page: {
      onActed: (l) => {
        listeners.pageActed.add(l)
        return () => listeners.pageActed.delete(l)
      }
    },
    company: {
      get: () => call('company:get'),
      list: () => call('company:list'),
      create: (name, about) => call('company:create', name, about),
      setAbout: (about) => call('company:setAbout', about),
      switchTo: (id) => call('company:switchTo', id),
      remove: (id) => call('company:remove', id),
      rename: (name) => call('company:rename', name),
      place: (roleId, reportsTo) => call('company:place', roleId, reportsTo),
      labelLine: (roleId, label) => call('company:labelLine', roleId, label),
      setPrefer: (prefer) => call('company:setPrefer', prefer),
      link: (link) => call('company:link', link),
      unlink: (id) => call('company:unlink', id),
      onChanged: (l) => {
        listeners.company.add(l)
        return () => listeners.company.delete(l)
      }
    },
    terminal: {
      open: (cwd, cols, rows) => call<TerminalSession>('terminal:open', cwd, cols, rows).then((s) => (shells.add(s.id), s)),
      list: () => call<(TerminalSession & { screen: string })[]>('terminal:list').then((list) => (list.forEach((s) => shells.add(s.id)), list)),
      write: (id, data) => call('terminal:write', id, data),
      resize: (id, cols, rows) => call('terminal:resize', id, cols, rows),
      close: (id) => (shells.delete(id), call('terminal:close', id)),
      onData: (l) => {
        listeners.terminalData.add(l)
        return () => listeners.terminalData.delete(l)
      },
      onExit: (l) => {
        listeners.terminalExit.add(l)
        return () => listeners.terminalExit.delete(l)
      }
    },
    browser: {
      capture: (id) => call('browser:capture', id),
      captureUrl: (url, width, height) => call('browser:captureUrl', url, width, height),
      saveMarkup: (dataUrl) => call('browser:saveMarkup', dataUrl),
      show: (url) => call('browser:show', url),
      onDownloads: (l) => {
        listeners.browserDownloads.add(l)
        return () => listeners.browserDownloads.delete(l)
      },
      downloads: () => call('browser:downloadList'),
      answerDownload: (id, ok, always) => call('browser:downloadAnswer', id, ok, always),
      downloadSites: () => call('browser:downloadSites'),
      removeDownloadSite: (host) => call('browser:downloadSiteRemove', host),
      dismissDownload: (id) => call('browser:downloadDismiss', id),
      showDownload: (id) => call('browser:downloadShow', id),
      onOpen: (l) => {
        listeners.browserOpen.add(l)
        return () => listeners.browserOpen.delete(l)
      },
      onWork: (l) => {
        listeners.browserWork.add(l)
        return () => listeners.browserWork.delete(l)
      },
      report: (state) => call('browser:state', state),
      // dev mode: pages are iframes, whose keys the pane listens to itself
      onMarkShortcut: () => () => undefined,
      onAgent: (l) => {
        listeners.browserAgent.add(l)
        return () => listeners.browserAgent.delete(l)
      },
      onMirror: (l) => {
        listeners.browserMirror.add(l)
        return () => listeners.browserMirror.delete(l)
      },
      mirrorSize: (width, height, scale) => call('browser:mirrorSize', width, height, scale),
      mirrorInput: (input) => call('browser:mirrorInput', input)
    },
    todos: {
      list: (filter) => call('todos:list', filter),
      save: (todo) => call('todos:save', todo),
      remove: (id) => call('todos:remove', id),
      onChanged: (listener) => {
        listeners.todos.add(listener)
        return () => listeners.todos.delete(listener)
      }
    },
    research: {
      forChat: (chatId) => call('research:forChat', chatId),
      pick: (id, ideaId, pick) => call('research:pick', id, ideaId, pick),
      still: (name) => call('research:still', name),
      refs: () => call('research:refs'),
      removeRef: (id, refId) => call('research:removeRef', id, refId),
      onChanged: (l) => {
        listeners.research.add(l)
        return () => listeners.research.delete(l)
      }
    },
    sample: {
      get: (chatId) => call('sample:get', chatId),
      onChanged: (l) => {
        listeners.sample.add(l)
        return () => listeners.sample.delete(l)
      }
    },
    prototype: {
      list: (chatId) => call('prototype:list', chatId),
      get: (id) => call('prototype:get', id),
      save: (p) => call('prototype:save', p),
      create: (input) => call('prototype:create', input),
      paint: (id, screen, outline) => call('prototype:paint', id, screen, outline),
      setUp: (id) => call('prototype:setUp', id),
      versions: (id) => call('prototype:versions', id),
      saveVersion: (id, name) => call('prototype:saveVersion', id, name),
      restore: (id, n) => call('prototype:restore', id, n),
      renameVersion: (id, n, name) => call('prototype:renameVersion', id, n, name),
      onChanged: (l) => {
        listeners.prototype.add(l)
        return () => listeners.prototype.delete(l)
      }
    },
    build: {
      list: (filter) => call('build:list', filter)
    },
    assets: {
      find: (query, kind) => call('assets:find', query, kind),
      aiFind: (query, kind) => call('assets:aiFind', query, kind),
      counts: () => call('assets:counts'),
      data: (id) => call('assets:data', id),
      thumb: (id) => call('assets:thumb', id),
      import: (files, later) => call('assets:import', files, later),
      packs: () => call('assets:packs'),
      matchSounds: (pack) => call('assets:matchSounds', pack),
      organize: (ids) => call('assets:organize', ids),
      update: (id, patch) => call('assets:update', id, patch),
      remove: (id) => call('assets:remove', id),
      makeStatus: () => call('assets:makeStatus'),
      make: (kind, about, look, styleOf, using) => call('assets:make', kind, about, look, styleOf, using),
      keep: (draft) => call('assets:keep', draft),
      onChanged: (l) => {
        listeners.assets.add(l)
        return () => listeners.assets.delete(l)
      }
    },
    flow: {
      list: (chatId) => call('flow:list', chatId),
      get: (id) => call('flow:get', id),
      save: (f) => call('flow:save', f),
      adopt: (protoId) => call('flow:adopt', protoId),
      versions: (id) => call('flow:versions', id),
      saveVersion: (id, name) => call('flow:saveVersion', id, name),
      restore: (id, n) => call('flow:restore', id, n),
      renameVersion: (id, n, name) => call('flow:renameVersion', id, n, name),
      onChanged: (l) => {
        listeners.flow.add(l)
        return () => listeners.flow.delete(l)
      }
    },
    stack: {
      state: (projectId) => call('stack:state', projectId),
      use: (projectId, toolId, on) => call('stack:use', projectId, toolId, on),
      tools: () => call('stack:tools'),
      icons: () => call('stack:icons'),
      dismiss: (projectId, toolId) => call('stack:dismiss', projectId, toolId),
      waitingOn: (projectId) => call('stack:waitingOn', projectId),
      saveKey: (partId, key) => call('stack:saveKey', partId, key),
      found: () => call('stack:found'),
      find: (ask, group) => call('stack:find', ask, group),
      keepFound: (tool, projectId) => call('stack:keepFound', tool, projectId),
      forgetFound: (id) => call('stack:forgetFound', id)
    },
    pixel: {
      list: () => call('pixel:list'),
      open: (path) => call('pixel:open', path),
      save: (path, data) => call('pixel:save', path, data),
      newPath: (folder, name) => call('pixel:newPath', folder, name),
      pick: () => call('pixel:pick'),
      export: (path, options) => call('pixel:export', path, options),
      reveal: (path) => call('pixel:reveal', path),
      watch: (path) => call('pixel:watch', path),
      onChanged: (l) => {
        listeners.pixel.add(l)
        return () => listeners.pixel.delete(l)
      }
    },
    lab: {
      get: () => call('lab:get'),
      add: (idea) => call('lab:add', idea),
      update: (id, change) => call('lab:update', id, change),
      remove: (id) => call('lab:remove', id),
      startProject: (id) => call('lab:startProject', id),
      buildFolder: (id) => call('lab:buildFolder', id),
      built: (id, chatId) => call('lab:built', id, chatId),
      setCapture: (on) => call('lab:setCapture', on),
      estimate: (test) => call('lab:estimate', test),
      run: (id, test) => call('lab:run', id, test),
      stop: (id) => call('lab:stop', id),
      keep: (id, draft) => call('lab:keep', id, draft),
      keepNew: (kind, draft) => call('lab:keepNew', kind, draft),
      toInbox: (ids) => call('lab:toInbox', ids),
      media: (name) => call('lab:media', name),
      undo: (joinId) => call('lab:undo', joinId),
      onChanged: (l) => {
        listeners.lab.add(l)
        return () => listeners.lab.delete(l)
      }
    },
    roles: {
      list: () => call('roles:list'),
      save: (role) => call('roles:save', role),
      remove: (id) => call('roles:remove', id),
      draft: (input) => call('roles:draft', input),
      interview: (messages) => call('roles:interview', messages),
      suggestTools: (id) => call('roles:suggestTools', id),
      kit: (id) => call('roles:kit', id),
      link: (id, kind, ref, on) => call('roles:link', id, kind, ref, on),
      suggestMore: (id) => call('roles:suggestMore', id),
      dismissIdea: (id, name) => call('roles:dismissIdea', id, name),
      grantWish: (id, tool, give) => call('roles:grantWish', id, tool, give),
      combineDraft: (a, b) => call('roles:combineDraft', a, b),
      combine: (a, b, draft) => call('roles:combine', a, b, draft),
      restore: (id) => call('roles:restore', id),
      combineSuggestions: () => call('roles:combineSuggestions'),
      dismissCombo: (a, b) => call('roles:dismissCombo', a, b),
      onChanged: (l) => {
        listeners.roles.add(l)
        return () => listeners.roles.delete(l)
      }
    },
    parts: {
      list: () => call('parts:list'),
      files: (id) => call('parts:files', id),
      remove: (id) => call('parts:remove', id),
      openFolder: (id) => call('parts:openFolder', id)
    },
    app: {
      panel: (chatId, projectId) => call('app:panel', chatId, projectId),
      start: (folder, launch) => call('app:start', folder, launch),
      stop: (folder) => call('app:stop', folder),
      restart: (folder) => call('app:restart', folder),
      covers: (ids) => call('app:covers', ids),
      onChanged: (l) => (listeners.app.add(l), () => void listeners.app.delete(l))
    },
    tracks: {
      plan: (studyId) => call('tracks:plan', studyId),
      start: (studyId, again) => call('tracks:start', studyId, again),
      get: (id) => call('tracks:get', id),
      again: (id, trackId) => call('tracks:again', id, trackId),
      leave: (id, trackId) => call('tracks:leave', id, trackId),
      findAssets: (id) => call('tracks:findAssets', id),
      onChanged: (l) => (listeners.tracks.add(l), () => void listeners.tracks.delete(l))
    },
    studies: {
      list: () => call('studies:list'),
      remove: (id) => call('studies:remove', id),
      startProject: (id) => call('studies:startProject', id),
      windows: () => call('studies:windows'),
      play: (window, part) => call('studies:play', window, part),
      readCode: (folder, part, without) => call('studies:readCode', folder, part, without),
      downloaded: () => call('studies:downloaded'),
      pick: (id, findingId, pick) => call('studies:pick', id, findingId, pick),
      breakdown: (id, change) => call('studies:breakdown', id, change),
      interpret: (id) => call('studies:interpret', id),
      frame: (name) => call('studies:frame', name),
      assets: (id) => call('studies:assets', id),
      asset: (id, path) => call('studies:asset', id, path)
    },
    effects: {
      list: () => call('effects:list'),
      remove: (id) => call('effects:remove', id),
      removeWay: (id, wayId) => call('effects:removeWay', id, wayId),
      onChanged: (listener) => {
        listeners.effects.add(listener)
        return () => listeners.effects.delete(listener)
      }
    },
    perf: {
      get: () => call('perf:get'),
      saveRule: (rule) => call('perf:saveRule', rule),
      saveBudget: (budget) => call('perf:saveBudget', budget),
      savePattern: (pattern) => call('perf:savePattern', pattern),
      remove: (kind, id) => call('perf:remove', kind, id)
    },
    brands: {
      list: () => call('brands:list'),
      get: (id) => call('brands:get', id),
      create: (name, copyFrom) => call('brands:create', name, copyFrom),
      update: (id, patch) => call('brands:update', id, patch),
      remove: (id) => call('brands:remove', id),
      setDefault: (id) => call('brands:setDefault', id),
      saveRule: (id, rule) => call('brands:saveRule', id, rule),
      removeRule: (id, ruleId) => call('brands:removeRule', id, ruleId)
    },
    kits: {
      list: () => call('kits:list'),
      get: (id) => call('kits:get', id),
      create: (name, copyFrom) => call('kits:create', name, copyFrom),
      update: (id, patch) => call('kits:update', id, patch),
      remove: (id) => call('kits:remove', id),
      setDefault: (id) => call('kits:setDefault', id),
      saveRule: (id, rule) => call('kits:saveRule', id, rule),
      removeRule: (id, ruleId) => call('kits:removeRule', id, ruleId),
      saveComponent: (id, c) => call('kits:saveComponent', id, c),
      removeComponent: (id, cid) => call('kits:removeComponent', id, cid),
      openFolder: (id) => call('kits:openFolder', id),
      usage: (id) => call('kits:usage', id),
      versionCode: (id, cid, v) => call('kits:versionCode', id, cid, v),
      restoreVersion: (id, cid, v) => call('kits:restoreVersion', id, cid, v),
      addUseWhen: (id, cid, situation) => call('kits:addUseWhen', id, cid, situation),
      addFromReply: (projectId, piece, chatTitle) => call('kits:addFromReply', projectId, piece, chatTitle),
      projectState: (projectId) => call('kits:projectState', projectId),
      compare: (projectId, changeId) => call('kits:compare', projectId, changeId),
      take: (projectId, changeId, merged) => call('kits:take', projectId, changeId, merged),
      skip: (projectId, changeId) => call('kits:skip', projectId, changeId),
      mergeWithAI: (projectId, changeId) => call('kits:mergeWithAI', projectId, changeId),
      offer: (projectId, key, asVariant) => call('kits:offer', projectId, key, asVariant),
      dropOwn: (projectId, key) => call('kits:dropOwn', projectId, key),
      onChanged: (l) => {
        listeners.kits.add(l)
        return () => listeners.kits.delete(l)
      }
    },
    onSideDelivery: (l) => {
      listeners.side.add(l)
      return () => listeners.side.delete(l)
    },
    chats: {
      list: () => call('chats:list'),
      get: (id) => call('chats:get', id),
      save: (chat) => call('chats:save', chat),
      remove: (id) => call('chats:remove', id),
      removeAll: () => call('chats:removeAll'),
      update: (id, patch) => call('chats:update', id, patch),
      onNeedsYou: (l) => (listeners.needsYou.add(l), () => void listeners.needsYou.delete(l)),
      title: (userText, replyText) => call('chats:title', userText, replyText),
      suggest: (kind, userText, replyText, chatId) => call('chats:suggest', kind, userText, replyText, chatId),
    },
    workflow: {
      list: (filter) => call('workflow:list', filter),
      get: (id) => call('workflow:get', id),
      create: (input) => call('workflow:create', input),
      apply: (id, edits) => call('workflow:apply', id, edits),
      remove: (id) => call('workflow:remove', id),
      undo: (id, redo) => call('workflow:undo', id, redo),
      undoInfo: (id) => call('workflow:undoInfo', id),
      note: (id, seen, copyId, point) => call('workflow:note', id, seen, copyId, point),
      importFile: (text, projectId) => call('workflow:import', text, projectId),
      check: () => call('workflow:check'),
      runCheck: () => call('workflow:runCheck'),
      applyChange: (id) => call('workflow:applyChange', id),
      dismissChange: (id) => call('workflow:dismissChange', id),
      follow: (id, change) => call('workflow:follow', id, change),
      onRun: (listener) => {
        listeners.workflowRun.add(listener)
        return () => listeners.workflowRun.delete(listener)
      },
      onOps: (listener) => {
        listeners.workflow.add(listener)
        return () => listeners.workflow.delete(listener)
      }
    },
    reply: {
      send: (request) => (liveReplies.add(request.requestId), call('reply:send', request)),
      stop: (requestId) => call('reply:stop', requestId),
      onEvent: (l) => {
        listeners.reply.add(l)
        return () => listeners.reply.delete(l)
      }
    },
    features: {
      get: () => call('features:get'),
      set: (patch) => call('features:set', patch)
    },
    proofRules: {
      get: () => call('proofRules:get'),
      set: (rules) => call('proofRules:set', rules)
    },
    decided: {
      you: () => call('decided:you'),
      setYou: (list) => call('decided:setYou', list),
      apply: (chatId, items, msgId) => call('decided:apply', chatId, items, msgId)
    },
    connectors: {
      list: () => call('connectors:list'),
      setGoogleClient: (id, secret) => call('connectors:setGoogleClient', id, secret),
      setNotionToken: (token) => call('connectors:setNotionToken', token),
      connect: (id) => call('connectors:connect', id),
      disconnect: (id) => call('connectors:disconnect', id),
      setEnabled: (id, on) => call('connectors:setEnabled', id, on)
    },
    python: {
      status: () => call('python:status'),
      onStatus: (listener) => {
        listeners.python.add(listener)
        return () => listeners.python.delete(listener)
      }
    },
    market: {
      list: () => call('market:list'),
      save: (tool) => call('market:save', tool),
      remove: (id) => call('market:remove', id),
      setConnected: (id, on) => call('market:setConnected', id, on),
      check: (id) => call('market:check', id),
      setApproval: (id, level) => call('market:setApproval', id, level),
      signIn: (id) => call('market:signIn', id),
      signOut: (id) => call('market:signOut', id)
    },
    skills: {
      list: () => call('skills:list'),
      get: (id) => call('skills:get', id),
      readFile: (id, path) => call('skills:readFile', id, path),
      save: (draft) => call('skills:save', draft),
      setEnabled: (id, on) => call('skills:setEnabled', id, on),
      remove: (id) => call('skills:remove', id),
      upload: (input) => call('skills:upload', input),
      download: (id) => call('skills:download', id),
      check: (draft) => call('skills:check', draft),
      onChanged: (l) => {
        listeners.skills.add(l)
        return () => listeners.skills.delete(l)
      }
    },
    plugins: {
      list: () => call('plugins:list'),
      screenUrl: (id, entry) => `${BRIDGE}/plugin/${id}/${entry.split('/').map(encodeURIComponent).join('/')}`,
      call: (id, c) => call('plugins:call', id, c),
      save: (pl) => call('plugins:save', pl),
      remove: (id) => call('plugins:remove', id),
      setEnabled: (id, on) => call('plugins:setEnabled', id, on),
      setIcon: (id, icon) => call('plugins:setIcon', id, icon),
      edit: (id, patch) => call('plugins:edit', id, patch),
      upload: (input) => call('plugins:upload', input),
      catalog: () => call('plugins:catalog'),
      popular: () => call('plugins:popular'),
      popularIcons: () => call('plugins:popularIcons'),
      serverDetails: (target, refresh) => call('plugins:serverDetails', target, refresh),
      serverSkill: (target, uri) => call('plugins:serverSkill', target, uri),
      addPopular: (id, key) => call('plugins:addPopular', id, key),
      addFromCatalog: (kind, id) => call('plugins:addFromCatalog', kind, id),
      builtinApproval: () => call('plugins:builtinApproval'),
      setBuiltinApproval: (id, level) => call('plugins:setBuiltinApproval', id, level),
      onChanged: (l) => {
        listeners.plugins.add(l)
        return () => listeners.plugins.delete(l)
      }
    },
    approvals: {
      onAsk: (l) => {
        listeners.approval.add(l)
        return () => listeners.approval.delete(l)
      },
      answer: (id, allow) => call('approvals:answer', id, allow)
    },
    play: {
      ready: (folder, chatId) => call('play:ready', folder, chatId)
    },
    claudeCode: {
      available: () => call('claudeCode:available'),
      folders: () => call('claudeCode:folders'),
      pickFolder: () => call('claudeCode:pickFolder'),
      send: (chatId, messageId, beside) => call('claudeCode:send', chatId, messageId, beside),
      sendShared: (chatId, messageId) => call('claudeCode:sendShared', chatId, messageId),
      onShared: (l) => {
        listeners.claudeShared.add(l)
        return () => listeners.claudeShared.delete(l)
      },
      sendMember: (chatId, messageId, roleId, by) => call('claudeCode:sendMember', chatId, messageId, roleId, by),
      stop: (chatId) => call('claudeCode:stop', chatId),
      openFolder: (folder) => call('claudeCode:openFolder', folder),
      suggestFolder: (name) => call('claudeCode:suggestFolder', name),
      makeFolder: (path) => call('claudeCode:makeFolder', path),
      folderExists: (path) => call('claudeCode:folderExists', path),
      onUpdate: (l) => {
        listeners.claudeCode.add(l)
        return () => listeners.claudeCode.delete(l)
      },
      live: (messageId) => call('claudeCode:live', messageId)
    },
    speech: {
      transcribe: (samples) => call('speech:transcribe', samples),
      status: () => call('speech:status'),
      warm: () => call('speech:warm'),
      onStatus: (l) => {
        listeners.speech.add(l)
        return () => listeners.speech.delete(l)
      }
    },
    ui: {
      put: (html, dark, live) => call('ui:put', html, dark, live),
      frameUrl: (id) => `${BRIDGE}/ui/${id}`,
      // Some browsers (e.g. Claude's browser pane) refuse opaque-origin frames from loopback; there the
      // preview keeps the bridge's origin (still not Plotter's page, and its CSP allows no network).
      sandbox: 'allow-scripts allow-same-origin'
    },
    setTheme: (choice) => call('theme:set', choice),
    plan: {
      usage: () => call('plan:usage'),
      summary: (days, focus) => call('plan:summary', days, focus),
      open: (who) => call('plan:open', who),
      onChanged: (listener) => {
        listeners.plan.add(listener)
        return () => listeners.plan.delete(listener)
      }
    },
    events: {
      track: (kind, name, n, ms) => call('events:track', kind, name, n, ms)
    },
    analysis: {
      features: (days) => call('analysis:features', days),
      costs: (days) => call('analysis:costs', days),
      openSite: (url) => call('analysis:openSite', url),
      speed: (days) => call('analysis:speed', days),
      cpu: (ms) => call('analysis:cpu', ms),
      disk: (days) => call('analysis:disk', days),
      clearCaches: (days) => call('analysis:clearCaches', days),
      warnings: () => call('analysis:warnings'),
      dismiss: (id, mark) => call('analysis:dismiss', id, mark),
      measured: (p, since) => call('analysis:measured', p, since),
      project: {
        state: (id) => call('analysis:projectState', id),
        tokens: (id, days, focus) => call('analysis:projectTokens', id, days, focus),
        runs: (id, days) => call('analysis:projectRuns', id, days),
        run: (id, chatId) => call('analysis:projectRun', id, chatId),
        words: (id, chatId, make) => call('analysis:projectRunWords', id, chatId, make),
        features: (id, days) => call('analysis:projectFeatures', id, days),
        costs: (id, days) => call('analysis:projectCosts', id, days),
        speed: (id, days) => call('analysis:projectSpeed', id, days),
        disk: (id, days) => call('analysis:projectDisk', id, days),
        budget: (id) => call('analysis:projectBudget', id),
        warnings: (id) => call('analysis:projectWarnings', id),
        fixes: (id) => call('analysis:projectFixes', id),
        fixCost: (id) => call('analysis:projectFixCost', id),
        fix: (id, finding) => call('analysis:projectFix', id, finding),
        onFix: (l) => (listeners.fix.add(l), () => void listeners.fix.delete(l))
      }
    },
    pdf: {
      make: async (chatId, messageId) => Uint8Array.from(atob(await call<string>('pdf:make', chatId, messageId)), (c) => c.charCodeAt(0)),
      ready: () => undefined,
      save: (name) => call('pdf:save', name),
      discard: () => call('pdf:discard'),
      show: (path) => call('pdf:show', path)
    }
  }
  window.plotter = api
  // A link that opens a new tab opens one beside Plotter in the same browser (a browser pane would load it over Plotter).
  document.addEventListener(
    'click',
    (e) => {
      const a = (e.target as Element | null)?.closest?.('a[target="_blank"]') as HTMLAnchorElement | null
      if (!a || !/^https?:\/\//.test(a.href) || e.defaultPrevented) return
      e.preventDefault()
      window.open(a.href, '_blank', 'noopener')
    },
    true
  )
}
