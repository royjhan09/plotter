import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AppRun } from '../shared/api'

/** What a project folder holds that says how it runs. */
export interface AppFiles {
  godot: boolean
  scripts: Record<string, string> | null
  modules: boolean
  page: string | null
}

/** The page a plain web app opens at: index.html at its top, or in its build folder. */
const PAGES = ['index.html', 'dist/index.html', 'build/index.html', 'public/index.html', 'web/index.html']

/**
 * How a built app is opened: a Godot project in Godot, an app with scripts by its dev or start script (typed into the
 * terminal, where the user sees it run; its packages installed first when they are not yet), a plain page in the
 * browser pane; anything else as its folder.
 */
export function howToRun(f: AppFiles): { how: 'godot' } | { how: 'terminal'; command: string } | { how: 'page'; file: string } | { how: 'folder' } {
  if (f.godot) return { how: 'godot' }
  const script = f.scripts?.['dev'] ? 'npm run dev' : f.scripts?.['start'] ? 'npm start' : null
  if (script) return { how: 'terminal', command: f.modules ? script : `npm install; ${script}` }
  if (f.page) return { how: 'page', file: f.page }
  return { how: 'folder' }
}

function filesOf(folder: string): AppFiles {
  let scripts: Record<string, string> | null = null
  try {
    const pkg = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
    scripts = pkg.scripts ?? {}
  } catch {
    // no package.json: not a node app
  }
  const page = PAGES.map((p) => join(folder, p)).find((p) => existsSync(p)) ?? null
  return { godot: existsSync(join(folder, 'project.godot')), scripts, modules: existsSync(join(folder, 'node_modules')), page }
}

/** Opens the app built in a folder (a Godot game starts here; the rest is done by the window: terminal, browser, folder). */
export async function runApp(folder: string, godotPath: () => Promise<string | null>): Promise<AppRun> {
  if (!existsSync(folder)) return { how: 'none', why: 'Its folder is not there any more.' }
  const plan = howToRun(filesOf(folder))
  if (plan.how !== 'godot') return plan
  const exe = await godotPath()
  if (!exe) return { how: 'none', why: 'Godot is not on this PC: set it up from the project’s tech stack.' }
  spawn(exe, ['--path', folder], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
  return { how: 'started', what: 'Godot' }
}
