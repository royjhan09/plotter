/**
 * The line between the chat and a panel beside it: drag it to share the screen differently, double-click it to go
 * back to the usual split. What is kept is the panel's SHARE of the room (not its width in pixels), for each kind of
 * panel, so the split holds when the window is made bigger or smaller.
 *
 * Two places a panel can be: beside the chat across the window (the document canvas: a grid column of the shell,
 * --side-frac), or inside the chat's own area under its top bar (the workflow diagram's slot, --slot-frac; the
 * brainstorm board, the Build panel (flow, prototype) and Decided, each its own width).
 */

export type SideKind = 'workflow' | 'canvas' | 'browser' | 'terminal'
export type PanelKind = 'board' | 'build' | 'decided'

/** The narrowest the chat may get beside a panel, and the narrowest a panel may get. */
const MIN_CHAT = 360
const MIN_SIDE = 320
const PANEL_MIN: Record<PanelKind, number> = { board: 280, build: 420, decided: 220 }

const sideKey = (kind: SideKind): string => `plotter.sideShare.${kind}`
const panelKey = (kind: PanelKind): string => `plotter.panelShare.${kind}`
/** Each kind's share variable on the shell: the canvas is a grid column, the diagram sits in the chat's slot. */
const sideVar = (kind: SideKind): string => (kind === 'workflow' ? '--slot-frac' : kind === 'browser' ? '--browser-frac' : kind === 'terminal' ? '--terminal-frac' : '--side-frac')
/** The browser and the terminal sit in one column under the chat's top bar (App's side-stack), which keeps their share. */
const inStack = (kind: SideKind): boolean => kind === 'browser' || kind === 'terminal'

/** Widths kept in pixels before shares are dropped (they cannot be turned into a share without the window they were set in), and the prototype's share, which now sits in the Build panel. */
for (const old of ['plotter.sideWidth', 'plotter.sideWidth.workflow2', 'plotter.panelWidth.prototype', 'plotter.panelWidth.board', 'plotter.panelWidth.decided', 'plotter.panelShare.prototype', 'plotter-browser-width']) localStorage.removeItem(old)

const share = (key: string): number | null => {
  const f = Number(localStorage.getItem(key))
  return f > 0 && f < 1 ? f : null
}

/** The kept share of a panel beside the chat, as the shell's style (none: the usual split). */
export function keptSideWidth(kind: SideKind): React.CSSProperties {
  const f = share(sideKey(kind))
  return f ? ({ [sideVar(kind)]: f.toFixed(4) } as React.CSSProperties) : {}
}

/** The kept share of a panel in the chat's area, as its style (none: its usual width). */
export function keptPanelWidth(kind: PanelKind): React.CSSProperties {
  const f = share(panelKey(kind))
  return f ? { width: `${(f * 100).toFixed(2)}%` } : {}
}

/**
 * Drags an edge: the panel follows the pointer directly (no re-render while dragging) and the share is kept when let
 * go. room: the width the share is of; apply: sets the share while dragging; key: where it is kept.
 */
function dragEdge(e: React.PointerEvent<HTMLDivElement>, panel: HTMLElement, room: { left: number; width: number }, min: number, apply: (f: number) => void, key: string): void {
  const handle = e.currentTarget
  e.preventDefault()
  const right = panel.getBoundingClientRect().right
  const max = Math.max(min, right - room.left - MIN_CHAT)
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

/** The edge of a panel beside the chat (the canvas, the workflow diagram, the browser, the terminal). */
export function SplitHandle({ kind }: { kind: SideKind }): React.JSX.Element {
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    const shell = e.currentTarget.closest<HTMLElement>('.shell')
    const panel = e.currentTarget.parentElement
    if (!shell || !panel) return
    // the browser and terminal column keeps its share on itself, of the chat's body it sits in
    const stack = inStack(kind) ? panel.closest<HTMLElement>('.side-stack') : null
    const holder = stack ?? shell
    // the room the share is of: the chat's area for the diagram (it sits in the chat's slot), the chat's body for the
    // browser and terminal; for the canvas, the chat and the canvas together (the grid's room beside the rail and a
    // docked list)
    const row = (kind === 'workflow' ? panel.closest('.pane-row') : stack ? stack.closest('.pane-body') : null)?.getBoundingClientRect() ?? null
    const chat = shell.querySelector('.panes')?.getBoundingClientRect()
    const right = panel.getBoundingClientRect().right
    const room = row ? { left: row.left, width: row.width } : chat ? { left: chat.left, width: right - chat.left } : null
    if (!room) return
    dragEdge(e, stack ?? panel, room, MIN_SIDE, (f) => holder.style.setProperty(sideVar(kind), f.toFixed(4)), sideKey(kind))
  }
  const reset = (e: React.MouseEvent<HTMLDivElement>): void => {
    ;(inStack(kind) ? e.currentTarget.closest<HTMLElement>('.side-stack') : e.currentTarget.closest<HTMLElement>('.shell'))?.style.removeProperty(sideVar(kind))
    localStorage.removeItem(sideKey(kind))
  }
  return <div className="split-handle" role="separator" aria-orientation="vertical" title="Drag to resize · double-click for the usual size" onPointerDown={down} onDoubleClick={reset} />
}

/** The left edge of a panel in a chat's area (the brainstorm board, the Build panel, Decided). */
export function PanelEdge({ kind }: { kind: PanelKind }): React.JSX.Element {
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    const panel = e.currentTarget.parentElement
    const row = panel?.parentElement?.getBoundingClientRect()
    if (!panel || !row) return
    dragEdge(e, panel, { left: row.left, width: row.width }, PANEL_MIN[kind], (f) => void (panel.style.width = `${(f * 100).toFixed(2)}%`), panelKey(kind))
  }
  const reset = (e: React.MouseEvent<HTMLDivElement>): void => {
    e.currentTarget.parentElement?.style.removeProperty('width')
    localStorage.removeItem(panelKey(kind))
  }
  return <div className="split-handle" role="separator" aria-orientation="vertical" title="Drag to resize · double-click for the usual size" onPointerDown={down} onDoubleClick={reset} />
}
