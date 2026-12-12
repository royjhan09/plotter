import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { AuthState, TrackBuild, BrowserDownload, BrowserMirror, ChatMessage, ClaudeCodeUpdate, PlanUsage, PlotterApi, PythonStatus, ReplyEvent, SideDelivery, SpeechStatus } from '../shared/api'

const fromBase64 = (b64: string): Uint8Array => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))

/** The window's only way to the main process. */
const api: PlotterApi = {
  auth: {
    state: () => ipcRenderer.invoke('auth:state'),
    signIn: () => ipcRenderer.invoke('auth:signIn'),
    cancelSignIn: () => ipcRenderer.invoke('auth:cancelSignIn'),
    signOut: () => ipcRenderer.invoke('auth:signOut'),
    markWelcomeSeen: () => ipcRenderer.invoke('auth:welcomeSeen'),
    onChanged: (listener) => {
      const handler = (_e: unknown, state: AuthState): void => listener(state)
      ipcRenderer.on('auth:changed', handler)
      return () => ipcRenderer.removeListener('auth:changed', handler)
    }
  },
  model: () => ipcRenderer.invoke('model'),
  projects: {
    list: () => ipcRenderer.invoke('projects:list'),
    create: (name) => ipcRenderer.invoke('projects:create', name),
    rename: (id, name) => ipcRenderer.invoke('projects:rename', id, name),
    remove: (id) => ipcRenderer.invoke('projects:remove', id),
    setDecisions: (id, list) => ipcRenderer.invoke('projects:setDecisions', id, list),
    setKit: (id, kitId) => ipcRenderer.invoke('projects:setKit', id, kitId),
    setBrand: (id, brandId) => ipcRenderer.invoke('projects:setBrand', id, brandId),
    setKinds: (id, kinds) => ipcRenderer.invoke('projects:setKinds', id, kinds),
    setScope: (id, scope) => ipcRenderer.invoke('projects:setScope', id, scope),
    pickRule: (id, topic, ruleId) => ipcRenderer.invoke('projects:pickRule', id, topic, ruleId),
    kinds: (id) => ipcRenderer.invoke('projects:kinds', id),
    way: (id) => ipcRenderer.invoke('projects:way', id),
    markWay: (id, stepId, mark) => ipcRenderer.invoke('projects:markWay', id, stepId, mark),
    setWay: (id, workflowId) => ipcRenderer.invoke('projects:setWay', id, workflowId),
    ways: () => ipcRenderer.invoke('projects:ways'),
    release: (id) => ipcRenderer.invoke('projects:release', id),
    releaseRun: (id, slow) => ipcRenderer.invoke('projects:releaseRun', id, slow),
    releaseConfirm: (id, checkId, yes) => ipcRenderer.invoke('projects:releaseConfirm', id, checkId, yes),
    releaseRisk: (id, checkId, why) => ipcRenderer.invoke('projects:releaseRisk', id, checkId, why),
    setRole: (id, deployment) => ipcRenderer.invoke('projects:setRole', id, deployment),
    recruit: (id) => ipcRenderer.invoke('projects:recruit', id),
    hire: (id, pick) => ipcRenderer.invoke('projects:hire', id, pick),
    removeRole: (id, roleId) => ipcRenderer.invoke('projects:removeRole', id, roleId),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('projects:changed', handler)
      return () => ipcRenderer.removeListener('projects:changed', handler)
    }
  },
  images: {
    status: () => ipcRenderer.invoke('images:status'),
    setKey: (key, provider) => ipcRenderer.invoke('images:setKey', key, provider),
    clearKey: (provider) => ipcRenderer.invoke('images:clearKey', provider),
    setOptions: (patch) => ipcRenderer.invoke('images:setOptions', patch),
    setOn: (on) => ipcRenderer.invoke('images:setOn', on),
    icons: () => ipcRenderer.invoke('images:icons'),
    addCustom: (p) => ipcRenderer.invoke('images:addCustom', p),
    removeCustom: (id) => ipcRenderer.invoke('images:removeCustom', id)
  },
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    get: (ref) => ipcRenderer.invoke('library:get', ref)
  },
  team: {
    next: (chatId, history, turnsLeft) => ipcRenderer.invoke('team:next', chatId, history, turnsLeft),
    route: (chatId, history) => ipcRenderer.invoke('team:route', chatId, history),
    also: (chatId, history, spoke) => ipcRenderer.invoke('team:also', chatId, history, spoke),
    suggest: (purpose) => ipcRenderer.invoke('team:suggest', purpose)
  },
  page: {
    onActed: (listener) => {
      const handler = (_e: unknown, payload: { action: string; args: unknown[] }): void => listener(payload)
      ipcRenderer.on('page:acted', handler)
      return () => ipcRenderer.removeListener('page:acted', handler)
    }
  },
  company: {
    get: () => ipcRenderer.invoke('company:get'),
    list: () => ipcRenderer.invoke('company:list'),
    create: (name, about) => ipcRenderer.invoke('company:create', name, about),
    setAbout: (about) => ipcRenderer.invoke('company:setAbout', about),
    switchTo: (id) => ipcRenderer.invoke('company:switchTo', id),
    remove: (id) => ipcRenderer.invoke('company:remove', id),
    rename: (name) => ipcRenderer.invoke('company:rename', name),
    place: (roleId, reportsTo) => ipcRenderer.invoke('company:place', roleId, reportsTo),
    labelLine: (roleId, label) => ipcRenderer.invoke('company:labelLine', roleId, label),
    setPrefer: (prefer) => ipcRenderer.invoke('company:setPrefer', prefer),
    link: (link) => ipcRenderer.invoke('company:link', link),
    unlink: (id) => ipcRenderer.invoke('company:unlink', id),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('company:changed', handler)
      return () => ipcRenderer.removeListener('company:changed', handler)
    }
  },
  terminal: {
    open: (cwd, cols, rows) => ipcRenderer.invoke('terminal:open', cwd, cols, rows),
    list: () => ipcRenderer.invoke('terminal:list'),
    write: (id, data) => ipcRenderer.invoke('terminal:write', id, data),
    resize: (id, cols, rows) => ipcRenderer.invoke('terminal:resize', id, cols, rows),
    close: (id) => ipcRenderer.invoke('terminal:close', id),
    onData: (listener) => {
      const handler = (_e: unknown, d: { id: string; data: string }): void => listener(d)
      ipcRenderer.on('terminal:data', handler)
      return () => ipcRenderer.removeListener('terminal:data', handler)
    },
    onExit: (listener) => {
      const handler = (_e: unknown, d: { id: string }): void => listener(d)
      ipcRenderer.on('terminal:exit', handler)
      return () => ipcRenderer.removeListener('terminal:exit', handler)
    }
  },
  browser: {
    capture: (id) => ipcRenderer.invoke('browser:capture', id),
    captureUrl: (url, width, height) => ipcRenderer.invoke('browser:captureUrl', url, width, height),
    saveMarkup: (dataUrl) => ipcRenderer.invoke('browser:saveMarkup', dataUrl),
    show: (url) => ipcRenderer.invoke('browser:show', url),
    onDownloads: (listener) => {
      const handler = (_e: unknown, list: BrowserDownload[]): void => listener(list)
      ipcRenderer.on('browser:downloads', handler)
      return () => ipcRenderer.removeListener('browser:downloads', handler)
    },
    downloads: () => ipcRenderer.invoke('browser:downloadList'),
    answerDownload: (id, ok, always) => ipcRenderer.invoke('browser:downloadAnswer', id, ok, always),
    downloadSites: () => ipcRenderer.invoke('browser:downloadSites'),
    removeDownloadSite: (host) => ipcRenderer.invoke('browser:downloadSiteRemove', host),
    dismissDownload: (id) => ipcRenderer.invoke('browser:downloadDismiss', id),
    showDownload: (id) => ipcRenderer.invoke('browser:downloadShow', id),
    onOpen: (listener) => {
      const handler = (_e: unknown, p: { url: string; chatId?: string | null }): void => listener(p.url, p.chatId ?? null)
      ipcRenderer.on('browser:open', handler)
      return () => ipcRenderer.removeListener('browser:open', handler)
    },
    onWork: (listener) => {
      const handler = (_e: unknown, p: { chatId: string }): void => listener(p.chatId)
      ipcRenderer.on('browser:work', handler)
      return () => ipcRenderer.removeListener('browser:work', handler)
    },
    report: (state) => ipcRenderer.invoke('browser:state', state),
    onMarkShortcut: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('browser:mark', handler)
      return () => ipcRenderer.removeListener('browser:mark', handler)
    },
    onAgent: (listener) => {
      const handler = (_e: unknown, a: { who: string; what: string }): void => listener(a)
      ipcRenderer.on('browser:agent', handler)
      return () => ipcRenderer.removeListener('browser:agent', handler)
    },
    onMirror: (listener) => {
      const handler = (_e: unknown, m: BrowserMirror): void => listener(m)
      ipcRenderer.on('browser:mirror', handler)
      return () => ipcRenderer.removeListener('browser:mirror', handler)
    },
    mirrorSize: (width, height, scale) => ipcRenderer.invoke('browser:mirrorSize', width, height, scale),
    mirrorInput: (input) => ipcRenderer.invoke('browser:mirrorInput', input)
  },
  todos: {
    list: (filter) => ipcRenderer.invoke('todos:list', filter),
    save: (todo) => ipcRenderer.invoke('todos:save', todo),
    remove: (id) => ipcRenderer.invoke('todos:remove', id),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('todos:changed', handler)
      return () => ipcRenderer.removeListener('todos:changed', handler)
    }
  },
  research: {
    forChat: (chatId) => ipcRenderer.invoke('research:forChat', chatId),
    pick: (id, ideaId, pick) => ipcRenderer.invoke('research:pick', id, ideaId, pick),
    still: (name) => ipcRenderer.invoke('research:still', name),
    refs: () => ipcRenderer.invoke('research:refs'),
    removeRef: (id, refId) => ipcRenderer.invoke('research:removeRef', id, refId),
    onChanged: (listener) => {
      const handler = (_e: unknown, payload: { id: string; chatId: string }): void => listener(payload)
      ipcRenderer.on('research:changed', handler)
      return () => ipcRenderer.removeListener('research:changed', handler)
    }
  },
  sample: {
    get: (chatId) => ipcRenderer.invoke('sample:get', chatId),
    onChanged: (listener) => {
      const handler = (_e: unknown, payload: { chatId: string }): void => listener(payload)
      ipcRenderer.on('sample:changed', handler)
      return () => ipcRenderer.removeListener('sample:changed', handler)
    }
  },
  prototype: {
    list: (chatId) => ipcRenderer.invoke('prototype:list', chatId),
    get: (id) => ipcRenderer.invoke('prototype:get', id),
    save: (p) => ipcRenderer.invoke('prototype:save', p),
    create: (input) => ipcRenderer.invoke('prototype:create', input),
    paint: (id, screen, outline) => ipcRenderer.invoke('prototype:paint', id, screen, outline),
    setUp: (id) => ipcRenderer.invoke('prototype:setUp', id),
    versions: (id) => ipcRenderer.invoke('prototype:versions', id),
    saveVersion: (id, name) => ipcRenderer.invoke('prototype:saveVersion', id, name),
    restore: (id, n) => ipcRenderer.invoke('prototype:restore', id, n),
    renameVersion: (id, n, name) => ipcRenderer.invoke('prototype:renameVersion', id, n, name),
    onChanged: (listener) => {
      const handler = (_e: unknown, payload: { id: string }): void => listener(payload)
      ipcRenderer.on('prototype:changed', handler)
      return () => ipcRenderer.removeListener('prototype:changed', handler)
    }
  },
  build: {
    list: (filter) => ipcRenderer.invoke('build:list', filter)
  },
  assets: {
    find: (query, kind) => ipcRenderer.invoke('assets:find', query, kind),
    aiFind: (query, kind) => ipcRenderer.invoke('assets:aiFind', query, kind),
    counts: () => ipcRenderer.invoke('assets:counts'),
    data: (id) => ipcRenderer.invoke('assets:data', id),
    thumb: (id) => ipcRenderer.invoke('assets:thumb', id),
    import: (files, later) => ipcRenderer.invoke('assets:import', files, later),
    packs: () => ipcRenderer.invoke('assets:packs'),
    matchSounds: (pack) => ipcRenderer.invoke('assets:matchSounds', pack),
    organize: (ids) => ipcRenderer.invoke('assets:organize', ids),
    update: (id, patch) => ipcRenderer.invoke('assets:update', id, patch),
    remove: (id) => ipcRenderer.invoke('assets:remove', id),
    makeStatus: () => ipcRenderer.invoke('assets:makeStatus'),
    make: (kind, about, look, styleOf, using) => ipcRenderer.invoke('assets:make', kind, about, look, styleOf, using),
    keep: (draft) => ipcRenderer.invoke('assets:keep', draft),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('assets:changed', handler)
      return () => ipcRenderer.removeListener('assets:changed', handler)
    }
  },
  flow: {
    list: (chatId) => ipcRenderer.invoke('flow:list', chatId),
    get: (id) => ipcRenderer.invoke('flow:get', id),
    save: (f) => ipcRenderer.invoke('flow:save', f),
    adopt: (protoId) => ipcRenderer.invoke('flow:adopt', protoId),
    versions: (id) => ipcRenderer.invoke('flow:versions', id),
    saveVersion: (id, name) => ipcRenderer.invoke('flow:saveVersion', id, name),
    restore: (id, n) => ipcRenderer.invoke('flow:restore', id, n),
    renameVersion: (id, n, name) => ipcRenderer.invoke('flow:renameVersion', id, n, name),
    onChanged: (listener) => {
      const handler = (_e: unknown, payload: { id: string; chatId: string }): void => listener(payload)
      ipcRenderer.on('flow:changed', handler)
      return () => ipcRenderer.removeListener('flow:changed', handler)
    }
  },
  stack: {
    state: (projectId) => ipcRenderer.invoke('stack:state', projectId),
    use: (projectId, toolId, on) => ipcRenderer.invoke('stack:use', projectId, toolId, on),
    tools: () => ipcRenderer.invoke('stack:tools'),
    icons: () => ipcRenderer.invoke('stack:icons'),
    dismiss: (projectId, toolId) => ipcRenderer.invoke('stack:dismiss', projectId, toolId),
    waitingOn: (projectId) => ipcRenderer.invoke('stack:waitingOn', projectId),
    saveKey: (partId, key) => ipcRenderer.invoke('stack:saveKey', partId, key),
    found: () => ipcRenderer.invoke('stack:found'),
    find: (ask, group) => ipcRenderer.invoke('stack:find', ask, group),
    keepFound: (tool, projectId) => ipcRenderer.invoke('stack:keepFound', tool, projectId),
    forgetFound: (id) => ipcRenderer.invoke('stack:forgetFound', id)
  },
  pixel: {
    list: () => ipcRenderer.invoke('pixel:list'),
    open: (path) => ipcRenderer.invoke('pixel:open', path),
    save: (path, data) => ipcRenderer.invoke('pixel:save', path, data),
    newPath: (folder, name) => ipcRenderer.invoke('pixel:newPath', folder, name),
    pick: () => ipcRenderer.invoke('pixel:pick'),
    export: (path, options) => ipcRenderer.invoke('pixel:export', path, options),
    reveal: (path) => ipcRenderer.invoke('pixel:reveal', path),
    watch: (path) => ipcRenderer.invoke('pixel:watch', path),
    onChanged: (listener) => {
      const handler = (_e: unknown, payload: { path: string; modified: number }): void => listener(payload)
      ipcRenderer.on('pixel:changed', handler)
      return () => ipcRenderer.removeListener('pixel:changed', handler)
    }
  },
  lab: {
    get: () => ipcRenderer.invoke('lab:get'),
    add: (idea) => ipcRenderer.invoke('lab:add', idea),
    update: (id, change) => ipcRenderer.invoke('lab:update', id, change),
    remove: (id) => ipcRenderer.invoke('lab:remove', id),
    startProject: (id) => ipcRenderer.invoke('lab:startProject', id),
    buildFolder: (id) => ipcRenderer.invoke('lab:buildFolder', id),
    built: (id, chatId) => ipcRenderer.invoke('lab:built', id, chatId),
    setCapture: (on) => ipcRenderer.invoke('lab:setCapture', on),
    estimate: (test) => ipcRenderer.invoke('lab:estimate', test),
    run: (id, test) => ipcRenderer.invoke('lab:run', id, test),
    stop: (id) => ipcRenderer.invoke('lab:stop', id),
    keep: (id, draft) => ipcRenderer.invoke('lab:keep', id, draft),
    keepNew: (kind, draft) => ipcRenderer.invoke('lab:keepNew', kind, draft),
    toInbox: (ids) => ipcRenderer.invoke('lab:toInbox', ids),
    media: (name) => ipcRenderer.invoke('lab:media', name),
    undo: (joinId) => ipcRenderer.invoke('lab:undo', joinId),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('lab:changed', handler)
      return () => ipcRenderer.removeListener('lab:changed', handler)
    }
  },
  roles: {
    list: () => ipcRenderer.invoke('roles:list'),
    save: (role) => ipcRenderer.invoke('roles:save', role),
    remove: (id) => ipcRenderer.invoke('roles:remove', id),
    draft: (input) => ipcRenderer.invoke('roles:draft', input),
    interview: (messages) => ipcRenderer.invoke('roles:interview', messages),
    suggestTools: (id) => ipcRenderer.invoke('roles:suggestTools', id),
    kit: (id) => ipcRenderer.invoke('roles:kit', id),
    link: (id, kind, ref, on) => ipcRenderer.invoke('roles:link', id, kind, ref, on),
    suggestMore: (id) => ipcRenderer.invoke('roles:suggestMore', id),
    dismissIdea: (id, name) => ipcRenderer.invoke('roles:dismissIdea', id, name),
    grantWish: (id, tool, give) => ipcRenderer.invoke('roles:grantWish', id, tool, give),
    combineDraft: (a, b) => ipcRenderer.invoke('roles:combineDraft', a, b),
    combine: (a, b, draft) => ipcRenderer.invoke('roles:combine', a, b, draft),
    restore: (id) => ipcRenderer.invoke('roles:restore', id),
    combineSuggestions: () => ipcRenderer.invoke('roles:combineSuggestions'),
    dismissCombo: (a, b) => ipcRenderer.invoke('roles:dismissCombo', a, b),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('roles:changed', handler)
      return () => ipcRenderer.removeListener('roles:changed', handler)
    }
  },
  parts: {
    list: () => ipcRenderer.invoke('parts:list'),
    files: (id) => ipcRenderer.invoke('parts:files', id),
    remove: (id) => ipcRenderer.invoke('parts:remove', id),
    openFolder: (id) => ipcRenderer.invoke('parts:openFolder', id)
  },
  app: {
    panel: (chatId, projectId) => ipcRenderer.invoke('app:panel', chatId, projectId),
    start: (folder, launch) => ipcRenderer.invoke('app:start', folder, launch),
    stop: (folder) => ipcRenderer.invoke('app:stop', folder),
    restart: (folder) => ipcRenderer.invoke('app:restart', folder),
    covers: (ids) => ipcRenderer.invoke('app:covers', ids),
    onChanged: (listener) => {
      const handler = (_e: unknown, folder: string): void => listener(folder)
      ipcRenderer.on('app:changed', handler)
      return () => ipcRenderer.removeListener('app:changed', handler)
    }
  },
  tracks: {
    plan: (studyId) => ipcRenderer.invoke('tracks:plan', studyId),
    start: (studyId, again) => ipcRenderer.invoke('tracks:start', studyId, again),
    get: (id) => ipcRenderer.invoke('tracks:get', id),
    again: (id, trackId) => ipcRenderer.invoke('tracks:again', id, trackId),
    leave: (id, trackId) => ipcRenderer.invoke('tracks:leave', id, trackId),
    findAssets: (id) => ipcRenderer.invoke('tracks:findAssets', id),
    onChanged: (listener) => {
      const handler = (_e: unknown, build: TrackBuild): void => listener(build)
      ipcRenderer.on('tracks:changed', handler)
      return () => ipcRenderer.removeListener('tracks:changed', handler)
    }
  },
  studies: {
    list: () => ipcRenderer.invoke('studies:list'),
    remove: (id) => ipcRenderer.invoke('studies:remove', id),
    startProject: (id) => ipcRenderer.invoke('studies:startProject', id),
    windows: () => ipcRenderer.invoke('studies:windows'),
    play: (window, part) => ipcRenderer.invoke('studies:play', window, part),
    readCode: (folder, part, without) => ipcRenderer.invoke('studies:readCode', folder, part, without),
    downloaded: () => ipcRenderer.invoke('studies:downloaded'),
    pick: (id, findingId, pick) => ipcRenderer.invoke('studies:pick', id, findingId, pick),
    breakdown: (id, change) => ipcRenderer.invoke('studies:breakdown', id, change),
    interpret: (id) => ipcRenderer.invoke('studies:interpret', id),
    frame: (name) => ipcRenderer.invoke('studies:frame', name),
    assets: (id) => ipcRenderer.invoke('studies:assets', id),
    asset: (id, path) => ipcRenderer.invoke('studies:asset', id, path)
  },
  effects: {
    list: () => ipcRenderer.invoke('effects:list'),
    remove: (id) => ipcRenderer.invoke('effects:remove', id),
    removeWay: (id, wayId) => ipcRenderer.invoke('effects:removeWay', id, wayId),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('effects:changed', handler)
      return () => ipcRenderer.removeListener('effects:changed', handler)
    }
  },
  perf: {
    get: () => ipcRenderer.invoke('perf:get'),
    saveRule: (rule) => ipcRenderer.invoke('perf:saveRule', rule),
    saveBudget: (budget) => ipcRenderer.invoke('perf:saveBudget', budget),
    savePattern: (pattern) => ipcRenderer.invoke('perf:savePattern', pattern),
    remove: (kind, id) => ipcRenderer.invoke('perf:remove', kind, id)
  },
  brands: {
    list: () => ipcRenderer.invoke('brands:list'),
    get: (id) => ipcRenderer.invoke('brands:get', id),
    create: (name, copyFrom) => ipcRenderer.invoke('brands:create', name, copyFrom),
    update: (id, patch) => ipcRenderer.invoke('brands:update', id, patch),
    remove: (id) => ipcRenderer.invoke('brands:remove', id),
    setDefault: (id) => ipcRenderer.invoke('brands:setDefault', id),
    saveRule: (id, rule) => ipcRenderer.invoke('brands:saveRule', id, rule),
    removeRule: (id, ruleId) => ipcRenderer.invoke('brands:removeRule', id, ruleId)
  },
  kits: {
    list: () => ipcRenderer.invoke('kits:list'),
    get: (id) => ipcRenderer.invoke('kits:get', id),
    create: (name, copyFrom) => ipcRenderer.invoke('kits:create', name, copyFrom),
    update: (id, patch) => ipcRenderer.invoke('kits:update', id, patch),
    remove: (id) => ipcRenderer.invoke('kits:remove', id),
    setDefault: (id) => ipcRenderer.invoke('kits:setDefault', id),
    saveRule: (id, rule) => ipcRenderer.invoke('kits:saveRule', id, rule),
    removeRule: (id, ruleId) => ipcRenderer.invoke('kits:removeRule', id, ruleId),
    saveComponent: (id, c) => ipcRenderer.invoke('kits:saveComponent', id, c),
    removeComponent: (id, cid) => ipcRenderer.invoke('kits:removeComponent', id, cid),
    openFolder: (id) => ipcRenderer.invoke('kits:openFolder', id),
    usage: (id) => ipcRenderer.invoke('kits:usage', id),
    versionCode: (id, cid, v) => ipcRenderer.invoke('kits:versionCode', id, cid, v),
    restoreVersion: (id, cid, v) => ipcRenderer.invoke('kits:restoreVersion', id, cid, v),
    addUseWhen: (id, cid, situation) => ipcRenderer.invoke('kits:addUseWhen', id, cid, situation),
    addFromReply: (projectId, piece, chatTitle) => ipcRenderer.invoke('kits:addFromReply', projectId, piece, chatTitle),
    projectState: (projectId) => ipcRenderer.invoke('kits:projectState', projectId),
    compare: (projectId, changeId) => ipcRenderer.invoke('kits:compare', projectId, changeId),
    take: (projectId, changeId, merged) => ipcRenderer.invoke('kits:take', projectId, changeId, merged),
    skip: (projectId, changeId) => ipcRenderer.invoke('kits:skip', projectId, changeId),
    mergeWithAI: (projectId, changeId) => ipcRenderer.invoke('kits:mergeWithAI', projectId, changeId),
    offer: (projectId, key, asVariant) => ipcRenderer.invoke('kits:offer', projectId, key, asVariant),
    dropOwn: (projectId, key) => ipcRenderer.invoke('kits:dropOwn', projectId, key),
    onChanged: (listener) => {
      const handler = (_e: IpcRendererEvent, p: { kitId: string }): void => listener(p.kitId)
      ipcRenderer.on('kits:changed', handler)
      return () => ipcRenderer.removeListener('kits:changed', handler)
    }
  },
  onSideDelivery: (listener) => {
    const handler = (_e: IpcRendererEvent, d: SideDelivery): void => listener(d)
    ipcRenderer.on('side:deliver', handler)
    return () => ipcRenderer.removeListener('side:deliver', handler)
  },
  chats: {
    list: () => ipcRenderer.invoke('chats:list'),
    get: (id) => ipcRenderer.invoke('chats:get', id),
    save: (chat) => ipcRenderer.invoke('chats:save', chat),
    remove: (id) => ipcRenderer.invoke('chats:remove', id),
    removeAll: () => ipcRenderer.invoke('chats:removeAll'),
    update: (id, patch) => ipcRenderer.invoke('chats:update', id, patch),
    title: (userText, replyText) => ipcRenderer.invoke('chats:title', userText, replyText),
    onNeedsYou: (listener) => {
      const handler = (_e: IpcRendererEvent, ev: Parameters<typeof listener>[0]): void => listener(ev)
      ipcRenderer.on('chats:needsYou', handler)
      return () => ipcRenderer.removeListener('chats:needsYou', handler)
    },
    suggest: (kind, userText, replyText, chatId) => ipcRenderer.invoke('chats:suggest', kind, userText, replyText, chatId),
  },
  workflow: {
    list: (filter) => ipcRenderer.invoke('workflow:list', filter),
    get: (id) => ipcRenderer.invoke('workflow:get', id),
    create: (input) => ipcRenderer.invoke('workflow:create', input),
    apply: (id, edits) => ipcRenderer.invoke('workflow:apply', id, edits),
    remove: (id) => ipcRenderer.invoke('workflow:remove', id),
    undo: (id, redo) => ipcRenderer.invoke('workflow:undo', id, redo),
    undoInfo: (id) => ipcRenderer.invoke('workflow:undoInfo', id),
    note: (id, seen, copyId, point) => ipcRenderer.invoke('workflow:note', id, seen, copyId, point),
    importFile: (text, projectId) => ipcRenderer.invoke('workflow:import', text, projectId),
    check: () => ipcRenderer.invoke('workflow:check'),
    runCheck: () => ipcRenderer.invoke('workflow:runCheck'),
    applyChange: (id) => ipcRenderer.invoke('workflow:applyChange', id),
    dismissChange: (id) => ipcRenderer.invoke('workflow:dismissChange', id),
    follow: (id, change) => ipcRenderer.invoke('workflow:follow', id, change),
    onRun: (listener) => {
      const handler = (_e: IpcRendererEvent, ev: Parameters<typeof listener>[0]): void => listener(ev)
      ipcRenderer.on('workflow:run', handler)
      return () => ipcRenderer.removeListener('workflow:run', handler)
    },
    onOps: (listener) => {
      const handler = (_e: IpcRendererEvent, ev: Parameters<typeof listener>[0]): void => listener(ev)
      ipcRenderer.on('workflow:ops', handler)
      return () => ipcRenderer.removeListener('workflow:ops', handler)
    }
  },
  reply: {
    send: (request) => ipcRenderer.invoke('reply:send', request),
    stop: (requestId) => ipcRenderer.invoke('reply:stop', requestId),
    onEvent: (listener) => {
      const handler = (_e: IpcRendererEvent, event: ReplyEvent): void => listener(event)
      ipcRenderer.on('reply:event', handler)
      return () => ipcRenderer.removeListener('reply:event', handler)
    }
  },
  features: {
    get: () => ipcRenderer.invoke('features:get'),
    set: (patch) => ipcRenderer.invoke('features:set', patch)
  },
  proofRules: {
    get: () => ipcRenderer.invoke('proofRules:get'),
    set: (rules) => ipcRenderer.invoke('proofRules:set', rules)
  },
  decided: {
    you: () => ipcRenderer.invoke('decided:you'),
    setYou: (list) => ipcRenderer.invoke('decided:setYou', list),
    apply: (chatId, items, msgId) => ipcRenderer.invoke('decided:apply', chatId, items, msgId)
  },
  connectors: {
    list: () => ipcRenderer.invoke('connectors:list'),
    setGoogleClient: (id, secret) => ipcRenderer.invoke('connectors:setGoogleClient', id, secret),
    setNotionToken: (token) => ipcRenderer.invoke('connectors:setNotionToken', token),
    connect: (id) => ipcRenderer.invoke('connectors:connect', id),
    disconnect: (id) => ipcRenderer.invoke('connectors:disconnect', id),
    setEnabled: (id, on) => ipcRenderer.invoke('connectors:setEnabled', id, on)
  },
  market: {
    list: () => ipcRenderer.invoke('market:list'),
    save: (tool) => ipcRenderer.invoke('market:save', tool),
    remove: (id) => ipcRenderer.invoke('market:remove', id),
    setConnected: (id, on) => ipcRenderer.invoke('market:setConnected', id, on),
    check: (id) => ipcRenderer.invoke('market:check', id),
    setApproval: (id, level) => ipcRenderer.invoke('market:setApproval', id, level),
    signIn: (id) => ipcRenderer.invoke('market:signIn', id),
    signOut: (id) => ipcRenderer.invoke('market:signOut', id)
  },
  skills: {
    list: () => ipcRenderer.invoke('skills:list'),
    get: (id) => ipcRenderer.invoke('skills:get', id),
    readFile: (id, path) => ipcRenderer.invoke('skills:readFile', id, path),
    save: (draft) => ipcRenderer.invoke('skills:save', draft),
    setEnabled: (id, on) => ipcRenderer.invoke('skills:setEnabled', id, on),
    remove: (id) => ipcRenderer.invoke('skills:remove', id),
    upload: (input) => ipcRenderer.invoke('skills:upload', input),
    download: (id) => ipcRenderer.invoke('skills:download', id),
    check: (draft) => ipcRenderer.invoke('skills:check', draft),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('skills:changed', handler)
      return () => ipcRenderer.removeListener('skills:changed', handler)
    }
  },
  plugins: {
    list: () => ipcRenderer.invoke('plugins:list'),
    screenUrl: (id, entry) => `plotter-plugin://${id}/${entry.split('/').map(encodeURIComponent).join('/')}`,
    call: (id, call) => ipcRenderer.invoke('plugins:call', id, call),
    save: (pl) => ipcRenderer.invoke('plugins:save', pl),
    remove: (id) => ipcRenderer.invoke('plugins:remove', id),
    setEnabled: (id, on) => ipcRenderer.invoke('plugins:setEnabled', id, on),
    setIcon: (id, icon) => ipcRenderer.invoke('plugins:setIcon', id, icon),
    edit: (id, patch) => ipcRenderer.invoke('plugins:edit', id, patch),
    upload: (input) => ipcRenderer.invoke('plugins:upload', input),
    catalog: () => ipcRenderer.invoke('plugins:catalog'),
    popular: () => ipcRenderer.invoke('plugins:popular'),
    popularIcons: () => ipcRenderer.invoke('plugins:popularIcons'),
    serverDetails: (target, refresh) => ipcRenderer.invoke('plugins:serverDetails', target, refresh),
    serverSkill: (target, uri) => ipcRenderer.invoke('plugins:serverSkill', target, uri),
    addPopular: (id, key) => ipcRenderer.invoke('plugins:addPopular', id, key),
    addFromCatalog: (kind, id) => ipcRenderer.invoke('plugins:addFromCatalog', kind, id),
    builtinApproval: () => ipcRenderer.invoke('plugins:builtinApproval'),
    setBuiltinApproval: (id, level) => ipcRenderer.invoke('plugins:setBuiltinApproval', id, level),
    onChanged: (listener) => {
      const handler = (): void => listener()
      ipcRenderer.on('plugins:changed', handler)
      return () => ipcRenderer.removeListener('plugins:changed', handler)
    }
  },
  approvals: {
    onAsk: (listener) => {
      const handler = (_e: unknown, a: Parameters<typeof listener>[0]): void => listener(a)
      ipcRenderer.on('approval:ask', handler)
      return () => ipcRenderer.removeListener('approval:ask', handler)
    },
    answer: (id, allow) => ipcRenderer.invoke('approvals:answer', id, allow)
  },
  play: {
    ready: (folder, chatId) => ipcRenderer.invoke('play:ready', folder, chatId)
  },
  claudeCode: {
    available: () => ipcRenderer.invoke('claudeCode:available'),
    folders: () => ipcRenderer.invoke('claudeCode:folders'),
    pickFolder: () => ipcRenderer.invoke('claudeCode:pickFolder'),
    send: (chatId, messageId, beside) => ipcRenderer.invoke('claudeCode:send', chatId, messageId, beside),
    sendShared: (chatId, messageId) => ipcRenderer.invoke('claudeCode:sendShared', chatId, messageId),
    onShared: (listener) => {
      const handler = (_e: unknown, payload: { chatId: string; message: ChatMessage }): void => listener(payload)
      ipcRenderer.on('claudeCode:shared', handler)
      return () => ipcRenderer.removeListener('claudeCode:shared', handler)
    },
    sendMember: (chatId, messageId, roleId, by) => ipcRenderer.invoke('claudeCode:sendMember', chatId, messageId, roleId, by),
    stop: (chatId) => ipcRenderer.invoke('claudeCode:stop', chatId),
    openFolder: (folder) => ipcRenderer.invoke('claudeCode:openFolder', folder),
    suggestFolder: (name) => ipcRenderer.invoke('claudeCode:suggestFolder', name),
    makeFolder: (path) => ipcRenderer.invoke('claudeCode:makeFolder', path),
    folderExists: (path) => ipcRenderer.invoke('claudeCode:folderExists', path),
    onUpdate: (listener) => {
      const handler = (_e: IpcRendererEvent, u: ClaudeCodeUpdate): void => listener(u)
      ipcRenderer.on('claudeCode:update', handler)
      return () => ipcRenderer.removeListener('claudeCode:update', handler)
    },
    live: (messageId) => ipcRenderer.invoke('claudeCode:live', messageId)
  },
  python: {
    status: () => ipcRenderer.invoke('python:status'),
    onStatus: (listener) => {
      const handler = (_e: IpcRendererEvent, s: PythonStatus): void => listener(s)
      ipcRenderer.on('python:status', handler)
      return () => ipcRenderer.removeListener('python:status', handler)
    }
  },
  speech: {
    transcribe: (samples) => ipcRenderer.invoke('speech:transcribe', samples),
    status: () => ipcRenderer.invoke('speech:status'),
    warm: () => ipcRenderer.invoke('speech:warm'),
    onStatus: (listener) => {
      const handler = (_e: IpcRendererEvent, status: SpeechStatus): void => listener(status)
      ipcRenderer.on('speech:status', handler)
      return () => ipcRenderer.removeListener('speech:status', handler)
    }
  },
  ui: {
    put: (html, dark, live) => ipcRenderer.invoke('ui:put', html, dark, live),
    frameUrl: (id) => `plotter-ui://frame/${id}`,
    sandbox: 'allow-scripts'
  },
  setTheme: (choice) => ipcRenderer.invoke('theme:set', choice),
  plan: {
    usage: () => ipcRenderer.invoke('plan:usage'),
    summary: (days, focus) => ipcRenderer.invoke('plan:summary', days, focus),
    open: (who) => ipcRenderer.invoke('plan:open', who),
    onChanged: (listener) => {
      const handler = (_e: unknown, u: PlanUsage): void => listener(u)
      ipcRenderer.on('plan:changed', handler)
      return () => ipcRenderer.removeListener('plan:changed', handler)
    }
  },
  events: {
    track: (kind, name, n, ms) => ipcRenderer.invoke('events:track', kind, name, n, ms)
  },
  analysis: {
    features: (days) => ipcRenderer.invoke('analysis:features', days),
    costs: (days) => ipcRenderer.invoke('analysis:costs', days),
    openSite: (url) => ipcRenderer.invoke('analysis:openSite', url),
    speed: (days) => ipcRenderer.invoke('analysis:speed', days),
    cpu: (ms) => ipcRenderer.invoke('analysis:cpu', ms),
    disk: (days) => ipcRenderer.invoke('analysis:disk', days),
    clearCaches: (days) => ipcRenderer.invoke('analysis:clearCaches', days),
    warnings: () => ipcRenderer.invoke('analysis:warnings'),
    dismiss: (id, mark) => ipcRenderer.invoke('analysis:dismiss', id, mark),
    measured: (p, since) => ipcRenderer.invoke('analysis:measured', p, since),
    project: {
      state: (id) => ipcRenderer.invoke('analysis:projectState', id),
      tokens: (id, days, focus) => ipcRenderer.invoke('analysis:projectTokens', id, days, focus),
      runs: (id, days) => ipcRenderer.invoke('analysis:projectRuns', id, days),
      run: (id, chatId) => ipcRenderer.invoke('analysis:projectRun', id, chatId),
      words: (id, chatId, make) => ipcRenderer.invoke('analysis:projectRunWords', id, chatId, make),
      features: (id, days) => ipcRenderer.invoke('analysis:projectFeatures', id, days),
      costs: (id, days) => ipcRenderer.invoke('analysis:projectCosts', id, days),
      speed: (id, days) => ipcRenderer.invoke('analysis:projectSpeed', id, days),
      disk: (id, days) => ipcRenderer.invoke('analysis:projectDisk', id, days),
      budget: (id) => ipcRenderer.invoke('analysis:projectBudget', id),
      warnings: (id) => ipcRenderer.invoke('analysis:projectWarnings', id),
      fixes: (id) => ipcRenderer.invoke('analysis:projectFixes', id),
      fixCost: (id) => ipcRenderer.invoke('analysis:projectFixCost', id),
      fix: (id, finding) => ipcRenderer.invoke('analysis:projectFix', id, finding),
      onFix: (listener) => {
        const handler = (_e: IpcRendererEvent, fix: Parameters<typeof listener>[0]): void => listener(fix)
        ipcRenderer.on('analysis:fix', handler)
        return () => ipcRenderer.removeListener('analysis:fix', handler)
      }
    }
  },
  pdf: {
    make: async (chatId, messageId) => fromBase64(await ipcRenderer.invoke('pdf:make', chatId, messageId)),
    ready: () => ipcRenderer.send('pdf:ready'),
    save: (name) => ipcRenderer.invoke('pdf:save', name),
    discard: () => ipcRenderer.invoke('pdf:discard'),
    show: (path) => ipcRenderer.invoke('pdf:show', path)
  }
}

contextBridge.exposeInMainWorld('plotter', api)
