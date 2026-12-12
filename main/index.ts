import { registerPageActions } from './pageChat'
import { runLibraryTool } from './libraryTools'
import { app, BrowserWindow, dialog, ipcMain, shell, nativeImage, nativeTheme, protocol, screen, session, webContents } from 'electron'
import { join } from 'node:path'
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { authState, cancelSignIn, loadSession, onAuthChange, signIn, signOut } from './auth'
import { appChanged, projectsChanged, setAppEmitter } from './appEvents'
import { getLibraryItem, listLibrary } from '@private/main/library'
import { addCustomImageProvider, clearImageKey, imageKeyStatus, imageProviderIcons, refreshImageModels, removeCustomImageProvider, setImageKey, setImageOn, setImageOptions } from '@private/main/images'
import { createProject, listProjects, removeProject, setProjectDecisions, removeProjectRole, renameProject, setProjectBrand, setProjectKinds, setProjectScope, setProjectWay, setReleaseWord, setRulePick, setProjectKit, setProjectRole } from './projects'
import { markWay, projectWay, seedWays, waySuggestion } from '@private/main/projectWay'
import { forgetRelease, releaseOf, runRelease } from '@private/main/releaseKit'
import { kindsOf, projectFolder } from './projectKinds'
import { addWishes, cleanDraft, getRole, grantWish, listRoles, removeRole, saveCombined, saveRole, setRetired } from '@private/main/roles'
import { addIdeas, adoptIdeas, dismissIdea, linkRole, roleKit } from '@private/main/roleKit'
import { activeCompanyId, combineSuggestions, createCompany, setCompanyAbout, dismissCombo, getCompany, listCompanies, removeCompany, switchCompany, labelLine, linkRoles, mergeTradeoff, noteHandoff, placeRole, renameCompany, replaceInChart, setPrefer, unlinkRoles } from '@private/main/company'
import { addPieceFromReply } from '@private/main/kitOps'
import { BROWSER, answerDownload, browserDownloads, captureUrl, capturePage, dismissDownload, downloadSites, removeDownloadSite, saveMarkup, setupBrowser, setupDownloads, showDownload } from '@private/main/browser'
import { debugPlay, endAllPlays, endPlay, playReady } from '@private/main/play'
import { FIX_TRIES, forgetProjectFixes, judgeTurn, listFixes, startFix, type Finding } from '@private/main/fixRun'
import { findStandIns, forgetProjectTracks, getTracks, leaveTrack, startTracks, trackAgain, trackPlan, tracksOfFolder } from '@private/main/tracks'
import { closeAllTerminals, closeTerminal, listTerminals, openTerminal, resizeTerminal, setTerminalEmitter, writeTerminal } from '@private/main/terminal'
import { startProject } from '@private/main/ideaTools'
import { keepByHand, keepItems, keepWaiting, runKeep, undoJoin } from '@private/main/intake'
import { debugBrowserTool, setBrowserEmitter, setBrowserState, mirrorInput, setMirrorSize, useDevPage, type BrowserState } from '@private/main/browserControl'
import { compareKitChange, dropOwnKitChange, mergeKitChangeWithAI, offerKitChange, projectKit, skipKitChange, takeKitChange } from '@private/main/kits'
import { getPerfKit, removePerfItem, savePerfBudget, savePerfPattern, savePerfRule } from '@private/main/perfKit'
import { listParts, partFiles, partsFolder, removePart } from '@private/main/parts'
import { changeStudyBreakdown, listStudies, removeStudy } from '@private/main/studies'
import { startProjectFromStudy } from '@private/main/studyProject'
import { interpretStudy, listWindows, startStudyPlay } from '@private/main/studyRun'
import { downloadedBuilds, pickFinding, startCodeStudy } from '@private/main/studyCode'
import { studyAsset, studyAssets } from '@private/main/studyAssets'
import { frameData, listEffects, removeEffect, removeWay, setEffectsEmitter } from '@private/main/effects'
import { capabilityBuild } from '@private/main/capability'
import { addUseWhen, forgetProjectInKits, createBrand, createKit, getBrand, getKit, kitFolder, listBrands, removeBrand, removeBrandRule, saveBrandRule, setDefaultBrand, updateBrand, kitFor, listKits, listUsage, removeComponent, removeKit, removeRule, restoreVersion, saveComponent, saveRule, setDefaultKit, updateKit, versionCode } from '@private/main/kits'
import { alsoIn, groupOf, nextSpeaker, routeIn, suggestMembers } from './team'
import { runRouteTests } from './routeTests'
import { usageLog } from './openai'
import { seedClaudeTurns, usageRecord } from './usageRecord'
import { eventRecord, note } from './eventRecord'
import { windowEvent } from './appRecord'
import { appFeaturesOf, budgetState, checkBudget, dataPerDay, folderParts, recordsOf } from './projectAnalysis'
import { addDays, type EventDay } from './eventSummary'
import { featureUse } from './featureUse'
import { costsOf, withFound } from './costs'
import { forgetPaidFound, paidFound } from './paidFound'
import { speedOf } from './speed'
import { diskPerDay, measureDisk, snapshotOf, type DiskPlaces } from './disk'
import { budgetMs, measureOver, rangeDaysOf, warningsOf, wholeDaysSince } from './analysisWatch'
import { partsOfPlan, projectDays, rangeStart, runsOf, summarize } from './usageSummary'
import { dayOf, daysFrom } from './callRecord'
import { draftCombinedRole, draftRole, forgetModel, roleInterview, suggestRoleKit, suggestRoleTools, generateSuggestion, generateTitle, primaryModel, ReplyError } from './openai'
import { buildSetup, reply } from './assistant'
import { forgetProjectTodos, listTodos, removeTodo, saveTodo } from './todos'
import { applyStepChange, dismissStepChange, runStepCheck, stepCheck } from './workflowCheck'
import { createWorkflow, editWorkflow, followWorkflow, getWorkflow, importWorkflow, listWorkflows, removeWorkflow, undoInfo, undoWorkflow, workflowNote } from './workflow'
import type { FollowChange, ProofRules, StepCheck, WorkflowEdit } from '../shared/workflow'
import { copyOf } from '../shared/workflowRun'
import { storyOf } from './runStory'
import { keptWords, makeWords } from './runWords'
import { hire, runRecruit, worthRecruiting } from './recruit'
import { onPythonStatus, pythonStatus, PY_SCHEME, PYODIDE_DIR } from './python'
import { connect as connectService, disconnect as disconnectService, listConnectors, setEnabled as setConnectorEnabled, setGoogleClient, setNotionToken } from './connectors'
import { onSpeechStatus, speechStatus, SPEECH_DIR, transcribe, warmSpeech } from './speech'
import { keepWindowState, openingBounds, showAsLeft } from './windowState'
import { aboutYou, getChat, listChats, readFeatures, readSettings, keepStory, removeChat, removedChats, removedStory, saveChat, setAboutYou, updateChatMeta, updateFeatures, updateSettings } from './store'
import { applyShared, cleanDecisions } from './decided'
import type { DecidedItem, Decision } from '../shared/decisions'
import { startDevBridge } from './devBridge'
import { getUiFrame, pluginScreenCsp, putUiFrame, UI_FRAME_CSP } from './uiFrames'
import { showInExplorer } from './frontExplorer'
import { pdfHandlers } from '@private/main/pdf'
import { addIdea, getIdea, markBuilt, readLab, removeIdea, setLabCapture, toInbox, updateIdea } from '@private/main/lab'
import { mediaData } from '@private/main/labMedia'
import { dismissAsk, waitingOn, findTools, forgetFoundTool, foundTools, gameTools, godotPath, keepFoundTool, saveToolKey, toolIcons, toolSet, useTool } from '@private/main/gameStack'
import { appPanel, coverOf, restartApp, startApp, stopApp, type Runners } from './appPanel'
import { createPrototype, getPrototype, paintScreen, setUpPrototype, prototypesOf, prototypeVersions, renameVersion as renameProtoVersion, restoreVersion as restoreProtoVersion, savePrototype, saveVersion as saveProtoVersion } from './prototype'
import type { Device, Prototype } from '../shared/prototype'
import { getSample } from './sample'
import { allReferences, pickResearchIdea, removeReference, researchOf, researchStill } from './research'
import type { IdeaPick } from '../shared/research'
import type { Flow } from '../shared/flow'
import type { AssetDraft, AssetKind } from '../shared/assets'
import { flowsOf, flowVersions, getFlow, renameFlowVersion, restoreFlowVersion, saveFlow, saveFlowVersion } from './flow'
import { adoptScreensOf, buildItems, joinProject, syncPrototype } from './build'
import { aiFindAssets, assetCounts, assetPacks, matchSounds, assetData, assetThumb, findAssets, importAssets, keepAsset, makeAsset, makeStatus, organizeAssets, removeAsset, updateAsset } from './assets'
import { exportSpriteFile, listSprites, newSpritePath, openSprite, revealFile, saveSpriteBytes, watchSprite } from '@private/main/pixelFiles'
import { estimateLab, settleLab, startLab, stopLab } from './labRun'
import { checkMarketTool, closeAllMarket, listMarket, removeMarketTool, saveMarketTool, setMarketApproval, setMarketConnected, signInTool, signOutTool, paidService } from '@private/main/market'
import { getSkill, listSkills, readSkillFile, removeSkill, saveSkill, setSkillEnabled, uploadSkills, downloadSkill, skillCheck } from '@private/main/skills'
import { addFromCatalog, addPopular, callPlugin, catalog, listPlugins, pluginFile, popular, popularIcons, editPlugin, removePlugin, serverDetails, serverSkill, savePlugin, setPluginEnabled, setPluginIcon, uploadPlugin } from '@private/main/plugins'
import { answerApproval, builtinApprovals, setBuiltinApproval } from '@private/main/approvals'
import { ccSetupSizes, claudeCodeAvailable, liveReply, makeProjectFolder, recentFolders, suggestProjectFolder, sendMember, sendShared, sendToClaude, forgetGroup, settleStale, stopAllClaude, stopClaude } from '@private/main/claudeCode'
import { keepRepoRules } from '@private/main/kitRules'
import { planForecast, planUsage, setPlanEmitter } from './planUsage'
import { isIdeaBecomes, USAGE_URL, CLAUDE_USAGE_URL, type PlanWho, type RunStory, type RunWords, type IdeaPlan, type LabTest, type PixelExport, type BesideChat, type Chat, type KitComponent, type KitPatch, type RulePatch, type BrandPatch, type PluginDetailsPatch, type PluginCall, type KitPieceOffer, type ToolApproval, type SkillDraft, type PluginInfo, type RoleDraft, type RoleLink, type HistoryItem, type RoleDeployment, type KitRule, type ProjectKind, type WayMark, type PerfBudget, type PerfPattern, type Todo, type TodoFilter, type LibraryRef, type ChatMetaPatch, type MarketToolInput, type ConnectorId, type Features, type ReplyEvent, type SendRequest, type FoundTool, type MirrorInput, type DiskSummary, type AnalysisMetric, type AnalysisWarning, type FeaturesSummary, type LabMeasured, type LabPrediction, type AppEvent, type AppDisk, type BudgetCheck, type ProjectAnalysisState, type ProjectFix, type UsagePlan, type FindingPick, type BreakdownChange } from '../shared/api'
import type { ProjectScope } from '../shared/scope'
import type { ItemSourceBy, KeepKind } from '../shared/kinds'

app.setName('Plotter')
// A window covered by another one still draws when something in it changes (an AI's reply, a page it reads): with
// Windows' occlusion tracking it counted as hidden, so pictures of the pane's pages waited minutes for a paint. Covered
// is not minimised: minimised still stops drawing, and at rest nothing draws anyway.
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// Interactive previews live on their own scheme/origin (see uiFrames.ts). Must be registered before ready.
protocol.registerSchemesAsPrivileged([
  { scheme: 'plotter-ui', privileges: { standard: true, secure: true } },
  { scheme: 'plotter-plugin', privileges: { standard: true, secure: true } },
  // the sandboxed Python window loads Pyodide and its packages from here (see python.ts)
  { scheme: PY_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true } }
])
if (process.platform === 'win32') app.setAppUserModelId('com.plotter.app')

