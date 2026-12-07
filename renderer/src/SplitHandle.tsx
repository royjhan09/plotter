/**
 * The line between the chat and what is beside it: drag it to share the screen differently, double-click it to go
 * back to the usual split. What is kept is a SHARE of the room (not a width in pixels), so the split holds when the
 * window is made bigger or smaller.
 *
 * Two places something can be beside the chats: the document canvas, a grid column of the shell beside them
 * (--side-frac); and the features column, under the app's top bar on the right of one chat or two (App's .pane-side),
 * which holds the open workflow, brainstorm board or Build and the browser and terminal, one above the other. The
 * column takes the share of the widest kind open in it, each kind keeping its own share.
 */

/** What can sit in the features column, widest first: the first one open decides the column's width. */
const FEATURES = ['build', 'workflow', 'board', 'browser', 'terminal'] as const
type FeatureKind = (typeof FEATURES)[number]

/** The narrowest a chat may get beside the features column, and the narrowest the canvas may get. */
const MIN_CHAT = 360
const MIN_SIDE = 320

const canvasKey = 'plotter.sideShare.canvas'
const featureKey = (kind: FeatureKind): string => `plotter.featureShare.${kind}`

/** Shares kept per panel before the features column (each of its own room), and widths kept in pixels before that. */
for (const old of [
  'plotter.sideWidth',
  'plotter.sideWidth.workflow2',
  'plotter.panelWidth.prototype',
  'plotter.panelWidth.board',
  'plotter.panelWidth.decided',
  'plotter.panelShare.prototype',
  'plotter.panelShare.board',
  'plotter.panelShare.build',
  'plotter.panelShare.decided',
  'plotter.featureShare.decided',
  'plotter.decided',
  'plotter.sideShare.workflow',
  'plotter.sideShare.browser',
  'plotter.sideShare.terminal',
  'plotter-browser-width'
])
  localStorage.removeItem(old)

const share = (key: string): number | null => {
  const f = Number(localStorage.getItem(key))
  return f > 0 && f < 1 ? f : null
}

/** The canvas's kept share, as the shell's style (none: the usual split). */
export function keptCanvasWidth(): React.CSSProperties {
  const f = share(canvasKey)
  return f ? ({ '--side-frac': f.toFixed(4) } as React.CSSProperties) : {}
}

/** Every kind's kept share in the features column, as the column's style (a kind with none takes its usual share). */
export function keptFeatureShares(): React.CSSProperties {
  const style: Record<string, string> = {}
  for (const kind of FEATURES) {
    const f = share(featureKey(kind))
    if (f) style[`--share-${kind}`] = f.toFixed(4)
  }
  return style as React.CSSProperties
}

/** The kind that decides the column's width now: the widest kind open in it (as the styles pick it). */
function decidingKind(side: HTMLElement): FeatureKind | null {
  const open: Record<FeatureKind, boolean> = {
    build: !!side.querySelector(':scope > .feature-slot > .build'),
    workflow: !!side.querySelector(':scope > .pane-slot'),
    board: !!side.querySelector(':scope > .feature-slot > .board'),
    browser: !!side.querySelector(':scope > .side-stack:not(.terminal-only)'),
    terminal: !!side.querySelector(':scope > .side-stack.terminal-only')
  }
  return FEATURES.find((k) => open[k]) ?? null
}

/**
 * Drags an edge: what is beside the chat follows the pointer directly (no re-render while dragging) and the share is
 * kept when let go. room: the width the share is of; apply: sets the share while dragging; key: where it is kept.
 */
function dragEdge(e: React.PointerEvent<HTMLDivElement>, panel: HTMLElement, room: { left: number; width: number }, min: number, apply: (f: number) => void, key: string): void {
  const handle = e.currentTarget
  e.preventDefault()
  const right = panel.getBoundingClientRect().right
  // two chats beside the features column each keep the room of one
  const chats = panel.closest('.panes.split') ? MIN_CHAT * 2 : MIN_CHAT
  const max = Math.max(min, right - room.left - chats)
  handle.setPointerCapture(e.pointerId)
  document.body.classList.add('resizing-side')
  let f = panel.getBoundingClientRect().width / room.width
  const move = (ev: PointerEvent): void => {
    f = Math.max(min, Math.min(max, right - ev.clientX)) / room.width
    apply(f)
  }
  const up = (): void => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    handle.removeEventListener('pointercancel', up)
    document.body.classList.remove('resizing-side')
    localStorage.setItem(key, f.toFixed(4))
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
  handle.addEventListener('pointercancel', up)
}

const handleProps = { className: 'split-handle', role: 'separator', 'aria-orientation': 'vertical', title: 'Drag to resize · double-click for the usual size' } as const

/** The edge of the document canvas beside the chats. */
export function CanvasEdge(): React.JSX.Element {
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    const shell = e.currentTarget.closest<HTMLElement>('.shell')
    const panel = e.currentTarget.parentElement
    const chats = shell?.querySelector('.panes')?.getBoundingClientRect()
    if (!shell || !panel || !chats) return
    // the room the share is of: the chats and the canvas together (the grid's room beside the rail and a docked list)
    const room = { left: chats.left, width: panel.getBoundingClientRect().right - chats.left }
    dragEdge(e, panel, room, MIN_SIDE, (f) => shell.style.setProperty('--side-frac', f.toFixed(4)), canvasKey)
  }
  const reset = (e: React.MouseEvent<HTMLDivElement>): void => {
    e.currentTarget.closest<HTMLElement>('.shell')?.style.removeProperty('--side-frac')
    localStorage.removeItem(canvasKey)
  }
  return <div {...handleProps} onPointerDown={down} onDoubleClick={reset} />
}

/** The left edge of the features column: sets the share of the kind that decides its width. */
export function SideEdge(): React.JSX.Element {
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    const side = e.currentTarget.parentElement
    const body = side?.parentElement?.getBoundingClientRect()
    const kind = side && decidingKind(side)
    if (!side || !body || !kind) return
    const min = parseFloat(getComputedStyle(side).minWidth) || MIN_SIDE
    dragEdge(e, side, { left: body.left, width: body.width }, min, (f) => side.style.setProperty(`--share-${kind}`, f.toFixed(4)), featureKey(kind))
  }
  const reset = (e: React.MouseEvent<HTMLDivElement>): void => {
    const side = e.currentTarget.parentElement
    const kind = side && decidingKind(side)
    if (!side || !kind) return
    side.style.removeProperty(`--share-${kind}`)
    localStorage.removeItem(featureKey(kind))
  }
  return <div {...handleProps} onPointerDown={down} onDoubleClick={reset} />
}
