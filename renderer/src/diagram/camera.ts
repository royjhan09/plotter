import { useEffect, useRef, useState } from 'react'

/**
 * The camera every diagram moves by: where the diagram's origin sits in its view, and its scale. It is kept in a ref
 * and drawn by the diagram (its styles written directly, or a re-render), never through state on every move.
 *
 * The kit's topic "Moving round the canvas" has two versions, picked with `wheel` and `axis`:
 * - a map that spreads both ways (a flow): the wheel zooms round the pointer, a drag of empty space pans any way;
 * - a tall diagram read top to bottom (a workflow): the wheel scrolls it, a drag moves it up and down only, and zoom is
 *   on its zoom bar (or a trackpad pinch, Ctrl+wheel).
 */
export interface Cam {
  x: number
  y: number
  k: number
}

export interface CameraOptions {
  /** what the plain wheel does: zoom round the pointer, or scroll up and down (a pinch always zooms) */
  wheel: 'zoom' | 'scroll'
  /** which ways a drag of the background (and edge scrolling) moves the view */
  axis: 'both' | 'y'
  /** what stays in the middle when the view is resized: across only (a map read from its top), or both ways */
  keepMiddle: 'x' | 'both'
  min: number
  max: number
  /** where the wheel belongs to what is under it (a floating card scrolls itself, the diagram does not move) */
  ownWheel: string
  /** keeps the view in bounds (a tall diagram scrolls only as far as it goes) */
  clamp?: (c: Cam) => Cam
  /** draws the camera after every change */
  draw: (c: Cam) => void
  /** the user moved the view themself (the wheel, a pan, the zoom control): e.g. stop following */
  onUser?: () => void
  /** the view was resized and the camera moved with it: anything aimed with the camera moves too */
  onShift?: (dx: number, dy: number) => void
}

export interface Camera {
  cam: { current: Cam }
  /** Puts the camera there (kept in bounds) and draws it. */
  set: (c: Cam) => void
  /** Zooms keeping one point of the view still. */
  zoomAt: (k: number, px: number, py: number) => void
  /** The zoom control: zooms round the middle of the view (the user's own move). */
  zoomMiddle: (k: number) => void
  /** A point on screen, in diagram units. */
  toMap: (cx: number, cy: number) => { x: number; y: number }
  /** A pan by dragging the background, from where the camera is now: call it with how far the pointer has moved. */
  panner: () => (dx: number, dy: number) => void
  /** Edge scrolling while something is dragged (see `follow`). */
  edge: EdgeScroll
}

export interface EdgeScroll {
  /**
   * During a drag: where the pointer is, and how to put what is dragged back under it as the view scrolls. Near (or
   * past) the view's edge the view scrolls that way, faster the nearer it is; the loop runs only while the pointer is
   * in that band, and sleeps otherwise.
   */
  follow: (x: number, y: number, onPan: () => void) => void
  /** The drag is over: the loop stops. */
  stop: () => void
}

/** how near the view's edge a drag starts the view scrolling that way, and how fast it scrolls at the edge or past it */
const EDGE = 56
const EDGE_SPEED = 18

/**
 * The camera of a diagram in `view`: the wheel (zoom or scroll), keeping the middle on resize, panning, zooming and
 * edge scrolling. `ready` re-attaches the wheel and resize watch when the view element comes and goes.
 */