/** `npm run dev:browser`: no Electron window; the UI runs in a browser and talks to this process over the dev bridge. */
const BROWSER_ONLY = process.env['PLOTTER_BROWSER_ONLY'] === '1' && !!process.env['ELECTRON_RENDERER_URL']
/** A screenshot made small for the App panel, kept while the file is unchanged (capped). */
const panelThumbs = new Map<string, string>()
const panelThumb = (path: string, width: number): string | null => {
  try {
    const st = statSync(path)
    const key = `${path}|${width}|${st.size}|${st.mtimeMs}`
    const kept = panelThumbs.get(key)
    if (kept) return kept
    const img = nativeImage.createFromPath(path)
    if (img.isEmpty()) return null
    const url = `data:image/jpeg;base64,${(img.getSize().width > width ? img.resize({ width, quality: 'good' }) : img).toJPEG(78).toString('base64')}`
    if (panelThumbs.size >= 40) panelThumbs.delete(panelThumbs.keys().next().value!)
    panelThumbs.set(key, url)
    return url
  } catch {
    return null
  }
}
/** What runs a built app: Godot from the tech stack; Electron from the project, else Plotter's own while it runs from source. */
const RUNNERS: Runners = { godot: godotPath, electron: () => (app.isPackaged ? null : process.execPath) }
/** Analysis' ranges: today, a week or four weeks (a week when asked for anything else). */
const rangeDays = (days: unknown): number => ([1, 7, 28].includes(Number(days)) ? Number(days) : 7)
/** The chats in a project and the Claude Code logs under them: what building it cost is theirs. */
function chatsOf(projectId: string): Set<string> {
  return new Set(projectChats(projectId).keys())
}
/** The same with each chat's name and the run it counts under (a Claude Code run: the chat it works for); removed chats too. */
function projectChats(projectId: string): Map<string, { run: string; title: string; removed?: boolean }> {
  const all = [...listChats(), ...removedChats().map((c) => ({ ...c, removed: true as const }))]
  const mine = new Map<string, { run: string; title: string; removed?: boolean }>()
  for (const c of all) if (c.projectId === projectId && !mine.has(c.id)) mine.set(c.id, { run: c.id, title: c.title, ...('removed' in c ? { removed: true } : {}) })
  for (const c of all) if (c.parentId && mine.has(c.parentId) && !mine.has(c.id)) mine.set(c.id, { run: c.parentId, title: c.title, ...('removed' in c ? { removed: true } : {}) })
  return mine
}
/** A run's story: the chat and the chats under it (Claude Code's logs), its build steps' verdicts from the workflow it follows. */
function runStoryOf(chatId: string): RunStory | null {
  const head = getChat(chatId)
  if (!head) return null
  const under = listChats().filter((c) => c.parentId === chatId).flatMap((c) => getChat(c.id) ?? [])
  const wf = head.follow ? getWorkflow(head.follow.workflowId) : null
  const run = wf?.runs?.find((r) => r.id === head.follow?.runId)
  const nodes = wf && run ? copyOf(wf, run.copyId)?.nodes ?? [] : []
  const checkOf = (label: string): StepCheck | undefined => {
    const node = nodes.find((n) => n.label === label)
    return node ? run?.steps[node.id]?.checks?.at(-1) : undefined
  }
  const pictures = storyPictures([head, ...under])
  return { ...storyOf(head, under, checkOf), ...(pictures.length ? { pictures } : {}) }
}
/** A run's last pictures (what it looked at or made): at most RUN_PICTURES, each scaled to a small JPEG so a kept story stays small. */
const RUN_PICTURES = 4
const RUN_PICTURE_WIDTH = 480
function storyPictures(chats: Chat[]): { at: number; src: string }[] {
  const shots = chats.flatMap((c) => c.messages.flatMap((m) => (m.cc?.steps ?? []).filter((s) => s.kind === 'image' && s.text.startsWith('data:image'))))
  return shots
    .sort((a, b) => a.at - b.at)
    .slice(-RUN_PICTURES)
    .flatMap((s) => {
      const img = nativeImage.createFromDataURL(s.text)
      if (img.isEmpty()) return []
      const small = img.getSize().width > RUN_PICTURE_WIDTH ? img.resize({ width: RUN_PICTURE_WIDTH, quality: 'good' }) : img
      return [{ at: s.at, src: `data:image/jpeg;base64,${small.toJPEG(72).toString('base64')}` }]
    })
}
/** Before a chat that counts on a project goes: keep its story, so its Analysis still says what it did. */
function keepStoryOf(id: string): void {
  const c = getChat(id)
  const counts = c && (c.projectId || (c.parentId && getChat(c.parentId)?.projectId))
  if (!counts) return
  try {
    const story = runStoryOf(id)
    if (story?.turns.length) keepStory(story)
  } catch {
    // a story that cannot be read never stops a chat being removed
  }
}
/** A project's plans over d days: what its chats cost. */
const projectPlans = (projectId: string, d: number): UsagePlan[] => {
  const now = Date.now()
  return summarize(projectDays(usageRecord.rollups(dayOf(rangeStart(d, now))), chatsOf(projectId)).days, d, now).plans
}
/** What a project's app recorded over d days (none when it keeps no record), with every day of the range. */
function appDays(projectId: string, d: number): { days: { day: string; r: EventDay }[]; range: string[] } {
  const now = Date.now()
  const from = dayOf(rangeStart(d, now))
  const folder = projectFolder(projectId)
  return { days: (folder && recordsOf(folder)?.record.rollups(from)) || [], range: daysFrom(from, dayOf(now)) }
}
/** The first window's start-up is noted once (later windows open long after the start). */
let startNoted = false
/** The dev copy's browser profile, a folder in Plotter's data folder (two processes cannot share one). */
const DEV_PROFILE = 'dev-browser-session'
/** The data folder's daily snapshot is taken this long after start-up, once start-up's own work has settled. */
const DISK_SNAPSHOT_AFTER_MS = 5 * 60_000
const diskPlaces = (): DiskPlaces => ({
  dataDir: app.getPath('userData'),
  profileDir: app.getPath('sessionData'),
  devProfileDir: join(app.getPath('userData'), DEV_PROFILE),
  tools: [
    { name: 'Speech model', dir: SPEECH_DIR },
    { name: 'Python', dir: PYODIDE_DIR }
  ],
  partitions: { 'plotter-browser': 'Browser pane' }
})
/** Measures the data folder and notes it (each day's last measurement is that day's size), with the range's trend. */
async function diskNow(days: unknown): Promise<DiskSummary> {
  const groups = await measureDisk(diskPlaces())
  for (const e of snapshotOf(groups)) note(e)
  const now = Date.now()
  const from = dayOf(rangeStart(rangeDays(days), now))
  return { groups, perDay: diskPerDay(eventRecord.rollups(from), daysFrom(from, dayOf(now))) }
}
/** The day's snapshot, unless the data folder was measured today already (the Disk section opened). */
function snapDiskToday(): void {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  if (!eventRecord.since(today.getTime()).some((e) => e.kind === 'disk')) void diskNow(1)
}
/** Analysis › Features over the last `d` days (opens counted from the event record's first day when it is younger). */
function featuresOver(d: number): FeaturesSummary {
  const now = Date.now()
  const from = dayOf(rangeStart(d, now))
  const events = eventRecord.rollups(from)
  const since = d >= 28 ? events[0]?.day : eventRecord.rollups(dayOf(rangeStart(28, now)))[0]?.day
  return featureUse(readFeatures(), partsOfPlan(usageRecord.rollups(from), 'chatgpt'), addDays(events.map(({ r }) => r)), since)
}
/** A Lab idea's figure over these days, from Plotter's records, or a project's (its chats' usage and its app's record). */
function measureNow(m: AnalysisMetric, days: string[], projectId?: string): number | null {
  if (!days.length) return null
  if (!projectId) return measureOver(m, days, usageRecord.rollups(days[0]!), eventRecord.rollups(days[0]!))
  const folder = projectFolder(projectId)
  const events = (folder && recordsOf(folder)?.record.rollups(days[0]!)) || []
  return measureOver(m, days, projectDays(usageRecord.rollups(days[0]!), chatsOf(projectId)).days, events)
}
/** What a try of Fix it usually costs: Claude Code's own estimate per turn over four weeks, fixes' own once there are some. */
function fixTryUsd(): number | null {
  const rolls = usageRecord.rollups(dayOf(rangeStart(28, Date.now())))
  const sum = (match: (tag: string) => boolean): { usd: number; n: number } =>
    rolls.reduce(
      (s, { r }) => Object.entries(r.keys).reduce((t, [k, v]) => (k.startsWith('claude|') && match(k.slice(7)) ? { usd: t.usd + v.costUsd, n: t.n + v.replies } : t), s),
      { usd: 0, n: 0 }
    )
  const own = sum((t) => t === 'claude-code:fix')
  const any = own.n ? own : sum((t) => t.startsWith('claude-code'))
  return any.n ? any.usd / any.n : null
}
/** Clears the caches of the window's session and of every saved partition (the browser pane's): the HTTP cache, code
 * caches, service workers with their cache storage, and shader caches. Sign-ins, cookies and site storage stay. */
async function clearCaches(): Promise<void> {
  const parts = await readdir(join(app.getPath('sessionData'), 'Partitions')).catch(() => [] as string[])
  for (const s of [session.defaultSession, ...parts.map((p) => session.fromPartition(`persist:${p}`))]) {
    await s.clearCache()
    await s.clearCodeCaches({})
    await s.clearStorageData({ storages: ['cachestorage', 'serviceworkers', 'shadercache'] })
  }
}

const iconPath = join(__dirname, '../../assets/icon.ico')
/** The repo's rules files are written this long after start-up (after the window has shown and drawn). */
const REPO_RULES_AFTER_MS = 4000

/** The launcher's splash (scripts/splash.cjs, shown while it rebuilt) goes once the window is ready. */
function closeSplash(): void {
  const pid = Number(process.env['SPLASH_PID'])
  delete process.env['SPLASH_PID']
  if (pid)
    try {
      process.kill(pid)
    } catch {
      /* already gone */
    }
}
let win: BrowserWindow | null = null

const windowBackground = (): string => (nativeTheme.shouldUseDarkColors ? '#212121' : '#ffffff')

