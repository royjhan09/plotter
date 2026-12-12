import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

/** What a project folder holds that says how it runs. */
export interface AppFiles {
  godot: boolean
  /** package.json's main starts Electron (no script to run it) */
  electron: boolean
  scripts: Record<string, string> | null
  modules: boolean
  page: string | null
}

/** The page a plain web app opens at: index.html at its top, or in its build folder. */
const PAGES = ['index.html', 'dist/index.html', 'build/index.html', 'public/index.html', 'web/index.html']

/**
 * How a built app is opened: a Godot project in Godot, an app with scripts by its dev or start script (typed into the
 * terminal, where the user sees it run; its packages installed first when they are not yet), an Electron app with no
 * script by Electron, a plain page in the browser pane; anything else as its folder.
 */
export function howToRun(f: AppFiles): { how: 'godot' } | { how: 'electron' } | { how: 'terminal'; command: string } | { how: 'page'; file: string } | { how: 'folder' } {
  if (f.godot) return { how: 'godot' }
  const script = f.scripts?.['dev'] ? 'npm run dev' : f.scripts?.['start'] ? 'npm start' : null
  if (script) return { how: 'terminal', command: f.modules ? script : `npm install; ${script}` }
  if (f.electron) return { how: 'electron' }
  if (f.page) return { how: 'page', file: f.page }
  return { how: 'folder' }
}

/** Whether package.json's main file starts Electron: it depends on it, or its main file requires it. */
function startsElectron(folder: string, pkg: { main?: string; dependencies?: Record<string, string>; devDependencies?: Record<string, string> }): boolean {
  if (!pkg.main) return false
  if (pkg.dependencies?.['electron'] || pkg.devDependencies?.['electron']) return true
  try {
    return /require\(\s*['"]electron['"]\s*\)|from\s+['"]electron['"]/.test(readFileSync(join(folder, pkg.main), 'utf8').slice(0, 20000))
  } catch {
    return false
  }
}

export function filesOf(folder: string): AppFiles {
  let scripts: Record<string, string> | null = null
  let electron = false
  try {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, string>; main?: string }
    scripts = pkg.scripts ?? {}
    electron = startsElectron(folder, pkg)
  } catch {
    // no package.json: not a node app
  }
  const page = PAGES.map((p) => join(folder, p)).find((p) => existsSync(p)) ?? null
  return { godot: existsSync(join(folder, 'project.godot')), electron, scripts, modules: existsSync(join(folder, 'node_modules')), page }
}
