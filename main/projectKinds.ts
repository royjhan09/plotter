import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isProjectKind, withParentKinds, type ProjectKind } from '../shared/api'
import { getProject } from './projects'
import { getChat, listChats } from './store'

/**
 * What a project is, so the rules it builds with fit it (a game gets no chat-list rules): the user's choice, or a guess
 * from what is in its folders (the libraries it uses, a game engine's project file) and its name and decisions. No model
 * call: a few file reads. Nothing to go on: no kinds, and the project gets every rule.
 */

/** Libraries that say what an app is. */
const LIBS: [ProjectKind, RegExp][] = [
  ['game', /^(phaser|pixi\.js|@pixi\/.*|three|kaboom|kaplay|excalibur|@babylonjs\/.*|babylonjs|playcanvas|melonjs|matter-js|planck|@react-three\/.*|littlejsengine)$/],
  ['mobile', /^(react-native|expo|@capacitor\/.*|@ionic\/.*|nativescript.*)$/],
  ['desktop', /^(electron|electron-vite|electron-builder|@tauri-apps\/api|@tauri-apps\/cli)$/],
  ['ai', /^(openai|@anthropic-ai\/.*|ai|@ai-sdk\/.*|langchain|@langchain\/.*|@google\/generative-ai|@google\/genai|ollama|@modelcontextprotocol\/sdk)$/],
  ['canvas', /^(reactflow|@xyflow\/.*|d3|konva|react-konva|fabric|@excalidraw\/.*|tldraw|@tldraw\/.*|cytoscape|dagre|@dagrejs\/.*|jointjs|@antv\/.*)$/],
  ['site', /^(astro|gatsby|@11ty\/eleventy|hexo|vitepress|vuepress|@docusaurus\/.*|nextra)$/],
  ['app', /^(react|react-dom|vue|svelte|@sveltejs\/kit|solid-js|preact|@angular\/core|electron|@tauri-apps\/api|next|nuxt)$/]
]
/** Files that say what a project is, by themselves. */
const MARKERS: [ProjectKind, (names: string[]) => boolean][] = [
  ['game', (n) => n.includes('project.godot') || (n.includes('Assets') && n.includes('ProjectSettings')) || n.some((x) => x.endsWith('.uproject'))],
  ['mobile', (n) => n.includes('pubspec.yaml') || n.some((x) => x.endsWith('.xcodeproj')) || n.includes('AndroidManifest.xml')],
  ['site', (n) => n.includes('hugo.toml') || n.includes('_config.yml') || n.includes('mkdocs.yml')]
]
/** What makes a game 2D or 3D: its files, its libraries and its words. */
const DIMS: { kind: ProjectKind; files: RegExp; libs: RegExp; words: RegExp }[] = [
  { kind: 'game3d', files: /\.(blend|fbx|glb|gltf|obj|uproject)$/i, libs: /^(three|@react-three\/.*|babylonjs|@babylonjs\/.*|playcanvas)$/, words: /\b(3d|low[- ]?poly|first[- ]person|third[- ]person|fps|voxel)\b/i },
  { kind: 'game2d', files: /\.(aseprite|ase|tmx|ldtk)$/i, libs: /^(phaser|pixi\.js|@pixi\/.*|kaboom|kaplay|excalibur|melonjs|littlejsengine)$/, words: /\b(2d|pixel art|pixel|platformer|sprite|top[- ]down|side[- ]scroller|roguelike|metroidvania)\b/i }
]

/** Words in its name and decisions. */
const WORDS: [ProjectKind, RegExp][] = [
  ['game', /\b(game|games|gaming|rpg|platformer|roguelike|puzzle|arcade|level design|sprite|pixel art)\b/i],
  ['mobile', /\b(mobile (app|game)s?|(smart)?phone (app|game)s?|for (the )?(phone|mobile)s?|ios|ipad|iphone|android|app store|play store)\b/i],
  ['desktop', /\b(desktop app|electron app|windows app|mac app)\b/i],
  ['site', /\b(website|landing page|blog|portfolio site|docs site)\b/i],
  ['ai', /\b(chatbot|chat app|assistant|ai agent|llm|gpt|claude)\b/i],
  ['canvas', /\b(diagram|whiteboard|flowchart|canvas|mind ?map)\b/i]
]

