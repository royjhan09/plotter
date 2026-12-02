import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { isProjectKind, type ProjectKind } from '../shared/api'
import { getProject } from './projects'
import { getChat, listChats } from './store'

/**
 * What a project is, so the rules it builds with fit it (a game gets no chat-list rules): the user's choice, or a guess
 * from what is in its folders (the libraries it uses, a game engine's project file) and its name and notes. No model
 * call: a few file reads. Nothing to go on: no kinds, and the project gets every rule.
 */

/** Libraries that say what an app is. */
const LIBS: [ProjectKind, RegExp][] = [
  ['game', /^(phaser|pixi\.js|@pixi\/.*|three|kaboom|kaplay|excalibur|@babylonjs\/.*|babylonjs|playcanvas|melonjs|matter-js|planck|@react-three\/.*|littlejsengine)$/],
  ['mobile', /^(react-native|expo|@capacitor\/.*|@ionic\/.*|nativescript.*)$/],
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
/** Words in its name and notes. */
const WORDS: [ProjectKind, RegExp][] = [
  ['game', /\b(game|games|gaming|rpg|platformer|roguelike|puzzle|arcade|level design|sprite|pixel art)\b/i],
  ['mobile', /\b(mobile app|ios|android|iphone|phone app)\b/i],
  ['site', /\b(website|landing page|blog|portfolio site|docs site)\b/i],
  ['ai', /\b(chatbot|chat app|assistant|ai agent|llm|gpt|claude)\b/i],
  ['canvas', /\b(diagram|whiteboard|flowchart|canvas|mind ?map)\b/i]
]

export function guessKinds(folders: string[], text: string): ProjectKind[] {
  const out = new Set<ProjectKind>()
  for (const f of folders) {
    let names: string[] = []
    try {
      names = readdirSync(f)
    } catch {
      continue
    }
    for (const [k, test] of MARKERS) if (test(names)) out.add(k)
    const pkg = join(f, 'package.json')
    if (existsSync(pkg)) {
      try {
        const j = JSON.parse(readFileSync(pkg, 'utf8')) as { dependencies?: Record<string, string>; devDependencies?: Record<string, string> }
        const deps = Object.keys({ ...j.dependencies, ...j.devDependencies })
        for (const [k, re] of LIBS) if (deps.some((d) => re.test(d))) out.add(k)
      } catch {
        // not readable: the rest still counts
      }
    }
  }
  for (const [k, re] of WORDS) if (re.test(text)) out.add(k)
  // a game or a website made with a web framework is a game or a website, not an app of pages and settings
  if (out.has('game') || out.has('site')) out.delete('app')
  return [...out]
}

/** What a project (or a lone Claude Code folder) is: the user's choice, else the guess. */
export function kindsOf(projectId?: string, folder?: string): { kinds: ProjectKind[]; guessed: boolean } {
  const p = getProject(projectId)
  if (p?.kinds?.length) return { kinds: p.kinds.filter(isProjectKind), guessed: false }
  const folders = new Set<string>(folder ? [folder] : [])
  if (p)
    for (const c of listChats())
      if (c.projectId === p.id && c.kind === 'claude') {
        const f = getChat(c.id)?.cc?.folder
        if (f) folders.add(f)
      }
  const text = p ? [p.name, ...p.notes.map((n) => n.text)].join('\n') : ''
  return { kinds: guessKinds([...folders], text), guessed: true }
}