export function useCamera(view: React.RefObject<HTMLElement | null>, options: CameraOptions, ready: unknown): Camera {
  const opts = useRef(options)
  opts.current = options
  const [api] = useState<Camera>(() => {
    const cam = { current: { x: 0, y: 0, k: 1 } as Cam }
    const fit = (c: Cam): Cam => (opts.current.clamp ? opts.current.clamp(c) : c)
    const set = (c: Cam): void => {
      cam.current = fit(c)
      opts.current.draw(cam.current)
    }
    const zoomAt = (k: number, px: number, py: number): void => {
      const c = cam.current
      const nk = Math.min(opts.current.max, Math.max(opts.current.min, k))
      set({
        k: nk,
        x: px - ((px - c.x) * nk) / c.k,
        y: py - ((py - c.y) * nk) / c.k
      })
    }
    const zoomMiddle = (k: number): void => {
      const v = view.current
      if (!v) return
      opts.current.onUser?.()
      zoomAt(k, v.clientWidth / 2, v.clientHeight / 2)
    }
    const toMap = (cx: number, cy: number): { x: number; y: number } => {
      const r = view.current?.getBoundingClientRect()
      const c = cam.current
      return r ? { x: (cx - r.left - c.x) / c.k, y: (cy - r.top - c.y) / c.k } : { x: 0, y: 0 }
    }
    const panner = (): ((dx: number, dy: number) => void) => {
      const c0 = { ...cam.current }
      let first = true
      return (dx, dy) => {
        if (first) opts.current.onUser?.()
        first = false
        set({
          ...c0,
          x: opts.current.axis === 'y' ? c0.x : c0.x + dx,
          y: c0.y + dy
        })
      }
    }
    const e = {
      raf: null as number | null,
      x: 0,
      y: 0,
      onPan: null as (() => void) | null
    }
    const tick = (): void => {
      e.raf = null
      const r = view.current?.getBoundingClientRect()
      if (!r || !e.onPan) return
      const speed = (inside: number): number => (inside >= EDGE ? 0 : EDGE_SPEED * Math.min(1, (EDGE - inside) / EDGE))
      const vx = opts.current.axis === 'y' ? 0 : speed(e.x - r.left) - speed(r.right - e.x)
      const vy = speed(e.y - r.top) - speed(r.bottom - e.y)
      if (!vx && !vy) return
      const c = cam.current
      set({ ...c, x: c.x + vx, y: c.y + vy })
      e.onPan()
      e.raf = requestAnimationFrame(tick)
    }
    const edge: EdgeScroll = {
      follow: (x, y, onPan) => {
        e.x = x
        e.y = y
        e.onPan = onPan
        if (e.raf === null) e.raf = requestAnimationFrame(tick)
      },
      stop: () => {
        if (e.raf !== null) cancelAnimationFrame(e.raf)
        e.raf = null
        e.onPan = null
      }
    }
    return { cam, set, zoomAt, zoomMiddle, toMap, panner, edge }
  })
  useEffect(() => api.edge.stop, [api])
  useEffect(() => {
    const el = view.current
    if (!el) return
    const wheel = (e: WheelEvent): void => {
      const o = opts.current
      if ((e.target as Element | null)?.closest(o.ownWheel)) return
      e.preventDefault()
      o.onUser?.()
      const c = api.cam.current
      if (o.wheel === 'zoom' || e.ctrlKey) {
        // zooms round the pointer (a trackpad pinch arrives as Ctrl + wheel)
        const r = el.getBoundingClientRect()
        return api.zoomAt(c.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
      }
      // scrolls up and down (lines or pages turned into pixels)
      const dy = e.deltaMode === 1 ? e.deltaY * 32 : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY
      api.set({ ...c, y: c.y - dy })
    }
    el.addEventListener('wheel', wheel, { passive: false })
    // the panel grows or shrinks (full screen, the split moved): what was in the middle stays in the middle
    let w0 = el.clientWidth
    let h0 = el.clientHeight
    const ro = new ResizeObserver(() => {
      const dx = (el.clientWidth - w0) / 2
      const dy = opts.current.keepMiddle === 'both' ? (el.clientHeight - h0) / 2 : 0
      w0 = el.clientWidth
      h0 = el.clientHeight
      if (!dx && !dy) return
      const c = api.cam.current
      api.cam.current = { ...c, x: c.x + dx, y: c.y + dy }
      opts.current.onShift?.(dx, dy)
      opts.current.draw(api.cam.current)
    })
    ro.observe(el)
    return () => {
      el.removeEventListener('wheel', wheel)
      ro.disconnect()
    }
  }, [ready, api])
  return api
}