function createWindow(): void {
  nativeTheme.themeSource = readSettings().theme ?? 'system' // before the first choice: Windows decides
  const left = readSettings().window
  const min = { width: 720, height: 500 }
  win = new BrowserWindow({
    ...openingBounds(left, screen.getAllDisplays().map((d) => d.workArea), { width: 1100, height: 760 }, min),
    minWidth: min.width,
    minHeight: min.height,
    title: 'Plotter',
    icon: nativeImage.createFromPath(iconPath),
    backgroundColor: windowBackground(),
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      plugins: true, // Chromium's PDF viewer, for the PDF preview before downloading
      webviewTag: BROWSER // the browser pane's pages (locked down in setupBrowser)
    }
  })
  // pinned to the taskbar from its window, it keeps Plotter's name and icon and starts the way the desktop shortcut
  // does; without this, Windows pins bare electron.exe, which opens an empty Electron window
  if (process.platform === 'win32') {
    const root = join(__dirname, '../..')
    win.setAppDetails({
      appId: 'com.plotter.app',
      appIconPath: iconPath,
      relaunchCommand: `"${join(process.env['SystemRoot'] ?? 'C:\\Windows', 'System32', 'wscript.exe')}" "${join(root, 'scripts', 'plotter.vbs')}"`,
      relaunchDisplayName: 'Plotter'
    })
  }
  if (BROWSER) setupBrowser(win, (url) => emit('browser:open', { url }), () => emit('browser:mark', {}))
  // it opens as it was left: its size and place, maximized or not
  const shown = win
  shown.once('ready-to-show', () => {
    showAsLeft(shown, left)
    closeSplash()
    // start-up, in the event record: from the process's start to the first window ready (its first paint follows)
    if (!startNoted) {
      note({ kind: 'start', name: 'window', ms: Math.round(process.uptime() * 1000) })
      setTimeout(snapDiskToday, DISK_SNAPSHOT_AFTER_MS).unref()
    }
    startNoted = true
  })
  keepWindowState(shown, (state) => updateSettings({ window: state }))
  // Links in replies open in the real browser, never inside Plotter.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (url !== win?.webContents.getURL()) {
      e.preventDefault()
      if (/^https?:\/\//.test(url)) void shell.openExternal(url)
    }
  })
  if (process.env['ELECTRON_RENDERER_URL']) void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  else void win.loadFile(join(__dirname, '../renderer/index.html'))
  // closing Plotter's window quits it, even while hidden pages (the browser's, a PDF's) are open: those kept it
  // running unseen, and the shortcut then only woke that window-less copy
  win.on('closed', () => {
    win = null
    app.quit()
  })
}

/** Plotter's own window may use the microphone (mic + voice mode); nothing else is granted. */
function allowMicrophone(): void {
  const own = (url: string): boolean => url.startsWith('file://') || (!!process.env['ELECTRON_RENDERER_URL'] && url.startsWith(process.env['ELECTRON_RENDERER_URL']))
  session.defaultSession.setPermissionRequestHandler((wc, permission, callback, details) => {
    const audioOnly = permission === 'media' && (details as { mediaTypes?: string[] }).mediaTypes?.every((t) => t === 'audio')
    callback(!!audioOnly && own(wc.getURL()))
  })
  session.defaultSession.setPermissionCheckHandler((wc, permission) => permission === 'media' && !!wc && own(wc.getURL()))
}

/**
 * A YouTube player embedded in the window (a reference played in its card) refuses to play without a Referer (its
 * error 153), and a page loaded from a file sends none: such requests name the app instead, as YouTube asks of apps.
 */
