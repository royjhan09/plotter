/**
 * The line between the chat and a panel beside it (a canvas, a workflow): drag it to share the screen differently,
 * double-click it to go back to the usual split. The width is kept for next time, for each kind of panel (a diagram
 * and its chat half and half; a document beside the chat, a little under half).
 */

export type SideKind = 'workflow' | 'canvas'
/** Where a kind of panel's width is kept (the document panel keeps the older, shared key; the diagram's starts afresh
 *  from when it went back to half and half, so a width dragged before then does not hold it off). */
const keyOf = (kind: SideKind): string => (kind === 'workflow' ? 'plotter.sideWidth.workflow2' : 'plotter.sideWidth')
/** The narrowest the chat and the panel may get. */
const MIN_CHAT = 360
const MIN_SIDE = 320

const shellOf = (el: Element | null): HTMLElement | null => el?.closest<HTMLElement>('.shell') ?? null

function setWidth(shell: HTMLElement, px: number | null): void {
  if (px === null) shell.style.removeProperty('--side-w')
  else shell.style.setProperty('--side-w', `${Math.round(px)}px`)
}

/** The kept width, as the shell's style (read once; the handle changes it directly while dragging). */
export function keptSideWidth(kind: SideKind): React.CSSProperties {
  const px = Number(localStorage.getItem(keyOf(kind)))
  return px > 0 ? ({ ['--side-w' as string]: `${Math.round(px)}px` } as React.CSSProperties) : {}
}

export function SplitHandle({ kind }: { kind: SideKind }): React.JSX.Element {
  const down = (e: React.PointerEvent<HTMLDivElement>): void => {
    const handle = e.currentTarget
    const shell = shellOf(handle)
    const panel = handle.parentElement
    if (!shell || !panel) return
    e.preventDefault()
    const right = panel.getBoundingClientRect().right
    // the chat keeps at least MIN_CHAT beside the rail (and the chat list, when it is docked)
    const chat = shell.querySelector('.panes')?.getBoundingClientRect()
    const max = chat ? right - chat.left - MIN_CHAT : right - MIN_CHAT
    handle.setPointerCapture(e.pointerId)
    document.body.classList.add('resizing-side')
    let px = right - e.clientX
    const move = (ev: PointerEvent): void => {
      px = Math.max(MIN_SIDE, Math.min(max, right - ev.clientX))
      setWidth(shell, px)
    }
    const up = (): void => {
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', up)
      handle.removeEventListener('pointercancel', up)
      document.body.classList.remove('resizing-side')
      localStorage.setItem(keyOf(kind), String(Math.round(px)))
    }
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', up)
    handle.addEventListener('pointercancel', up)
  }
  const reset = (e: React.MouseEvent<HTMLDivElement>): void => {
    const shell = shellOf(e.currentTarget)
    if (shell) setWidth(shell, null)
    localStorage.removeItem(keyOf(kind))
  }
  return <div className="split-handle" role="separator" aria-orientation="vertical" title="Drag to resize · double-click for the usual size" onPointerDown={down} onDoubleClick={reset} />
}
