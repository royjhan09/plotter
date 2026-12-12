import type { AppRun } from '../../shared/api'
import { askTerminal } from '@private/renderer/terminalLink'

/** What the window does with an app's start: its command in the terminal, a page in the browser pane, its folder, or why not. */
export function showRun(r: AppRun, folder: string, toast: (message: string) => void): void {
  if (r.how === 'terminal') askTerminal({ folder, command: r.command })
  else if (r.how === 'page') void window.plotter.browser.show(`file:///${r.file.replace(/\\/g, '/')}`)
  else if (r.how === 'folder') void window.plotter.claudeCode.openFolder(folder)
  else if (r.how === 'running') toast(`${r.what} is already running`)
  else if (r.how === 'none') toast(r.why)
}