function identifyEmbeds(): void {
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/embed/*', 'https://www.youtube.com/embed/*'] }, (details, callback) => {
    const headers = details.requestHeaders
    if (!headers['Referer'] && !headers['referer']) headers['Referer'] = 'https://plotter.desktop.app/'
    callback({ requestHeaders: headers })
  })
}

// ---------------------------------------------------------------- one set of handlers, two doors

type Emit = (channel: string, payload: unknown) => void
const emitters = new Set<Emit>()
const emit: Emit = (channel, payload) => emitters.forEach((e) => e(channel, payload))
setAppEmitter(emit)
setPlanEmitter((u) => emit('plan:changed', u))
setEffectsEmitter(() => emit('effects:changed', {}))
setBrowserEmitter(emit)
setTerminalEmitter(emit)
if (BROWSER_ONLY) useDevPage()

const running = new Map<string, AbortController>()
const sendReply = (event: ReplyEvent): void => emit('reply:event', event)

/** Every call the window can make. The preload reaches them over IPC; the dev bridge over HTTP. */
/** How the user chose to build a suggestion (its Build sheet), checked. */
const planOf = (v: unknown): { plan?: IdeaPlan } => {
  const p = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const name = String(p['name'] ?? '').trim().slice(0, 80)
  const how = String(p['how'] ?? '').trim().slice(0, 2000)
  if (!isIdeaBecomes(p['becomes']) || !name || !how) return {}
  const into = p['becomes'] === 'line' && typeof p['into'] === 'string' ? p['into'].trim().slice(0, 80) : ''
  return { plan: { becomes: p['becomes'], name, how, ...(typeof p['projectId'] === 'string' && p['projectId'] ? { projectId: p['projectId'] } : {}), ...(into ? { into } : {}) } }
}

export const handlers: Record<string, (...args: never[]) => unknown> = {
  'auth:state': () => authState(),
  'auth:signIn': async () => {
    const state = await signIn()
    win?.show()
    win?.focus()
    return state
  },
  'auth:cancelSignIn': () => cancelSignIn(),
  'auth:signOut': () => {
    forgetModel()
    return signOut()
  },
  'auth:welcomeSeen': () => void updateSettings({ welcomeSeen: true }),

  model: () => primaryModel(),

  'speech:transcribe': (samples: Float32Array) => transcribe(samples),
  'speech:status': () => speechStatus(),
  'speech:warm': () => warmSpeech(),

  'projects:list': () => listProjects(),
  'projects:create': (name: string) => {
    // a new project joins the company open on the Company page
    const p = createProject(String(name ?? ''), activeCompanyId())
    projectsChanged()
    // the Recruiter suggests a team, once the project has something to go on (not while it is a bare "New project")
    if (worthRecruiting(p)) void runRecruit(p.id)
    return p
  },
  'projects:rename': (id: string, name: string) => {
    const list = renameProject(String(id), String(name ?? ''))
    projectsChanged()
    const p = list.find((x) => x.id === String(id))
    if (p && !p.recruit && worthRecruiting(p)) void runRecruit(p.id)
    return list
  },
  'projects:recruit': async (id: string) => (await runRecruit(String(id))) ?? undefined,
  'projects:hire': (id: string, pick: number) => hire(String(id), Number(pick)),
  'todos:list': (f: TodoFilter) => listTodos({ ...(f?.projectId ? { projectId: String(f.projectId) } : {}), ...(f?.companyId ? { companyId: String(f.companyId) } : {}), ...(Array.isArray(f?.projectIds) ? { projectIds: f.projectIds.map(String) } : {}) }),
  'todos:save': (t: Partial<Todo> & { title?: string }) => saveTodo(t ?? {}),
  'todos:remove': (id: string) => removeTodo(String(id)),
  'projects:remove': (id: string) => {
    const folder = projectFolder(String(id))
    if (folder) forgetPaidFound(folder)
    // its chats stay, outside any project
    for (const c of listChats()) if (c.projectId === id) updateChatMeta(c.id, { projectId: null })
    const list = removeProject(String(id))
    // and its copy of each design kit, and its to-dos
    forgetProjectInKits(String(id))
    forgetProjectTodos(String(id))
    forgetProjectFixes(String(id))
    forgetProjectTracks(String(id))
    forgetRelease(String(id))
    // and the Analysis warnings put away on its page
    const put = readSettings().analysisDismissed
    if (put && Object.keys(put).some((k) => k.startsWith(`project:${id}:`))) updateSettings({ analysisDismissed: Object.fromEntries(Object.entries(put).filter(([k]) => !k.startsWith(`project:${id}:`))) })
    projectsChanged()
    return list
  },
  'projects:setDecisions': (id: string, list: Decision[]) => {
    const p = setProjectDecisions(String(id), cleanDecisions(list, 'project'))
    projectsChanged()
    return p
  },
  'team:next': async (chatId: string, history: HistoryItem[], turnsLeft: number) => {
    const chat = getChat(String(chatId))
    if (!chat?.team) return { speaker: null, done: 'This is not a team chat.' }
    const list = Array.isArray(history) ? history : []
    const turn = await nextSpeaker(chat, list, Number(turnsLeft) || 0)
    // a hand-off: the member who spoke last passes the work to another (counted per pair, for combine suggestions)
    const last = list[list.length - 1]
    if (turn.speaker && last?.role === 'assistant' && last.speaker && last.speaker !== turn.speaker)
      noteHandoff(last.speaker, turn.speaker, `${chat.id}:${list.map((h) => h.role).lastIndexOf('user')}`)
    return turn
  },
  'team:suggest': (purpose: string) => suggestMembers(String(purpose ?? '')),
  'team:route': async (chatId: string, history: HistoryItem[]) => {
    const chat = getChat(String(chatId))
    if (!chat?.team) return { answer: [] }
    return routeIn(groupOf(chat), Array.isArray(history) ? history : [], `route:${chat.id}`)
  },
  'team:also': async (chatId: string, history: HistoryItem[], spoke: string[]) => {
    const chat = getChat(String(chatId))
    if (!chat?.team) return []
    return alsoIn(groupOf(chat), Array.isArray(history) ? history : [], Array.isArray(spoke) ? spoke.map(String) : [], `also:${chat.id}`)
  },
  // dev measurements only (the browser-mode server): token use per ChatGPT call
  'debug:usage': () => (BROWSER_ONLY ? usageLog : []),
  // the window shown a sign-in that ended, without ending the stored one (which the desktop app shares)
  'debug:authEnded': () => void (BROWSER_ONLY && emit('auth:changed', { signedIn: false })),
  // dev measurements only: what a ChatGPT message in this chat is set up with, part by part (characters)
  // workflowId: as the Workflow mapper (a guest in the chat) is set up on that workflow; check: as the Overseer checking its step
  'debug:setup': async (chatId: string, part?: string, workflowId?: string, check?: boolean) => {
    if (!BROWSER_ONLY) return null
    const follow = getChat(String(chatId ?? ''))?.follow
    const overseer = check ? listRoles().find((r) => r.builtin === 'overseer') : undefined
    const { parts, tools } = await buildSetup({ requestId: 'measure', chatId: String(chatId ?? ''), model: '', effort: '', history: [], ...(overseer ? { asRole: overseer.id } : {}), ...(workflowId ? { guest: { id: 'workflow' as const, workflowId: String(workflowId) } } : {}), ...(follow ? { follow: { workflowId: follow.workflowId, runId: follow.runId, ...(check ? { check: true } : {}) } } : {}) })
    // one part's whole text, to check what it says
    if (part) return parts.filter((p) => p.name === part).map((p) => p.text).join('\n\n')
    const byPack = new Map<string, { tools: number; chars: number }>()
    for (const t of tools) {
      const b = byPack.get(t.pack) ?? { tools: 0, chars: 0 }
      byPack.set(t.pack, { tools: b.tools + 1, chars: b.chars + JSON.stringify({ name: t.name, description: t.description, parameters: t.parameters }).length })
    }
    const text = new Map<string, number>()
    for (const p of parts) text.set(p.name, (text.get(p.name) ?? 0) + p.text.length)
    return { instructions: Object.fromEntries(text), tools: Object.fromEntries(byPack) }
  },
  // dev measurements only: what the next Claude Code build step in this chat is sent, part by part (characters)
  'debug:ccSetup': (chatId: string, part?: string) => (BROWSER_ONLY ? ccSetupSizes(String(chatId ?? ''), part ? String(part) : undefined) : null),
  // dev only: how well a group chat picks who answers and who else is needed (see main/routeTests.ts)
  // the asset library's tools for Claude Code, run as a builder would (dev server only)
  'debug:libraryTool': (name: string, args: Record<string, unknown>, folder?: string) => (BROWSER_ONLY ? runLibraryTool(String(name ?? ''), args ?? {}, folder ? String(folder) : undefined) : null),
  // the browser tools on a hidden page (this mode has no pane): url opens it first
  'debug:browserTool': (name: string, args: Record<string, unknown>, url?: string) => (BROWSER_ONLY ? debugBrowserTool(String(name ?? ''), args ?? {}, url ? String(url) : undefined) : null),
  // keeping as a route would (by ChatGPT, or Claude Code in a folder), without a model call
  // found: a route's own source (tested, built…), as that route's code passes it; chatId: the chat it keeps from
  'debug:keep': async (args: Record<string, unknown>, by?: 'ChatGPT' | 'Claude Code', folder?: string, found?: ItemSourceBy, chatId?: string) => {
    if (!BROWSER_ONLY) return null
    const ctx = { by: by === 'Claude Code' ? ('Claude Code' as const) : ('ChatGPT' as const), ...(folder ? { folder: String(folder) } : {}), ...(chatId ? { chatId: String(chatId) } : {}) }
    return found ? JSON.stringify(await keepItems(args ?? {}, ctx, found)) : (await runKeep(args ?? {}, ctx)).output
  },
  'debug:routeTest': (times?: number) => (BROWSER_ONLY ? runRouteTests(Math.min(5, Math.max(1, Number(times) || 2))) : null),
  // dev only (also the desktop window): every page Plotter holds (its window, the browser's tabs, hidden pages), to
  // check a closed tab is gone and a hidden one is not still playing
  'debug:pages': () =>
    process.env['ELECTRON_RENDERER_URL']
      ? webContents.getAllWebContents().map((w) => ({ id: w.id, type: w.getType(), url: w.getURL().slice(0, 90), pid: w.getOSProcessId(), audible: w.isCurrentlyAudible(), muted: w.isAudioMuted(), throttled: w.getBackgroundThrottling() }))
      : null,
  // dev only: what Plotter's window does at rest over 3 s (renderer/src/atRest.ts, also Analysis › Speed's Check at
  // rest), so "nothing runs at rest" can be checked in the desktop window too; still: pause every running animation
  // for that many seconds first (to measure what they cost)
  'debug:atRest': (still?: number) =>
    process.env['ELECTRON_RENDERER_URL'] && win ? win.webContents.executeJavaScript(`window.plotterAtRest(${Math.min(30, Math.max(0, Number(still) || 0))})`) : null,
  // Analysis › Speed: Plotter's processes' CPU over that many ms (summed, % of one core), measured beside the
  // window's own at-rest check
  'analysis:cpu': async (ms?: number) => {
    const wait = Math.min(10_000, Math.max(500, Number(ms) || 3000))
    app.getAppMetrics()
    await new Promise((r) => setTimeout(r, wait))
    return Math.round(app.getAppMetrics().reduce((n, m) => n + m.cpu.percentCPUUsage, 0) * 10) / 10
  },
  // dev only: the window's long frames over that many seconds while it is used (each with what ran in it), to find
  // what makes a click or a page slow
  'debug:frames': (seconds?: number) => {
    if (!process.env['ELECTRON_RENDERER_URL'] || !win) return null
    const ms = Math.min(60, Math.max(1, Number(seconds) || 10)) * 1000
    return win.webContents.executeJavaScript(`new Promise((done) => {
      const frames = []
      let obs = null
      try { obs = new PerformanceObserver((l) => { for (const f of l.getEntries()) frames.push({ at: Math.round(f.startTime), ms: Math.round(f.duration), block: Math.round(f.blockingDuration), render: Math.round(f.renderStart ? f.startTime + f.duration - f.renderStart : 0), style: Math.round(f.styleAndLayoutStart ? f.startTime + f.duration - f.styleAndLayoutStart : 0), scripts: f.scripts.filter((s) => s.duration > 4).sort((a, b) => b.duration - a.duration).slice(0, 4).map((s) => ({ ms: Math.round(s.duration), layout: Math.round(s.forcedStyleAndLayoutDuration), by: s.invoker.slice(0, 60), fn: s.sourceFunctionName, src: (s.sourceURL.split('/').pop() || '').split('?')[0] + ':' + s.sourceCharPosition })) }) }); obs.observe({ type: 'long-animation-frame', buffered: false }) } catch {}
      setTimeout(() => { obs?.disconnect(); done({ count: frames.length, total: frames.reduce((n, f) => n + f.ms, 0), frames: frames.sort((a, b) => b.ms - a.ms).slice(0, 25) }) }, ${ms})
    })`)
  },
  // dev only: what the ChatGPT-plan service caches, in variants (2 small paid model calls each, 12 in all: ask first);
  // only: the variants to send, by name (see cacheProbe.ts)
  'debug:cacheProbe': async (only?: string[]) => (BROWSER_ONLY ? (await import('./cacheProbe')).cacheProbe(Array.isArray(only) ? only.map(String) : undefined) : null),
  'debug:ask': async (text: string, files: unknown, effort?: string) => (BROWSER_ONLY ? (await import('./devAsk')).devAsk(String(text ?? ''), Array.isArray(files) ? files.map(String) : [], typeof effort === 'string' ? effort : undefined) : null),
  // dev only: the Overseer's play on a folder's game (actions as its play tool takes them), and ending it
  'play:ready': (folder: string, chatId?: string) => (typeof folder === 'string' && folder ? playReady(folder, typeof chatId === 'string' ? chatId : undefined) : { ready: false, kind: 'missing', why: 'No folder.' }),
  'debug:play': (folder: string, actions: unknown) => (BROWSER_ONLY ? debugPlay(String(folder ?? ''), actions) : null),
  'debug:playEnd': (folder: string) => void (BROWSER_ONLY && endPlay(String(folder ?? ''))),
  // dev only: Fix it's verdict on a folder as it stands (its checks, then the figure), as if a fix had ended there
  'debug:fixCheck': (folder: string, metric: AnalysisMetric, to: number, base?: string) => (BROWSER_ONLY ? judgeTurn(String(folder ?? ''), metric, Number(to), typeof base === 'string' ? base : undefined) : null),
  'debug:usageClear': () => {
    if (BROWSER_ONLY) usageLog.length = 0
  },
  'company:get': () => getCompany(),
  'company:list': () => listCompanies(),
  'company:create': (name: string, about?: string) => createCompany(String(name ?? ''), typeof about === 'string' ? about : undefined),
  'company:setAbout': (about: string) => setCompanyAbout(String(about ?? '')),
  'company:switchTo': (id: string) => switchCompany(String(id ?? '')),
  'company:remove': (id: string) => removeCompany(String(id ?? '')),
  'company:rename': (name: string) => renameCompany(String(name ?? '')),
  'company:place': (roleId: string, reportsTo: string | null) => placeRole(String(roleId), reportsTo ? String(reportsTo) : null),
  'company:labelLine': (roleId: string, label: string) => labelLine(String(roleId), String(label ?? '')),
  'company:link': (link: Omit<RoleLink, 'id'>) => linkRoles(link ?? ({} as Omit<RoleLink, 'id'>)),
  'company:unlink': (id: string) => unlinkRoles(String(id)),
  // prototypes beside a chat: screens that look like they work (painted on request with the user's image key)
  'sample:get': (chatId: string) => getSample(String(chatId ?? '')),
  // research before building: the Research tab of a chat's brainstorm, and the References page
  'research:forChat': (chatId: string) => researchOf(String(chatId ?? '')),
  'research:pick': (id: string, ideaId: string, pick: IdeaPick) => (['take', 'maybe', 'skip'].includes(pick) ? pickResearchIdea(String(id ?? ''), String(ideaId ?? ''), pick) : null),
  'research:still': (name: string) => researchStill(String(name ?? '')),
  'research:refs': () => allReferences(),
  'research:removeRef': (id: string, refId: string) => removeReference(String(id ?? ''), String(refId ?? '')),
  'prototype:list': (chatId: string) => prototypesOf(String(chatId ?? '')),
  'prototype:get': (id: string) => getPrototype(String(id ?? '')),
  'prototype:save': (p: Prototype) => savePrototype({ ...p, updatedAt: Date.now() }),
  'prototype:create': (input: { chatId?: string; title?: string; device?: Device }) => {
    const p = createPrototype(input ?? {})
    // started blank in a chat: that chat is making something too, so it joins a project
    if (p.chatId) joinProject(p.chatId, p.title)
    return p
  },
  'prototype:versions': (id: string) => prototypeVersions(String(id ?? '')),
  'prototype:saveVersion': (id: string, name?: string) => saveProtoVersion(String(id ?? ''), typeof name === 'string' ? name : undefined),
  'prototype:restore': (id: string, n: number) => restoreProtoVersion(String(id ?? ''), Number(n)),
  'prototype:renameVersion': (id: string, n: number, name: string) => renameProtoVersion(String(id ?? ''), Number(n), String(name ?? '')),
  'build:list': (filter: { projectId?: string; chatId?: string }) => buildItems({ ...(typeof filter?.projectId === 'string' ? { projectId: filter.projectId } : {}), ...(typeof filter?.chatId === 'string' ? { chatId: filter.chatId } : {}) }),
  'flow:list': (chatId: string) => flowsOf(String(chatId ?? '')),
  'flow:get': (id: string) => getFlow(String(id ?? '')),
  'flow:adopt': (protoId: string) => adoptScreensOf(String(protoId ?? '')),
  'assets:find': (query: string, kind?: AssetKind) => findAssets(String(query ?? ''), kind),
  'assets:aiFind': (query: string, kind?: AssetKind) => aiFindAssets(String(query ?? ''), kind),
  'assets:counts': () => assetCounts(),
  'assets:data': (id: string) => assetData(String(id ?? '')),
  'assets:thumb': (id: string) => assetThumb(String(id ?? '')),
  'assets:import': (files: { name: string; mime: string; data: string; from?: string; license?: string }[], later?: boolean) => importAssets(Array.isArray(files) ? files : [], later === true),
  'assets:packs': () => assetPacks(),
  'assets:matchSounds': (pack?: string) => matchSounds(typeof pack === 'string' && pack ? pack : undefined),
  'assets:organize': (ids: string[]) => organizeAssets(Array.isArray(ids) ? ids.map(String) : []),
  'assets:update': (id: string, patch: Record<string, unknown>) => updateAsset(String(id ?? ''), patch ?? {}),
  'assets:remove': (id: string) => removeAsset(String(id ?? '')),
  'assets:makeStatus': () => makeStatus(),
  'assets:make': (kind: AssetKind, about: string, look?: string, styleOf?: string, using?: string) => makeAsset(kind, String(about ?? ''), typeof look === 'string' ? look : undefined, typeof styleOf === 'string' && styleOf ? styleOf : undefined, using === 'pixellab' ? 'pixellab' : 'image'),
  'assets:keep': (draft: AssetDraft) => keepAsset(draft),
  'flow:versions': (id: string) => flowVersions(String(id ?? '')),
  'flow:saveVersion': (id: string, name?: string) => saveFlowVersion(String(id ?? ''), name),
  'flow:restore': (id: string, n: number) => {
    // going back on the flow: the prototype's screens follow it, as they do any change by hand
    const r = restoreFlowVersion(String(id ?? ''), Number(n))
    syncPrototype(r.before, r.flow)
    return { flow: r.flow, versions: r.versions }
  },
  'flow:renameVersion': (id: string, n: number, name: string) => renameFlowVersion(String(id ?? ''), Number(n), String(name ?? '')),
  'flow:save': (f: Flow) => {
    // a change by hand on the flow: the prototype's screens follow it (added, renamed, deleted with it)
    const before = getFlow(String(f?.id ?? ''))
    const saved = saveFlow({ ...f, updatedAt: Date.now() })
    syncPrototype(before, saved)
    return saved
  },
  'prototype:setUp': (id: string) => setUpPrototype(String(id ?? '')),
  'prototype:paint': (id: string, screen: string, outline?: string) => paintScreen(String(id ?? ''), String(screen ?? ''), typeof outline === 'string' ? outline : undefined),
  // a game's stack: its tools, how each stands on this PC, their keys
  'stack:state': (projectId: string) => toolSet(String(projectId ?? '')),
  'stack:use': (projectId: string, toolId: string, on: boolean) => useTool(String(projectId ?? ''), String(toolId ?? ''), on === true),
  'stack:tools': () => gameTools(),
  'stack:icons': () => toolIcons(),
  'stack:dismiss': (projectId: string, toolId: string) => dismissAsk(String(projectId ?? ''), String(toolId ?? '')),
  'stack:waitingOn': (projectId: string) => waitingOn(String(projectId ?? '')),
  'stack:saveKey': (partId: string, key: string | null) => saveToolKey(String(partId ?? ''), typeof key === 'string' ? key : null),
  // tools found on the web for this user, beyond Plotter's own
  'stack:found': () => foundTools(),
  'stack:find': (ask: string, group: string) => findTools(String(ask ?? ''), String(group ?? '')),
  'stack:keepFound': (tool: FoundTool, projectId?: string) => keepFoundTool(tool as never, typeof projectId === 'string' ? projectId : undefined),
  'stack:forgetFound': (id: string) => forgetFoundTool(String(id ?? '')),
  // the pixel editor's files (the window reads and writes the sprites itself)
  'pixel:list': () => listSprites(),
  'pixel:open': (path: string) => openSprite(String(path ?? '')),
  'pixel:save': (path: string, data: string) => saveSpriteBytes(String(path ?? ''), String(data ?? '')),
  'pixel:newPath': (folder: string | null, name: string) => newSpritePath(folder ? String(folder) : null, String(name ?? '')),
  'pixel:pick': async () => {
    if (!win) return null
    const r = await dialog.showOpenDialog(win, { title: 'Open a sprite', filters: [{ name: 'Sprites', extensions: ['aseprite', 'ase'] }], properties: ['openFile'] })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  },
  'pixel:export': (path: string, options: PixelExport) => exportSpriteFile(String(path ?? ''), options ?? { as: 'png' }),
  'pixel:reveal': (path: string) => revealFile(String(path ?? '')),
  'pixel:watch': (path: string | null) => watchSprite(path ? String(path) : null, (e) => emit('pixel:changed', e)),
  'lab:get': () => {
    settleLab()
    // the chat an idea came from, under its title now (it may have been named after the idea was noted)
    const s = readLab()
    return { ...s, ideas: s.ideas.map((i) => (i.from.chatId ? { ...i, from: { ...i.from, chatTitle: getChat(i.from.chatId)?.title ?? i.from.chatTitle } } : i)) }
  },
  // from Analysis' Look into this: the figure it should move is measured now, over the page's range, the same way
  // it is measured again later (left out when nothing was recorded)
  'lab:add': (idea: { title: string; claim: string; predicted?: Omit<LabPrediction, 'from'> }) => {
    const p = idea?.predicted
    const from = p ? measureNow(p.metric, rangeDaysOf(rangeDays(p.days), Date.now())) : null
    return addIdea({ title: idea?.title ?? '', claim: idea?.claim ?? '', ...(p && from !== null ? { predicted: { ...p, days: rangeDays(p.days), from } } : {}) })
  },
  'lab:update': (id: string, change: Record<string, unknown>) => {
    // what the user may change by hand (a test's result and progress come only from a run)
    const c = change ?? {}
    const status = c['status'] === 'dismissed' || c['status'] === 'new' ? { status: c['status'] as 'dismissed' | 'new' } : {}
    return updateIdea(String(id), {
      ...(typeof c['title'] === 'string' && c['title'].trim() ? { title: c['title'].trim().slice(0, 120) } : {}),
      ...(typeof c['claim'] === 'string' && c['claim'].trim() ? { claim: c['claim'].trim().slice(0, 600) } : {}),
      ...(c['test'] && typeof c['test'] === 'object' ? { test: c['test'] as LabTest } : {}),
      ...planOf(c['plan']),
      ...status
    })
  },
  // a suggestion that becomes a project is made at once (no chat); one that becomes a workflow, once its mapper starts
  'lab:startProject': (id: string) => startProject(String(id)),
  'lab:buildFolder': (id: string) => capabilityBuild(String(id)),
  'lab:built': (id: string, chatId?: string) => {
    const idea = getIdea(String(id))
    if (!idea) return readLab()
    markBuilt(idea.id, { becomes: idea.plan?.becomes ?? idea.becomes ?? 'workflow', name: idea.plan?.name ?? idea.title, at: Date.now(), ...(chatId ? { chatId: String(chatId) } : {}) })
    return readLab()
  },
  'lab:remove': (id: string) => {
    stopLab(String(id))
    return removeIdea(String(id))
  },
  'lab:setCapture': (on: boolean) => setLabCapture(!!on),
  'lab:estimate': (test: LabTest) => estimateLab(test),
  'lab:run': (id: string, test: LabTest) => startLab(String(id), test),
  'lab:stop': (id: string) => stopLab(String(id)),
  'lab:keep': (id: string, draft?: Record<string, unknown>) => keepWaiting(String(id), draft && typeof draft === 'object' ? draft : undefined),
  'lab:keepNew': (kind: KeepKind, draft: Record<string, unknown>) => keepByHand(kind, draft ?? {}),
  'lab:toInbox': (ids: string[]) => toInbox(Array.isArray(ids) ? ids.map(String) : []),
  'lab:media': (name: string) => mediaData(String(name ?? '')),
  'lab:undo': (joinId: string) => {
    undoJoin(String(joinId))
    return readLab()
  },
  'roles:interview': async (messages: { role: 'user' | 'assistant'; text: string }[]) => {
    const r = await roleInterview(Array.isArray(messages) ? messages.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: String(m.text ?? '') })) : [])
    return { reply: r.reply, ...(r.role && String(r.role.name ?? '').trim() ? { draft: cleanDraft({ purpose: String(r.role.tagline ?? r.role.name), ...r.role }) } : {}) }
  },
  'roles:list': () => listRoles(),
  'roles:suggestTools': async (id: string) => {
    const role = getRole(String(id))
    if (!role) throw new Error('No such role.')
    const tools = await suggestRoleTools(role, (role.wishes ?? []).filter((w) => w.from === 'work').map((w) => `${w.tool}: ${w.why}`))
    return addWishes(role.id, tools, 'review') ?? role
  },
  'roles:kit': (id: string) => roleKit(String(id)),
  'roles:link': (id: string, kind: string, ref: string, on: boolean) => linkRole(String(id), kind === 'plugin' ? 'plugin' : kind === 'tool' ? 'tool' : 'skill', String(ref), !!on),
  'roles:suggestMore': async (id: string) => {
    const role = getRole(String(id))
    if (!role) throw new Error('No such role.')
    const kit = roleKit(role.id)
    const ideas = await suggestRoleKit(role, { skills: kit.skills.map((s) => s.name), tools: kit.tools.map((t) => t.name) })
    return addIdeas(role.id, ideas)
  },
  'roles:dismissIdea': (id: string, name: string) => dismissIdea(String(id), String(name ?? '')),
  'roles:grantWish': (id: string, tool: string, give: boolean) => grantWish(String(id), String(tool ?? ''), !!give),
  'roles:combineDraft': async (a: string, b: string) => {
    const ra = getRole(String(a))
    const rb = getRole(String(b))
    if (!ra || !rb || ra.id === rb.id) throw new Error('Pick two different roles.')
    const draft = cleanDraft(await draftCombinedRole(ra, rb))
    if (!draft.name) throw new Error('ChatGPT did not draft the combined role. Try again.')
    return { draft, tradeoff: mergeTradeoff(ra, rb, draft) }
  },
  'roles:combine': (a: string, b: string, draft: RoleDraft) => {
    const ra = getRole(String(a))
    const rb = getRole(String(b))
    if (!ra || !rb || ra.id === rb.id) throw new Error('Pick two different roles.')
    const made = saveCombined(ra, rb, cleanDraft(draft))
    setRetired(ra.id, true)
    setRetired(rb.id, true)
    replaceInChart(ra.id, rb.id, made.id)
    return getRole(made.id) ?? made
  },
  'roles:restore': (id: string) => setRetired(String(id), false),
  'roles:combineSuggestions': () => combineSuggestions(listRoles()),
  'roles:dismissCombo': (a: string, b: string) => dismissCombo(String(a), String(b)),
  'company:setPrefer': (prefer: 'cost' | 'speed') => setPrefer(prefer === 'speed' ? 'speed' : 'cost'),
  'roles:save': async (role: RoleDraft & { id?: string }) => {
    const saved = saveRole({ ...role })
    if (role.id) return saved
    // a new role: the skills and tools its job needs, linked when you have them; the rest shown as good to have
    if (saved.ideas?.length) return adoptIdeas(saved.id)
    // made without a ChatGPT draft: one call names what it needs (in the background, so saving is not held up)
    void suggestRoleKit(saved, { skills: [], tools: [] })
      .then((ideas) => (addIdeas(saved.id, ideas), adoptIdeas(saved.id)))
      .catch(() => undefined)
    return saved
  },
  'roles:remove': (id: string) => removeRole(String(id)),
  'roles:draft': async (input: { name: string; purpose: string }) => cleanDraft(await draftRole({ name: String(input?.name ?? ''), purpose: String(input?.purpose ?? '') })),
  'projects:setRole': (id: string, d: RoleDeployment) => {
    const p = setProjectRole(String(id), d)
    projectsChanged()
    return p
  },
  'projects:removeRole': (id: string, roleId: string) => {
    const p = removeProjectRole(String(id), String(roleId))
    projectsChanged()
    return p
  },
  'projects:setKit': (id: string, kitId: string | null) => {
    const p = setProjectKit(String(id), kitId ? String(kitId) : null)
    projectsChanged()
    return p
  },
  'projects:setBrand': (id: string, brandId: string | null) => {
    const p = setProjectBrand(String(id), brandId ? String(brandId) : null)
    projectsChanged()
    return p
  },
  'projects:setKinds': (id: string, kinds: ProjectKind[] | null) => {
    const p = setProjectKinds(String(id), Array.isArray(kinds) ? kinds : null)
    projectsChanged()
    return p
  },
  'projects:setScope': (id: string, scope: ProjectScope | null) => {
    const p = setProjectScope(String(id), scope && typeof scope === 'object' ? scope : null, kindsOf(String(id)).kinds)
    projectsChanged()
    return p
  },
  'projects:kinds': (id: string) => kindsOf(String(id)),
  'projects:way': (id: string) => projectWay(String(id)),
  'projects:markWay': (id: string, stepId: string, mark: Omit<WayMark, 'at'> | null) => {
    const as = mark?.as
    markWay(String(id), String(stepId), as === 'skipped' || as === 'byHand' || as === 'other' ? { as, ...(mark?.note ? { note: String(mark.note) } : {}), at: Date.now() } : null)
    projectsChanged()
    return projectWay(String(id))
  },
  'projects:ways': () => ({ ...seedWays().ways }),
  'projects:release': (id: string) => releaseOf(String(id)),
  'projects:releaseRun': async (id: string, slow: boolean) => {
    const s = await runRelease(String(id), slow === true)
    projectsChanged()
    return s
  },
  'projects:releaseConfirm': (id: string, checkId: string, yes: boolean) => {
    setReleaseWord(String(id), String(checkId), { confirmed: yes === true })
    projectsChanged()
    return releaseOf(String(id))
  },
  'projects:releaseRisk': (id: string, checkId: string, why: string | null) => {
    setReleaseWord(String(id), String(checkId), { risk: typeof why === 'string' ? why : null })
    projectsChanged()
    return releaseOf(String(id))
  },
  'projects:setWay': (id: string, workflowId: string | null) => {
    setProjectWay(String(id), workflowId ? String(workflowId) : null)
    projectsChanged()
    return projectWay(String(id))
  },
  'projects:pickRule': (id: string, topic: string, ruleId: string | null) => {
    const p = setRulePick(String(id), String(topic ?? ''), ruleId ? String(ruleId) : null)
    projectsChanged()
    return p
  },
  'parts:list': () => listParts(),
  'parts:files': (id: string) => partFiles(String(id)),
  'parts:remove': (id: string) => removePart(String(id)),
  'parts:openFolder': async (id?: string) => {
    const folder = id ? join(partsFolder(), String(id)) : partsFolder()
    if (!folder) return
    if (BROWSER_ONLY) return showInExplorer(folder)
    await shell.openPath(folder)
  },
  'studies:list': () => listStudies(),
  'studies:remove': (id: string) => removeStudy(String(id)),
  'studies:startProject': (id: string) => startProjectFromStudy(String(id)),
  'tracks:plan': (studyId: string) => trackPlan(String(studyId ?? '')),
  'tracks:start': (studyId: string, again?: boolean) => startTracks(String(studyId ?? ''), (u) => emit('claudeCode:update', u), again === true),
  'tracks:get': (id: string) => getTracks(String(id ?? '')),
  'tracks:again': (id: string, trackId: string) => trackAgain(String(id ?? ''), String(trackId ?? ''), (u) => emit('claudeCode:update', u)),
  'tracks:leave': (id: string, trackId: string) => leaveTrack(String(id ?? ''), String(trackId ?? ''), (u) => emit('claudeCode:update', u)),
  'tracks:findAssets': (id: string) => findStandIns(String(id ?? ''), (u) => emit('claudeCode:update', u)),
  'studies:windows': () => listWindows(),
  'studies:play': (window: string, part: string) => startStudyPlay(String(window ?? ''), String(part ?? '')),
  'studies:readCode': (folder: string, part: string, without?: boolean) => startCodeStudy(String(folder ?? ''), String(part ?? ''), without === true),
  'studies:downloaded': () => downloadedBuilds(),
  'studies:pick': (id: string, findingId: string, pick: FindingPick | null) => pickFinding(String(id ?? ''), String(findingId ?? ''), pick ?? null),
  'studies:breakdown': (id: string, change: BreakdownChange) => changeStudyBreakdown(String(id ?? ''), change),
  'studies:interpret': (id: string) => interpretStudy(String(id ?? '')),
  'studies:frame': (name: string) => frameData(String(name ?? '')),
  'studies:assets': (id: string) => studyAssets(String(id ?? '')),
  'studies:asset': (id: string, path: string) => studyAsset(String(id ?? ''), String(path ?? '')),
  'effects:list': () => listEffects(),
  'effects:remove': (id: string) => removeEffect(String(id ?? '')),
  'effects:removeWay': (id: string, wayId: string) => removeWay(String(id ?? ''), String(wayId ?? '')),
  'perf:get': () => getPerfKit(),
  'perf:saveRule': (rule: RulePatch) => savePerfRule({ ...rule, text: String(rule?.text ?? '') }),
  'perf:saveBudget': (b: Partial<PerfBudget> & { name: string; limit: string }) => savePerfBudget({ ...b, name: String(b?.name ?? ''), limit: String(b?.limit ?? '') }),
  'perf:savePattern': (p: Partial<PerfPattern> & { name: string; code: string }) => savePerfPattern({ ...p, name: String(p?.name ?? ''), code: String(p?.code ?? '') }),
  'perf:remove': (kind: string, id: string) => removePerfItem(kind === 'budget' ? 'budget' : kind === 'pattern' ? 'pattern' : 'rule', String(id)),
  'brands:list': () => listBrands(),
  'brands:get': (id: string) => getBrand(String(id)),
  'brands:create': (name: string, copyFrom?: string) => createBrand(String(name ?? ''), copyFrom ? String(copyFrom) : undefined),
  'brands:update': (id: string, patch: BrandPatch) => updateBrand(String(id), patch ?? {}),
  'brands:remove': (id: string) => removeBrand(String(id)),
  'brands:setDefault': (id: string) => setDefaultBrand(String(id)),
  'brands:saveRule': (id: string, rule: Partial<KitRule> & { text: string }) => saveBrandRule(String(id), { ...rule, text: String(rule?.text ?? '') }),
  'brands:removeRule': (id: string, ruleId: string) => removeBrandRule(String(id), String(ruleId)),
  'kits:list': () => listKits(),
  'kits:get': (id: string) => getKit(String(id)),
  'kits:create': (name: string, copyFrom?: string) => createKit(String(name ?? ''), copyFrom ? String(copyFrom) : undefined),
  'kits:update': (id: string, patch: KitPatch) => updateKit(String(id), patch ?? {}),
  'kits:remove': (id: string) => removeKit(String(id)),
  'kits:setDefault': (id: string) => setDefaultKit(String(id)),
  'kits:saveRule': (id: string, rule: Partial<KitRule> & { text: string }) => saveRule(String(id), { ...rule, text: String(rule?.text ?? '') }),
  'kits:removeRule': (id: string, ruleId: string) => removeRule(String(id), String(ruleId)),
  'kits:saveComponent': (id: string, c: Partial<KitComponent> & { name: string; code: string }) =>
    saveComponent(String(id), { ...c, name: String(c?.name ?? ''), code: String(c?.code ?? '') }),
  'kits:removeComponent': (id: string, cid: string) => removeComponent(String(id), String(cid)),
  'kits:usage': (id: string) => listUsage(String(id)),
  'kits:projectState': (projectId: string) => projectKit(String(projectId)),
  'kits:compare': (projectId: string, changeId: string) => compareKitChange(String(projectId), String(changeId)),
  'kits:take': (projectId: string, changeId: string, merged?: string) => takeKitChange(String(projectId), String(changeId), typeof merged === 'string' ? merged : undefined),
  'kits:skip': (projectId: string, changeId: string) => skipKitChange(String(projectId), String(changeId)),
  'kits:mergeWithAI': (projectId: string, changeId: string) => mergeKitChangeWithAI(String(projectId), String(changeId)),
  'kits:offer': (projectId: string, key: string, asVariant?: boolean) => offerKitChange(String(projectId), String(key), !!asVariant),
  'kits:dropOwn': (projectId: string, key: string) => dropOwnKitChange(String(projectId), String(key)),
  'terminal:open': (cwd: string | null, cols: number, rows: number) => openTerminal(typeof cwd === 'string' ? cwd : null, Number(cols), Number(rows)),
  'terminal:list': () => listTerminals(),
  'terminal:write': (id: string, data: string) => writeTerminal(String(id), String(data ?? '')),
  'terminal:resize': (id: string, cols: number, rows: number) => resizeTerminal(String(id), Number(cols), Number(rows)),
  'terminal:close': (id: string) => closeTerminal(String(id)),
  'browser:capture': (webContentsId: number) => capturePage(Number(webContentsId)),
  'browser:captureUrl': (url: string, width: number, height: number) => captureUrl(String(url), Number(width), Number(height)),
  'browser:saveMarkup': (dataUrl: string) => saveMarkup(String(dataUrl)),
  'browser:show': (url: string) => void (/^https?:\/\//.test(String(url)) && emit('browser:open', { url: String(url) })),
  'browser:state': (s: BrowserState) => setBrowserState(s),
  'browser:downloadList': () => browserDownloads(),
  'browser:downloadAnswer': (id: string, ok: boolean, always?: boolean) => answerDownload(String(id), !!ok, !!always),
  'browser:downloadSites': () => downloadSites(),
  'browser:downloadSiteRemove': (host: string) => removeDownloadSite(String(host)),
  'browser:downloadDismiss': (id: string) => dismissDownload(String(id)),
  'browser:downloadShow': (id: string) => showDownload(String(id)),
  'browser:mirrorSize': (w: number, h: number, scale: number) => setMirrorSize(Number(w), Number(h), Number(scale)),
  'browser:mirrorInput': (input: MirrorInput) => mirrorInput(input),
  'kits:addFromReply': (projectId: string | null, piece: KitPieceOffer, chatTitle?: string) => {
    const kit = kitFor(listProjects().find((p) => p.id === projectId)?.kitId, projectId ?? undefined)
    if (!kit) throw new Error('There is no design kit to add it to.')
    return addPieceFromReply(kit.id, { name: String(piece?.name ?? ''), code: String(piece?.code ?? ''), useWhen: piece?.useWhen, of: piece?.of, uses: piece?.uses }, chatTitle ? String(chatTitle) : undefined)
  },
  'kits:versionCode': (id: string, cid: string, v: number) => versionCode(String(id), String(cid), Number(v)),
  'kits:restoreVersion': (id: string, cid: string, v: number) => restoreVersion(String(id), String(cid), Number(v)),
  'kits:addUseWhen': (id: string, cid: string, situation: string) => addUseWhen(String(id), String(cid), String(situation ?? '')),
  'kits:openFolder': async (id: string) => {
    const folder = kitFolder(String(id))
    if (BROWSER_ONLY) return showInExplorer(folder)
    await shell.openPath(folder)
  },

  'library:list': () => listLibrary(),
  'library:get': (ref: LibraryRef) => getLibraryItem(ref),
  // each provider's own model list is checked at most once a day (offline: what was known)
  'images:status': async () => (await refreshImageModels(), imageKeyStatus()),
  'images:setKey': (key: string, provider?: string) => setImageKey(String(key ?? ''), /^(openai|google|c[0-9a-f]{8})$/.test(String(provider)) ? String(provider) : 'openai'),
  'images:clearKey': (provider?: string) => clearImageKey(/^(openai|google|c[0-9a-f]{8})$/.test(String(provider)) ? String(provider) : 'openai'),
  'images:setOn': (on: boolean) => setImageOn(!!on),
  'images:icons': () => imageProviderIcons(),
  'images:addCustom': (p: Record<string, unknown>) =>
    addCustomImageProvider({ name: String(p?.['name'] ?? ''), baseUrl: String(p?.['baseUrl'] ?? ''), model: String(p?.['model'] ?? ''), key: String(p?.['key'] ?? ''), ...(p?.['keyUrl'] ? { keyUrl: String(p['keyUrl']) } : {}) }),
  'images:removeCustom': (id: string) => removeCustomImageProvider(String(id ?? '')),
  'images:setOptions': (patch: Record<string, unknown>) => {
    setImageOptions({ model: typeof patch?.['model'] === 'string' ? patch['model'] : undefined, quality: patch?.['quality'] as 'low' | 'medium' | 'high' | undefined })
    return imageKeyStatus()
  },

  'chats:list': () => listChats(),
  'chats:get': (id: string) => {
    const chat = getChat(id)
    return chat ? settleStale(chat) : null
  },
  'chats:save': (chat: Chat) => {
    saveChat(chat)
    if (chat.kind !== 'claude') updateSettings({ lastModel: chat.model })
  },
  'chats:remove': (id: string) => {
    stopClaude(String(id))
    // a group: stop its Claude Code members and forget their sessions
    forgetGroup(String(id))
    keepStoryOf(String(id))
    removeChat(id)
  },
  // every chat goes, and only the chats (a chat's file): its workflow diagrams, project, to-dos, what was decided and any code
  // folder Claude Code worked in are not touched; running Claude Code sessions are stopped first
  'chats:removeAll': () => {
    for (const c of listChats()) {
      stopClaude(c.id)
      forgetGroup(c.id)
      keepStoryOf(c.id)
      removeChat(c.id)
    }
    return listChats()
  },
  'chats:update': (id: string, patch: ChatMetaPatch) => {
    updateChatMeta(String(id), patch ?? {})
    return listChats()
  },
  'chats:title': (userText: string, replyText: string) => generateTitle(userText, replyText),
  'chats:suggest': (kind: string, userText: string, replyText: string, chatId?: string) => {
    // in a project's Plotter chat: the next step of its way when one just finished, with no model call; else the guess, told the step
    const chat = kind === 'claude' || !chatId ? null : getChat(String(chatId))
    const way = chat?.projectId && !chat.parentId ? waySuggestion(chat.projectId) : null
    if (way?.ask) return way.ask
    return generateSuggestion(kind === 'claude' ? 'claude' : 'chatgpt', String(userText ?? ''), String(replyText ?? ''), way?.hint)
  },
  'ui:put': (html: string, dark: boolean, live?: boolean) => putUiFrame(String(html), !!dark, !!live),

  'features:get': () => readFeatures(),
  'features:set': (patch: Partial<Features>) => updateFeatures(patch ?? {}),
  'proofRules:get': () => readSettings().proofRules ?? {},
  'proofRules:set': (rules: ProofRules) => updateSettings({ proofRules: rules ?? {} }).proofRules ?? {},
  'decided:you': () => aboutYou(),
  'decided:setYou': (list: Decision[]) => setAboutYou(cleanDecisions(list, 'you')),
  'decided:apply': (chatId: string, items: { you?: DecidedItem[]; project?: DecidedItem[] }, msgId: string) => applyShared(String(chatId), items ?? {}, String(msgId ?? '')),
  'connectors:list': () => listConnectors(),
  'connectors:setGoogleClient': (id: string, secret: string) => setGoogleClient(String(id), String(secret)),
  'connectors:setNotionToken': (token: string) => setNotionToken(String(token)),
  'connectors:connect': (id: ConnectorId) => connectService(id),
  'connectors:disconnect': (id: ConnectorId) => disconnectService(id),
  'connectors:setEnabled': (id: ConnectorId, on: boolean) => setConnectorEnabled(id, !!on),
  'python:status': () => pythonStatus(),

  'market:list': () => listMarket(),
  'market:save': (tool: MarketToolInput) => saveMarketTool(tool ?? ({} as MarketToolInput)),
  'market:remove': (id: string) => removeMarketTool(String(id)),
  'market:setConnected': (id: string, on: boolean) => setMarketConnected(String(id), !!on),
  'market:check': (id: string) => checkMarketTool(String(id)),
  'market:setApproval': (id: string, level: ToolApproval) => setMarketApproval(String(id), level),
  'market:signIn': (id: string) => signInTool(String(id)),
  'market:signOut': (id: string) => signOutTool(String(id)),
  'plugins:popular': () => popular(),
  'plugins:popularIcons': () => popularIcons(),
  'plugins:serverDetails': (target: { popularId?: string; toolId?: string }, refresh?: boolean) => serverDetails({ ...(target?.popularId ? { popularId: String(target.popularId) } : {}), ...(target?.toolId ? { toolId: String(target.toolId) } : {}) }, !!refresh),
  'plugins:serverSkill': (target: { popularId?: string; toolId?: string }, uri: string) => serverSkill({ ...(target?.popularId ? { popularId: String(target.popularId) } : {}), ...(target?.toolId ? { toolId: String(target.toolId) } : {}) }, String(uri)),
  'plugins:addPopular': (id: string, key?: string) => addPopular(String(id), key ? String(key) : undefined),
  'skills:list': () => listSkills(),
  'skills:get': (id: string) => getSkill(String(id)),
  'skills:readFile': (id: string, path: string) => readSkillFile(String(id), String(path)),
  'skills:save': (draft: SkillDraft) => (saveSkill(draft, draft?.id ? undefined : 'you'), listSkills()),
  'skills:setEnabled': (id: string, on: boolean) => setSkillEnabled(String(id), !!on),
  'skills:remove': (id: string) => removeSkill(String(id)),
  'skills:check': (draft: SkillDraft) => skillCheck(draft ?? { name: '', description: '' }, ['SKILL.md', ...(draft?.files ?? []).map((f) => String(f.path))]),
  'skills:download': (id: string) => downloadSkill(String(id)),
  'skills:upload': (input: { zip?: string; files?: { path: string; base64: string }[] }) => uploadSkills(input ?? {}),
  'plugins:list': () => listPlugins(),
  'plugins:call': (id: string, call: PluginCall) => callPlugin(String(id), call),
  'plugins:save': (pl: Omit<PluginInfo, 'id' | 'addedAt' | 'source'> & { id?: string }) => savePlugin(pl),
  'plugins:remove': (id: string) => removePlugin(String(id)),
  'plugins:edit': (id: string, patch: PluginDetailsPatch) => editPlugin(String(id), patch ?? {}),
  'plugins:setEnabled': (id: string, on: boolean) => setPluginEnabled(String(id), !!on),
  'plugins:setIcon': (id: string, icon: string | null) => setPluginIcon(String(id), icon ? String(icon) : null),
  'plugins:upload': (input: { zip?: string; files?: { path: string; base64: string }[] }) => uploadPlugin(input ?? {}),
  'plugins:catalog': () => catalog(),
  'plugins:addFromCatalog': (kind: 'skill' | 'plugin', id: string) => addFromCatalog(kind === 'plugin' ? 'plugin' : 'skill', String(id)),
  'plugins:builtinApproval': () => builtinApprovals(),
  'plugins:setBuiltinApproval': (id: string, level: ToolApproval) => setBuiltinApproval(String(id), level),
  'approvals:answer': (id: string, allow: boolean) => answerApproval(String(id), !!allow),

  // Send to Claude Code: the user's own Claude Code runs a task in a project folder (see claudeCode.ts).
  'claudeCode:available': () => claudeCodeAvailable(),
  'claudeCode:folders': () => recentFolders(),
  'claudeCode:pickFolder': async () => {
    if (!win) return false // dev browser mode: no window to attach the chooser to (it would open hidden)
    const r = await dialog.showOpenDialog(win, { title: 'Choose the project folder for Claude Code', properties: ['openDirectory'] })
    return r.canceled ? null : (r.filePaths[0] ?? null)
  },
  'claudeCode:send': (chatId: string, messageId: string, beside?: BesideChat) => sendToClaude(String(chatId), String(messageId), (u) => emit('claudeCode:update', u), beside),
  'claudeCode:sendShared': (chatId: string, messageId: string) => sendShared(String(chatId), String(messageId), (u) => emit('claudeCode:update', u), (e) => emit('claudeCode:shared', e)),
  'claudeCode:sendMember': (chatId: string, messageId: string, roleId: string, by: string) => sendMember(String(chatId), String(messageId), String(roleId), String(by || 'you'), (u) => emit('claudeCode:update', u)),
  'claudeCode:suggestFolder': (name: string) => suggestProjectFolder(String(name ?? '')),
  'claudeCode:makeFolder': (path: string) => makeProjectFolder(String(path ?? '')),
  'claudeCode:folderExists': (path: string) => !!path && existsSync(String(path)),
  'claudeCode:stop': (chatId: string) => stopClaude(String(chatId)),
  'claudeCode:live': (messageId: string) => liveReply(String(messageId)),
  'app:panel': (chatId: unknown, projectId: unknown) => {
    const chat = typeof chatId === 'string' && chatId ? getChat(chatId) : null
    const folder = chat?.coder?.folder ?? chat?.cc?.folder ?? (typeof projectId === 'string' && projectId ? projectFolder(projectId) : null)
    return folder && existsSync(folder) ? appPanel(folder, tracksOfFolder(folder), panelThumb) : null
  },
  'app:start': (folder: unknown, launch: unknown) => (typeof folder === 'string' && folder ? startApp(folder, RUNNERS, typeof launch === 'string' ? launch : undefined, appChanged) : { how: 'none', why: 'No folder.' }),
  'app:covers': (ids: unknown) => {
    const out: Record<string, string | null> = {}
    for (const id of Array.isArray(ids) ? ids.filter((x): x is string => typeof x === 'string').slice(0, 60) : []) {
      const folder = projectFolder(id)
      out[id] = folder && existsSync(folder) ? coverOf(folder, panelThumb) : null
    }
    return out
  },
  'app:stop': (folder: unknown) => typeof folder === 'string' && stopApp(folder, appChanged),
  'app:restart': (folder: unknown) => (typeof folder === 'string' && folder ? restartApp(folder, RUNNERS, appChanged) : { how: 'none', why: 'No folder.' }),
  'claudeCode:openFolder': async (folder: string) => {
    if (typeof folder !== 'string' || !folder) return
    if (BROWSER_ONLY) return showInExplorer(folder)
    await shell.openPath(folder)
  },

  'workflow:list': (filter: { chatId?: string; projectId?: string; companyId?: string }) => listWorkflows(filter && typeof filter === 'object' ? { ...(filter.chatId ? { chatId: String(filter.chatId) } : {}), ...(filter.projectId ? { projectId: String(filter.projectId) } : {}), ...(filter.companyId ? { companyId: String(filter.companyId) } : {}) } : {}),
  'workflow:get': (id: string) => getWorkflow(String(id)),
  'workflow:create': (input: { chatId?: string; projectId?: string; title?: string; goal?: string }) => createWorkflow(input ?? {}),
  'workflow:apply': (id: string, edits: WorkflowEdit[]) => editWorkflow(String(id), Array.isArray(edits) ? edits : [], 'user').ops,
  'workflow:remove': (id: string) => removeWorkflow(String(id)),
  'workflow:undo': (id: string, redo?: boolean) => undoWorkflow(String(id), !!redo),
  'workflow:undoInfo': (id: string) => undoInfo(String(id)),
  'workflow:note': (id: string, seen: number, copyId?: string, point?: { copyId?: unknown; ids?: unknown }) =>
    workflowNote(
      String(id),
      Number.isFinite(Number(seen)) ? Number(seen) : 0,
      copyId ? String(copyId) : undefined,
      point && Array.isArray(point.ids) ? { copyId: String(point.copyId ?? ''), ids: point.ids.map(String).slice(0, 30) } : undefined
    ),
  'workflow:follow': (id: string, change: FollowChange) => followWorkflow(String(id), change),
  'workflow:check': () => stepCheck(),
  'workflow:runCheck': () => runStepCheck(),
  'workflow:applyChange': (id: string) => applyStepChange(String(id)),
  'workflow:dismissChange': (id: string) => dismissStepChange(String(id)),
  'workflow:import': (text: string, projectId?: string) => importWorkflow(String(text ?? ''), projectId ? String(projectId) : undefined),

  'reply:send': (req: SendRequest) => {
    const ctrl = new AbortController()
    running.set(req.requestId, ctrl)
    const id = req.requestId
    void reply(
      req,
      {
        onDelta: (text) => sendReply({ requestId: id, type: 'delta', text }),
        onActivity: (label) => sendReply({ requestId: id, type: 'activity', label }),
        onThought: (title) => sendReply({ requestId: id, type: 'thought', title }),
        onSource: (s) => sendReply({ requestId: id, type: 'source', url: s.url, title: s.title }),
        onToolRun: (run) => sendReply({ requestId: id, type: 'tool', run })
      },
      ctrl.signal
    )
      .then((usage) => sendReply({ requestId: req.requestId, type: 'done', ...(usage?.calls ? { usage } : {}) }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) {
          sendReply({ requestId: req.requestId, type: 'error', code: 'stopped', message: 'Stopped.' })
          return
        }
        const re = err instanceof ReplyError ? err : null
        sendReply({
          requestId: req.requestId,
          type: 'error',
          code: re?.code ?? 'error',
          message: err instanceof Error ? err.message : String(err)
        })
      })
      .finally(() => running.delete(req.requestId))
  },
  'reply:stop': (requestId: string) => running.get(requestId)?.abort(),

  'theme:set': (theme: 'light' | 'dark') => {
    if (theme !== 'light' && theme !== 'dark') return
    nativeTheme.themeSource = theme
    updateSettings({ theme })
    win?.setBackgroundColor(windowBackground())
  },

  'plan:usage': () => planUsage(),
  // the window's events: a page opened, a feature asked for, slow frames on a page, its first paint (timed from here)
  'events:track': (kind: unknown, name: unknown, n?: unknown, ms?: unknown) => {
    const e = windowEvent(kind, name, n, ms, () => process.uptime() * 1000)
    if (e) note(e as Omit<AppEvent, 'at'>)
  },
  'plan:summary': (days: number, focus?: { who?: unknown; group?: unknown }) => {
    const d = rangeDays(days)
    const now = Date.now()
    const pick = focus && (focus.who === 'chatgpt' || focus.who === 'claude') && typeof focus.group === 'string' ? { who: focus.who as PlanWho, group: focus.group } : undefined
    seedClaudeTurns()
    return { ...summarize(usageRecord.rollups(dayOf(rangeStart(d, now))), d, now, pick), forecast: planForecast() }
  },
  'analysis:costs': (days: number) => {
    const d = rangeDays(days)
    const now = Date.now()
    const from = dayOf(rangeStart(d, now))
    const claude = summarize(usageRecord.rollups(from), d, now).plans.find((p) => p.who === 'claude')
    return costsOf(eventRecord.rollups(from), daysFrom(from, dayOf(now)), paidService, { usd: claude?.costUsd ?? 0, tokens: claude?.tokens ?? 0 })
  },
  // a paid service's own page, in the real browser (web addresses only)
  'analysis:openSite': (url: unknown) => {
    if (typeof url === 'string' && /^https:\/\//.test(url)) void shell.openExternal(url)
  },
  'analysis:speed': (days: number) => {
    const d = rangeDays(days)
    const now = Date.now()
    const from = dayOf(rangeStart(d, now))
    return speedOf(eventRecord.rollups(from), daysFrom(from, dayOf(now)), summarize(usageRecord.rollups(from), d, now).plans)
  },
  'analysis:disk': (days: number) => diskNow(days),
  'analysis:clearCaches': async (days: number) => {
    await clearCaches()
    return diskNow(days)
  },
  'analysis:features': (days: number) => featuresOver(rangeDays(days)),
  // a project's Analysis tab: what building it cost (its chats' sums) and what its app recorded in its folder
  'analysis:projectState': (id: string): ProjectAnalysisState => {
    const folder = projectFolder(String(id))
    return { folder, recording: !!folder && !!recordsOf(folder), budget: folder ? budgetState(folder, appDays(String(id), 28).days) : null }
  },
  'analysis:projectTokens': (id: string, days: number, focus?: { who?: unknown; group?: unknown }) => {
    const d = rangeDays(days)
    const now = Date.now()
    const pick = focus && (focus.who === 'chatgpt' || focus.who === 'claude') && typeof focus.group === 'string' ? { who: focus.who as PlanWho, group: focus.group } : undefined
    const p = projectDays(usageRecord.rollups(dayOf(rangeStart(d, now))), chatsOf(String(id)))
    return { ...summarize(p.days, d, now, pick), ...(p.countedFrom ? { countedFrom: p.countedFrom } : {}) }
  },
  'analysis:projectRun': (id: string, chatId: string): RunStory | null => {
    const c = projectChats(String(id)).get(String(chatId))
    if (!c) return null
    const story = c.removed ? removedStory(String(chatId)) : runStoryOf(String(chatId))
    return story && { ...story, ...(c.removed ? { removed: true, title: c.title } : {}) }
  },
  'analysis:projectRunWords': async (id: string, chatId: string, make?: boolean): Promise<RunWords | null> => {
    const c = projectChats(String(id)).get(String(chatId))
    const story = c && (c.removed ? removedStory(String(chatId)) : runStoryOf(String(chatId)))
    if (!story?.turns.length) return null
    return keptWords(String(chatId), story.turns.at(-1)!.at) ?? (make ? makeWords(String(chatId), story) : null)
  },
  'analysis:projectRuns': (id: string, days: number) => runsOf(usageRecord.rollups(dayOf(rangeStart(rangeDays(days), Date.now()))), projectChats(String(id))),
  'analysis:projectFeatures': (id: string, days: number) => appFeaturesOf(appDays(String(id), rangeDays(days)).days),
  'analysis:projectCosts': async (id: string, days: number) => {
    const a = appDays(String(id), rangeDays(days))
    const claude = projectPlans(String(id), rangeDays(days)).find((p) => p.who === 'claude')
    const s = costsOf(a.days, a.range, paidService, { usd: claude?.costUsd ?? 0, tokens: claude?.tokens ?? 0 })
    const folder = projectFolder(String(id))
    return folder ? withFound(s, await paidFound(folder)) : s
  },
  'analysis:projectSpeed': (id: string, days: number) => {
    const a = appDays(String(id), rangeDays(days))
    return speedOf(a.days, a.range, projectPlans(String(id), rangeDays(days)))
  },
  'analysis:projectDisk': async (id: string, days: number): Promise<AppDisk> => {
    const folder = projectFolder(String(id))
    const a = appDays(String(id), rangeDays(days))
    return { parts: folder ? await folderParts(folder) : [], perDay: dataPerDay(a.days, a.range) }
  },
  'analysis:projectBudget': (id: string): Promise<BudgetCheck> | BudgetCheck => {
    const folder = projectFolder(String(id))
    return folder ? checkBudget(folder) : { error: 'No folder yet' }
  },
  'analysis:projectWarnings': (id: string): AnalysisWarning[] => {
    const folder = projectFolder(String(id))
    if (!folder) return []
    const now = Date.now()
    const week = appDays(String(id), 7)
    const opens = getPerfKit().budgets.find((b) => b.name === 'Opens')
    const last = budgetState(folder, appDays(String(id), 28).days)?.last
    return warningsOf({
      scope: `project:${id}`,
      forecast: [],
      features: [],
      startMs: measureOver({ kind: 'start' }, rangeDaysOf(7, now), [], week.days),
      ...(opens ? { budget: budgetMs(opens.limit) } : {}),
      ...(last ? { startCode: { kb: last.kb, budget: last.budget } } : {}),
      slow: speedOf(week.days, week.range, []).slow,
      dismissed: readSettings().analysisDismissed ?? {}
    })
  },
  'analysis:projectFixes': (id: string): Promise<ProjectFix[]> => listFixes(String(id), projectFolder(String(id))),
  'analysis:projectFixCost': () => ({ usd: fixTryUsd(), tries: FIX_TRIES }),
  'analysis:projectFix': (id: string, finding: Finding): Promise<ProjectFix> => {
    const folder = projectFolder(String(id))
    if (!folder) throw new Error('This project has no folder yet.')
    const p = finding?.predicted
    if (!p || !Number.isFinite(p.from) || !Number.isFinite(p.to)) throw new Error('The finding has no figure to judge it by.')
    const title = String(finding.title ?? '').trim().slice(0, 120)
    const how = typeof finding.how === 'string' ? { how: finding.how.slice(0, 800) } : {}
    return startFix(String(id), folder, { title, claim: String(finding.claim ?? '').slice(0, 600), predicted: { ...p, days: rangeDays(p.days) }, ...how }, (u) => emit('claudeCode:update', u))
  },
  'analysis:warnings': (): AnalysisWarning[] => {
    const now = Date.now()
    const week = eventRecord.rollups(dayOf(rangeStart(7, now)))
    const snap = [...week].reverse().find((d) => Object.keys(d.r).some((k) => k.startsWith('disk|')))
    const opens = getPerfKit().budgets.find((b) => b.name === 'Opens')
    return warningsOf({
      forecast: planForecast(),
      ...(snap ? { disk: Object.fromEntries(Object.entries(snap.r).flatMap(([k, r]) => (k.startsWith('disk|') ? [[k.slice(5), r.last]] : []))) } : {}),
      features: featuresOver(28).features,
      startMs: measureOver({ kind: 'start' }, rangeDaysOf(7, now), [], week),
      ...(opens ? { budget: budgetMs(opens.limit) } : {}),
      dismissed: readSettings().analysisDismissed ?? {}
    })
  },
  'analysis:dismiss': (id: string, mark: string) => {
    updateSettings({ analysisDismissed: { ...readSettings().analysisDismissed, [String(id)]: String(mark) } })
  },
  'analysis:measured': (p: LabPrediction, since: number): LabMeasured | null => {
    const days = wholeDaysSince(Number(since), Date.now(), rangeDays(p.days))
    const value = measureNow(p.metric, days, p.projectId)
    return value === null ? null : { value, days: days.length }
  },
  'plan:open': (who: PlanWho) => shell.openExternal(who === 'claude' ? CLAUDE_USAGE_URL : USAGE_URL),
  // PDF export (private: see @private/main/pdf)
  ...pdfHandlers(() => win, BROWSER_ONLY)
}