export function guessKinds(folders: string[], text: string): ProjectKind[] {
  const out = new Set<ProjectKind>()
  const files: string[] = []
  const libs: string[] = []
  for (const f of folders) {
    let names: string[] = []
    try {
      names = readdirSync(f)
    } catch {
      continue
    }
    files.push(...names)
    // a game's art usually sits a folder down (art/, assets/, sprites/, models/)
    for (const sub of ['art', 'assets', 'sprites', 'models', 'Assets']) {
      try {
        files.push(...readdirSync(join(f, sub)))
      } catch {
        // no such folder
      }
    }
    for (const [k, test] of MARKERS) if (test(names)) out.add(k)
    const pkg = join(f, 'package.json')
    if (existsSync(pkg)) {
      try {
        const j = JSON.parse(readFileSync(pkg, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
        const deps = Object.keys({ ...j.dependencies, ...j.devDependencies })
        libs.push(...deps)
        for (const [k, re] of LIBS) if (deps.some((d) => re.test(d))) out.add(k)
      } catch {
        // not readable: the rest still counts
      }
    }
  }
  for (const [k, re] of WORDS) if (re.test(text)) out.add(k)
  // a game says whether it is 2D or 3D by its files, libraries or words (3D first: a 3D game may have sprites too)
  if (out.has('game') || DIMS.some((d) => files.some((x) => d.files.test(x)))) {
    // by words alone, what it was first said to be (a later aside, "3D models later", does not turn a 2D game 3D)
    const firstSaid = DIMS.map((d) => ({ d, at: text.search(d.words) }))
      .filter((x) => x.at >= 0)
      .sort((a, b) => a.at - b.at)[0]?.d
    const dim = DIMS.find((d) => files.some((x) => d.files.test(x)) || libs.some((x) => d.libs.test(x))) ?? firstSaid
    if (dim) out.add(dim.kind)
  }
  // a game or a website made with a web framework is a game or a website, not an app of pages and settings
  if (out.has('game') || out.has('site')) out.delete('app')
  // a game's canvas is where it draws, not a diagram: only a diagram library says it is one too
  if (out.has('game') && !libs.some((d) => LIBS.find(([k]) => k === 'canvas')![1].test(d))) out.delete('canvas')
  return [...out]
}

/** What a project says about itself: its name, its decisions and how each of its chats began (what the user first asked for, which decisions may leave out). */
export function projectText(projectId?: string): string {
  const p = getProject(projectId)
  if (!p) return ''
  const firsts = listChats().filter((c) => c.projectId === p.id).map((c) => getChat(c.id)?.messages.find((m) => m.role === 'user')?.text.slice(0, 600) ?? '')
  return [p.name, ...(p.decisions ?? []).map((d) => d.text), ...firsts].join('\n')
}

/** The project's folder: its Claude Code chats' (the most recent first), if it is still there; a track's worktree never counts. */
export function projectFolder(projectId: string): string | null {
  const chats = listChats()
    .filter((c) => c.projectId === projectId && c.kind === 'claude')
    .sort((a, b) => b.updatedAt - a.updatedAt)
  for (const c of chats) {
    const cc = getChat(c.id)?.cc
    if (cc?.folder && !cc.track && existsSync(cc.folder)) return cc.folder
  }
  return null
}

/** What a project (or a lone Claude Code folder) is: the user's choice, else the guess. */
export function kindsOf(projectId?: string, folder?: string): { kinds: ProjectKind[]; guessed: boolean } {
  const p = getProject(projectId)
  if (p?.kinds?.length) return { kinds: withParentKinds(p.kinds.filter(isProjectKind)), guessed: false }
  const folders = new Set<string>(folder ? [folder] : [])
  if (p)
    for (const c of listChats())
      if (c.projectId === p.id && c.kind === 'claude') {
        const cc = getChat(c.id)?.cc
        if (cc?.folder && !cc.track) folders.add(cc.folder)
      }
  const text = projectText(projectId)
  return { kinds: withParentKinds(guessKinds([...folders], text)), guessed: true }
}
