import type { BrowserWindow, Rectangle } from 'electron'

/**
 * A window opens as it was left: its size, its place and whether it was maximized (or full screen), kept when it
 * closes. A part of the parts library as it is: give it where to save, and it needs nothing but Electron.
 */
export interface WindowState {
  x: number
  y: number
  width: number
  height: number
  maximized?: boolean
  fullScreen?: boolean
}

/** Where a window opens: its saved place while enough of it still lands on a screen (a screen unplugged since, or a
 *  smaller one, leaves it off), else the default size at the system's place; never smaller than its minimum. */
export function openingBounds(
  saved: Partial<WindowState> | undefined,
  workAreas: Rectangle[],
  fallback: { width: number; height: number },
  min: { width: number; height: number } = { width: 0, height: 0 }
): Partial<Rectangle> & { width: number; height: number } {
  const ok = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n)
  if (!saved || !ok(saved.x) || !ok(saved.y) || !ok(saved.width) || !ok(saved.height)) return fallback
  const width = Math.max(min.width, Math.round(saved.width))
  const height = Math.max(min.height, Math.round(saved.height))
  const box = { x: Math.round(saved.x), y: Math.round(saved.y), width, height }
  // its title bar must be reachable: at least 120 by 40 px of its top on one screen
  const seen = workAreas.some((a) => {
    const w = Math.min(box.x + box.width, a.x + a.width) - Math.max(box.x, a.x)
    const h = Math.min(box.y + 40, a.y + a.height) - Math.max(box.y, a.y)
    return w >= 120 && h >= 40
  })
  if (!seen) return { width, height }
  return box
}

/** Saves the window's state when it closes: its size and place as they are when not maximized (so un-maximizing
 *  later goes back there), and whether it was maximized or full screen. */
export function keepWindowState(win: BrowserWindow, save: (state: WindowState) => void): void {
  win.on('close', () => {
    const b = win.getNormalBounds()
    save({ x: b.x, y: b.y, width: b.width, height: b.height, ...(win.isMaximized() ? { maximized: true } : {}), ...(win.isFullScreen() ? { fullScreen: true } : {}) })
  })
}

/** Shows the window as it was left, once it has drawn (call it from ready-to-show instead of show(): maximizing a
 *  window that is not shown yet would show it before it has drawn). */
export function showAsLeft(win: BrowserWindow, saved: Partial<WindowState> | undefined): void {
  if (saved?.fullScreen) win.setFullScreen(true)
  if (saved?.maximized && !saved.fullScreen) win.maximize()
  else win.show()
}