// the chat beside a page may do on it what the user can (pageChat.ts keeps the list of what, per page)
registerPageActions(handlers)

function registerIpc(): void {
  for (const [channel, fn] of Object.entries(handlers)) {
    ipcMain.handle(channel, (_e, ...args: unknown[]) => (fn as (...a: unknown[]) => unknown)(...args))
  }
  emitters.add((channel, payload) => win?.webContents.send(channel, payload))
  onSpeechStatus((s) => emit('speech:status', s))
  onPythonStatus((s) => emit('python:status', s))
  onAuthChange(() => emit('auth:changed', authState()))
}

/**
 * The browser dev mode's own profile keeps its own Local State, where Chromium keeps the key that safeStorage
 * encrypts with: given a key of its own, it could not read the sign-in the desktop app saved (and signing in there
 * would save one the desktop could not read). So it takes the desktop's key, leaving the rest of its Local State.
 */
function shareSecretKey(from: string, to: string): void {
  try {
    const desk = JSON.parse(readFileSync(from, 'utf8')) as { os_crypt?: unknown }
    if (!desk.os_crypt) return
    let mine: Record<string, unknown> = {}
    try {
      mine = JSON.parse(readFileSync(to, 'utf8')) as Record<string, unknown>
    } catch {
      // none yet: the profile starts with the desktop's key
    }
    if (JSON.stringify(mine['os_crypt']) === JSON.stringify(desk.os_crypt)) return
    mkdirSync(join(to, '..'), { recursive: true })
    writeFileSync(to, JSON.stringify({ ...mine, os_crypt: desk.os_crypt }))
  } catch {
    // no desktop key yet (never signed in): nothing to share
  }
}
// The browser dev mode runs beside the desktop app (started by the shortcut as a built app): the same Plotter
// data, but a browser profile of its own (two processes cannot share one; the pane's sign-ins stay the desktop's).
if (BROWSER_ONLY) {
  const own = join(app.getPath('userData'), DEV_PROFILE)
  app.setPath('sessionData', own)
  shareSecretKey(join(app.getPath('userData'), 'Local State'), join(own, 'Local State'))
}
const single = BROWSER_ONLY || app.requestSingleInstanceLock()
if (!single) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore()
      win.focus()
    }
  })
  void app.whenReady().then(() => {
    loadSession()
    allowMicrophone()
    identifyEmbeds()
    protocol.handle('plotter-ui', (req) => {
      const id = new URL(req.url).pathname.replace(/^\//, '')
      const html = getUiFrame(id)
      if (!html) return new Response('Not found', { status: 404 })
      return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': UI_FRAME_CSP } })
    })
    protocol.handle('plotter-plugin', (req) => {
      const u = new URL(req.url)
      const file = pluginFile(u.hostname, u.pathname)
      if (!file) return new Response('Not found', { status: 404 })
      return new Response(new Uint8Array(file.body), { headers: { 'Content-Type': file.type, 'Content-Security-Policy': pluginScreenCsp(`plotter-plugin://${u.hostname}/`) } })
    })
    registerIpc()
    if (process.env['ELECTRON_RENDERER_URL']) startDevBridge(handlers, (e) => emitters.add(e), (n) => {
      if (!n) void mirrorInput({ kind: 'watch', id: '', on: false })
    })
    // run from this folder (built or dev), its .claude/rules get the kits’ rules too (for the Claude Code that builds
    // Plotter): after the window has shown and settled, since reading the kits and the repo takes 0.5–0.8 s
    if (!app.isPackaged) setTimeout(() => keepRepoRules(app.getAppPath()), BROWSER_ONLY ? 0 : REPO_RULES_AFTER_MS)
    // the pane's downloads (also the dev view's page, which has no window)
    if (BROWSER) setupDownloads((list) => emit('browser:downloads', list))
    if (!BROWSER_ONLY) createWindow()
  })
  app.on('before-quit', () => {
    usageRecord.flush()
    eventRecord.flush()
    stopAllClaude()
    closeAllTerminals()
    endAllPlays()
    void closeAllMarket()
  })
  // Plotter quits when its own window closes (above), never because hidden pages closed (the browser-only mode has
  // only those): without a handler Electron would quit then
  app.on('window-all-closed', () => undefined)
}
