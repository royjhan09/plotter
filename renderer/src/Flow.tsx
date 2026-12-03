import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { applyFlowOps, CARD_H, CARD_W, deleteOps, flowSlots, flowSum, isScreen, layoutFlow, moveScreenOps, type Flow, type FlowVersions, type FlowKind, type FlowScreen, type FlowOp, type FlowSlot } from '../../shared/flow'
import { SaveButton, VersionsButton } from './Versions'
import { DEVICE_RATIO, screenFacts, type ElementKind, type FactKind, type Prototype, type ProtoScreen, type ScreenFacts } from '../../shared/prototype'

/**
 * The project's flow beside the chat (in the Build panel): its screens as cards, top to bottom from where it starts,
 * branches side by side, and arrows labelled with what moves the user on (click Play, reach the flag). Ways back
 * (Resume, Try again) are small ↩ chips on the card they leave from, so they never cross the map; pointing at one
 * draws its way and lights the screen it returns to. Drawn by Plotter from the brainstorm and changed here by hand: rename a screen or its line
 * (double-click), drag a card's handle onto another to link them and name the way (onto empty space: a new screen there),
 * retype or remove a way, drag a card anywhere to place it there (Arrange puts all back), hold it on a way until the
 * cards make room to move it there in the order (above the first card: it starts),
 * double-click empty space for a new screen, select cards (a click, Ctrl+click, Ctrl+drag a box) and delete them with
 * Delete (only those: what came after them stays where it was). The map moves freely: the wheel zooms round the pointer, dragging empty space pans. Every change is one step to undo; Plotter's changes arrive as one step too. Once the
 * prototype exists, each card shows its screen in miniature.
 */

const api = window.plotter
const clean = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
const PAD = 28
const ZOOM_MIN = 0.3
const ZOOM_MAX = 2
const clampK = (k: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, k))
/** what can be pressed on the map without it counting as empty space (panning, boxing, a new screen) */
const ON_ITEM = '.flow-card, .flow-pill, .flow-zoom, button, input'
/** how close a moved card's middle must come to a way for it to light, and how long it rests there before the map reflows */
const REACH = 72
/** how near the view's edge a drag starts the map scrolling that way, and how fast it scrolls at the edge or past it */
const EDGE = 56
const EDGE_SPEED = 18
const REST_MS = 320
/** the widest a way's label grows before it is cut short (the pill's max-width in plotter.css) */
const PILL_MAX = 150
/** the narrowest a label is cut to when the ways around it leave little room */
const PILL_MIN = 64
/** how far the ways back reach out to the right of the screens they join */
const BACK_REACH = 46

interface Step {
  label: string
  f: Flow
}

export function FlowPanel({ id, proto, full, onFull, toast, onChange, onOpen }: { id: string; proto: Prototype | null; full: boolean; onFull: (on: boolean) => void; toast: (m: string) => void; onChange?: (f: Flow) => void; onOpen?: (s: FlowScreen) => void }): React.JSX.Element {
  const [f, setF] = useState<Flow | null>(null)
  const [failed, setFailed] = useState<string | null>(null)
  const [undo, setUndo] = useState<Step[]>([])
  const [redo, setRedo] = useState<Step[]>([])
  const [sel, setSel] = useState<string[]>([])
  // a box being drawn with Ctrl+drag (in map units); what it touches is picked when it is let go
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  // the camera: where the map's origin is in the view, and its scale; written straight to the canvas's style
  const cam = useRef({ x: 0, y: 0, k: 1 })
  const view = useRef<HTMLDivElement>(null)
  // a screen or a way open in the small editing card (double-click; or just made, to name it)
  const [edit, setEdit] = useState<{ kind: 'screen' | 'way'; id: string; fresh?: boolean } | null>(null)
  const [linking, setLinking] = useState<{ from: string; x: number; y: number; x0: number; y0: number; over: string | null } | null>(null)
  // the way back under the pointer (its arc is drawn while pointed at)
  const [peek, setPeek] = useState<string | null>(null)
  // a card being moved in the order: the flow as it will be once dropped where it is (the others glide there), and
  // where the dragged card was picked up (it follows the pointer from there, written straight to its style)
  const [preview, setPreview] = useState<Flow | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  // the way the moved card is over (lit at once, with a mark where it would go); the map reflows only once it rests there
  const [target, setTarget] = useState<FlowSlot | null>(null)
  const dragBase = useRef<{ x: number; y: number }>({ x: 0, y: 0 })
  const segRef = useRef<(sl: FlowSlot) => [number, number, number, number]>(() => [0, 0, 0, 0])
  const fRef = useRef<Flow | null>(null)
  fRef.current = f
  // the Build panel keeps its steps and its update offer current with every change, by hand or by Plotter
  useEffect(() => void (f && onChange?.(f)), [f, onChange])
  const canvas = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let gone = false
    void api.flow.get(id).then(
      (x) => (gone ? undefined : x ? setF(x) : setFailed('This flow is gone.')),
      (e: unknown) => !gone && setFailed(clean(e))
    )
    // Plotter drew or changed it: one more step to undo
    const off = api.flow.onChanged((e) => {
      if (e.id !== id) return
      void api.flow.get(id).then((x) => {
        const cur = fRef.current
        if (!x) return
        if (cur) setUndo((u) => [...u.slice(-49), { label: 'Plotter’s change', f: cur }])
        setRedo([])
        setF(x)
      })
    })
    return () => {
      gone = true
      off()
    }
  }, [id])

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const persist = (next: Flow): void => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void api.flow.save(next).catch((e) => toast(clean(e))), 300)
  }
  /** What is waiting to be written, written now (before a version is saved or one is brought back). */
  const flush = async (): Promise<void> => {
    if (!saveTimer.current) return
    clearTimeout(saveTimer.current)
    saveTimer.current = null
    if (fRef.current) await api.flow.save(fRef.current)
  }

  // ── saved versions: the flow is kept as it goes (nothing is lost), Save keeps it as a version to come back to ──
  const [versions, setVersions] = useState<FlowVersions | null>(null)
  const [savingVersion, setSavingVersion] = useState(false)
  useEffect(() => void api.flow.versions(id).then(setVersions, () => undefined), [id])
  const sum = useMemo(() => (f ? flowSum(f) : ''), [f])
  const unsaved = !!f && sum !== versions?.head?.sum
  const saveVersion = async (): Promise<void> => {
    if (!unsaved || savingVersion) return
    setSavingVersion(true)
    try {
      await flush()
      setVersions(await api.flow.saveVersion(id))
    } catch (e) {
      toast(clean(e))
    } finally {
      setSavingVersion(false)
    }
  }
  const goBack = async (n: number, name: string): Promise<void> => {
    const cur = fRef.current
    if (!cur) return
    try {
      await flush()
      const r = await api.flow.restore(id, n)
      setUndo((u) => [...u.slice(-49), { label: `going back to ${name}`, f: cur }])
      setRedo([])
      setF(r.flow)
      setVersions(r.versions)
      setSel([])
      setEdit(null)
    } catch (e) {
      toast(clean(e))
    }
  }
  // Ctrl+S saves a version
  const saveRef = useRef(saveVersion)
  saveRef.current = saveVersion
  useEffect(() => {
    const onSave = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveRef.current()
      }
    }
    window.addEventListener('keydown', onSave)
    return () => window.removeEventListener('keydown', onSave)
  }, [])
  /** A change by hand: shown at once, saved after, one step to undo. */
  const change = (label: string, ops: FlowOp[]): Flow | null => {
    const cur = fRef.current
    if (!cur) return null
    try {
      const next = applyFlowOps(cur, ops)
      setUndo((u) => [...u.slice(-49), { label, f: cur }])
      setRedo([])
      setF(next)
      persist(next)
      return next
    } catch (e) {
      toast(clean(e))
      return null
    }
  }
  const back = (from: Step[], setFrom: (s: Step[]) => void, setTo: (fn: (s: Step[]) => Step[]) => void): void => {
    const step = from[from.length - 1]
    const cur = fRef.current
    if (!step || !cur) return
    setFrom(from.slice(0, -1))
    setTo((s) => [...s, { label: step.label, f: cur }])
    setF(step.f)
    persist(step.f)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') return void (e.preventDefault(), e.shiftKey ? back(redo, setRedo, setUndo) : back(undo, setUndo, setRedo))
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return void (e.preventDefault(), back(redo, setRedo, setUndo))
      const picked = sel.filter((id) => fRef.current?.screens.some((s) => s.id === id))
      if ((e.key === 'Delete' || e.key === 'Backspace') && picked.length) {
        e.preventDefault()
        const cur = fRef.current
        if (cur) change(picked.length > 1 ? 'Delete screens' : 'Delete screen', deleteOps(cur, picked))
        setSel([])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const lay = useMemo(() => (f ? layoutFlow(preview ?? f) : null), [f, preview])

  // the camera, written to the canvas (and the dotted ground moving with it); the zoom readout follows
  const applyCam = (): void => {
    const c = cam.current
    if (canvas.current) canvas.current.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.k})`
    if (view.current) {
      view.current.style.backgroundPosition = `${c.x}px ${c.y}px`
      view.current.style.backgroundSize = `${18 * c.k}px ${18 * c.k}px`
    }
    setZoom(c.k)
  }
  /** Everything in view (the Fit button), or on opening: from its top, at full size when it fits, never under 60%. */
  const frame = (all: boolean): void => {
    const v = view.current
    const b = lay?.box
    if (!v || !b) return
    const w = b.w + PAD * 2 + BACK_REACH
    const h = b.h + PAD * 2
    const k = all ? clampK(Math.min(1, v.clientWidth / w, v.clientHeight / h)) : clampK(Math.max(0.6, Math.min(1, v.clientWidth / w)))
    cam.current = { k, x: v.clientWidth / 2 - (b.x + b.w / 2) * k, y: all ? v.clientHeight / 2 - (b.y + b.h / 2) * k : PAD - b.y * k }
    applyCam()
  }
  const framed = useRef(false)
  useLayoutEffect(() => {
    if (!lay || framed.current) return
    framed.current = true
    frame(false)
  })
  /** Zooms keeping one point of the view still (the pointer, or the middle for the buttons). */
  const zoomAt = (k: number, px: number, py: number): void => {
    const c = cam.current
    const nk = clampK(k)
    cam.current = { k: nk, x: px - ((px - c.x) * nk) / c.k, y: py - ((py - c.y) * nk) / c.k }
    applyCam()
  }
  // the wheel zooms round the pointer (a trackpad pinch too)
  useEffect(() => {
    const el = view.current
    if (!el) return
    const wheel = (e: WheelEvent): void => {
      // over an open card the wheel scrolls the card, not the map
      if ((e.target as Element | null)?.closest('.flow-editor')) return
      e.preventDefault()
      const r = el.getBoundingClientRect()
      zoomAt(cam.current.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), e.clientX - r.left, e.clientY - r.top)
    }
    el.addEventListener('wheel', wheel, { passive: false })
    // the panel grows or shrinks (full screen, the split moved): what was in the middle stays in the middle
    let w0 = el.clientWidth
    const ro = new ResizeObserver(() => {
      const w = el.clientWidth
      if (w === w0) return
      cam.current = { ...cam.current, x: cam.current.x + (w - w0) / 2 }
      w0 = w
      applyCam()
    })
    ro.observe(el)
    return () => {
      el.removeEventListener('wheel', wheel)
      ro.disconnect()
    }
  }, [!!lay])
  /** A point on screen, in map units. */
  const toMap = (cx: number, cy: number): { x: number; y: number } => {
    const r = view.current?.getBoundingClientRect()
    const c = cam.current
    return r ? { x: (cx - r.left - c.x) / c.k, y: (cy - r.top - c.y) / c.k } : { x: 0, y: 0 }
  }
  // a drag near (or past) the view's edge scrolls the map that way, faster the nearer it is, so something can be taken
  // far in one go; what is dragged is put back under the pointer each frame. The loop runs only while the pointer is
  // in that band during a drag, and sleeps otherwise.
  const edge = useRef<{ raf: number | null; x: number; y: number; onPan: (() => void) | null }>({ raf: null, x: 0, y: 0, onPan: null })
  const edgeTick = (): void => {
    const e = edge.current
    e.raf = null
    const r = view.current?.getBoundingClientRect()
    if (!r || !e.onPan) return
    const speed = (inside: number): number => (inside >= EDGE ? 0 : EDGE_SPEED * Math.min(1, (EDGE - inside) / EDGE))
    const vx = speed(e.x - r.left) - speed(r.right - e.x)
    const vy = speed(e.y - r.top) - speed(r.bottom - e.y)
    if (!vx && !vy) return
    const c = cam.current
    cam.current = { ...c, x: c.x + vx, y: c.y + vy }
    if (canvas.current) canvas.current.style.transform = `translate(${c.x + vx}px, ${c.y + vy}px) scale(${c.k})`
    if (view.current) view.current.style.backgroundPosition = `${c.x + vx}px ${c.y + vy}px`
    e.onPan()
    e.raf = requestAnimationFrame(edgeTick)
  }
  /** During a drag: where the pointer is, and how to put what is dragged back under it when the map scrolls. */
  const edgeFollow = (x: number, y: number, onPan: () => void): void => {
    const e = edge.current
    e.x = x
    e.y = y
    e.onPan = onPan
    if (e.raf === null) e.raf = requestAnimationFrame(edgeTick)
  }
  const edgeStop = (): void => {
    const e = edge.current
    if (e.raf !== null) cancelAnimationFrame(e.raf)
    e.raf = null
    e.onPan = null
  }
  useEffect(() => edgeStop, [])
  // the prototype's screen for each flow screen (its miniature on the card)
  const minis = useMemo(() => {
    const m = new Map<string, ProtoScreen>()
    if (!f || !proto) return m
    for (const s of f.screens.filter(isScreen)) {
      const hit = proto.screens.find((x) => x.flowId === s.id) ?? proto.screens.find((x) => !x.flowId && x.name.toLowerCase() === s.name.toLowerCase())
      if (hit) m.set(s.id, hit)
    }
    return m
  }, [f, proto])

  if (failed)
    return (
      <div className="flow flow-failed">
        <p>{failed}</p>
      </div>
    )
  if (!f || !lay) return <div className="flow" />

  const shown = preview ?? f
  const at = (sid: string): { x: number; y: number } => lay.at[sid] ?? { x: 0, y: 0 }
  // a place a moved card can go, as a line where the cards are shown now: a way on, or just above the first card
  const slotSeg = (sl: FlowSlot): [number, number, number, number] => {
    if ('first' in sl) {
      const s0 = at(f.start)
      return [s0.x + CARD_W / 2, s0.y - CARD_H * 1.5, s0.x + CARD_W / 2, s0.y]
    }
    const a = at(sl.from)
    const b = at(sl.to)
    return [a.x + CARD_W / 2, a.y + CARD_H, b.x + CARD_W / 2, b.y]
  }
  segRef.current = slotSeg
  const lit = target ? slotSeg(target) : null
  // above the first card the line is only the last bit of it, ending at the card
  if (lit && target && 'first' in target) lit[1] = lit[3] - 22
  // each way on as a curve with its label at the middle; a way back is drawn (round the right) only while pointed at
  const ways = shown.links.filter((l) => !lay.back.has(l.id) || l.id === peek).map((l) => {
    const a = at(l.from)
    const b = at(l.to)
    const twins = shown.links.filter((x) => x.from === l.from && x.to === l.to)
    const shift = (twins.indexOf(l) - (twins.length - 1) / 2) * 26
    // a way back (drawn only while pointed at), or a way that leads up the map (screens kept in their own places):
    // round the right side, never a line climbing across the cards
    if (lay.back.has(l.id) || b.y + CARD_H / 2 < a.y) {
      const reach = BACK_REACH
      const x0 = a.x + CARD_W
      const y0 = a.y + CARD_H / 2 + shift / 3
      const x3 = b.x + CARD_W
      const y3 = b.y + CARD_H / 2 - shift / 3
      const out = Math.max(x0, x3) + reach
      return { l, back: lay.back.has(l.id), side: true, d: `M ${x0} ${y0} C ${out} ${y0}, ${out} ${y3}, ${x3 + 6} ${y3}`, mid: { x: (x0 + 3 * out + 3 * out + x3) / 8, y: (y0 + 3 * y0 + 3 * y3 + y3) / 8 } }
    }
    const x0 = a.x + CARD_W / 2 + shift
    const y0 = a.y + CARD_H
    const x3 = b.x + CARD_W / 2 + shift
    const y3 = b.y - 6
    const bend = Math.max(30, (y3 - y0) / 2)
    // a point along the curve (t from 0 at the card it leaves to 1 at the one it reaches)
    const at3 = (t: number): { x: number; y: number } => {
      const u = 1 - t
      return { x: u * u * u * x0 + 3 * u * u * t * x0 + 3 * u * t * t * x3 + t * t * t * x3, y: u * u * u * y0 + 3 * u * u * t * (y0 + bend) + 3 * u * t * t * (y3 - bend) + t * t * t * y3 }
    }
    return { l, back: false, side: false, d: `M ${x0} ${y0} C ${x0} ${y0 + bend}, ${x3} ${y3 - bend}, ${x3} ${y3}`, mid: at3(0.5), along: at3 }
  })
  // labels never sit on each other: the straightest ways are labelled first; each label goes at the middle of its way,
  // else slides along it to the first free place (ways that branch apart spread further down), else takes the place with
  // the most room and is cut short to fit it (its whole text on hover). Widths are judged from the text, like the pill's.
  const placed: { x: number; y: number; w: number }[] = []
  const pills = new Map<string, { x: number; y: number; max: number }>()
  const spread = (w: (typeof ways)[number]): number => (w.along ? Math.abs(w.along(1).x - w.along(0).x) : 0)
  for (const w of [...ways].sort((a, b) => spread(a) - spread(b))) {
    if (w.back || !w.along) continue
    const want = Math.min(PILL_MAX, w.l.action.length * 6.6 + 24) / 2
    // how wide a label centred here may be before it meets one already placed
    const room = (p: { x: number; y: number }): number => Math.min(want, ...placed.filter((q) => Math.abs(p.y - q.y) < 24).map((q) => Math.abs(p.x - q.x) - q.w - 4))
    const spots = [0.5, 0.7, 0.3, 0.82, 0.18].map((t) => w.along!(t))
    const spot = spots.find((p) => room(p) >= want) ?? spots.reduce((a, b) => (room(b) > room(a) ? b : a))
    const half = Math.max(PILL_MIN / 2, room(spot))
    pills.set(w.l.id, { ...spot, max: half * 2 })
    placed.push({ ...spot, w: half })
  }

  // moving: a card dragged onto a way on goes in between (dropped above the first card, it starts). The way nearest the
  // card's middle (close to it, as the cards are shown now) lights at once; the others glide to show the result only
  // once the card rests there a moment, so passing over ways on the way somewhere never shakes the map
  const startMove = (e: React.PointerEvent<HTMLDivElement>, sid: string): void => {
    e.stopPropagation()
    // Ctrl+click adds it to what is picked, or takes it out
    if (e.ctrlKey || e.metaKey) return setSel((s) => (s.includes(sid) ? s.filter((x) => x !== sid) : [...s, sid]))
    setSel([sid])
    const cur = fRef.current
    if (e.button !== 0 || !cur || (e.target as HTMLElement).closest('button, input, .flow-handle, .flow-return')) return
    const el = e.currentTarget
    const base = at(sid)
    const x0 = e.clientX
    const y0 = e.clientY
    const slots = flowSlots(cur, sid)
    const seg = (sl: FlowSlot): [number, number, number, number] => segRef.current(sl)
    const distTo = (sl: FlowSlot, x: number, y: number): number => {
      const [x1, y1, x2, y2] = seg(sl)
      const dx = x2 - x1
      const dy = y2 - y1
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
    }
    const same = (a: FlowSlot | null, b: FlowSlot | null): boolean => (a && b ? ('first' in a ? 'first' in b : !('first' in b) && a.from === b.from && a.to === b.to) : a === b)
    let moving = false
    let slot: FlowSlot | null = null
    let rest: ReturnType<typeof setTimeout> | null = null
    // held on a way until the cards made room: only then does a drop put it in between (else it is placed where let go)
    let held = false
    // where on the card it was taken, so it stays under the pointer (also while the map scrolls at the edge)
    const grip = ((m) => ({ x: m.x - base.x, y: m.y - base.y }))(toMap(x0, y0))
    let px = x0
    let py = y0
    let last = { x: base.x, y: base.y }
    const move = (ev: PointerEvent): void => {
      if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return
      px = ev.clientX
      py = ev.clientY
      if (!moving) {
        moving = true
        dragBase.current = base
        setDragId(sid)
      }
      place()
      edgeFollow(px, py, place)
    }
    const place = (): void => {
      const m = toMap(px, py)
      last = { x: m.x - grip.x, y: m.y - grip.y }
      el.style.transform = `translate(${last.x}px, ${last.y}px)`
      const cx = last.x + CARD_W / 2
      const cy = last.y + CARD_H / 2
      let best: FlowSlot | null = null
      let bestD = REACH
      // the way it is over now is kept unless another is clearly nearer
      for (const sl of slots) {
        const d = distTo(sl, cx, cy) - (same(sl, slot) ? 30 : 0)
        if (d < bestD) (best = sl), (bestD = d)
      }
      if (same(best, slot)) return
      slot = best
      held = false
      setTarget(best)
      if (rest) clearTimeout(rest)
      const ops = best ? moveScreenOps(cur, sid, best) : null
      rest = setTimeout(() => {
        held = !!ops
        setPreview(ops ? applyFlowOps(cur, ops) : null)
      }, REST_MS)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      edgeStop()
      if (rest) clearTimeout(rest)
      // a click, not a drag: its details open beside it (a click on the screen they are open for closes them)
      if (!moving) return setEdit((e) => (e?.kind === 'screen' && e.id === sid ? null : { kind: 'screen', id: sid }))
      setTarget(null)
      const ops = held && slot ? moveScreenOps(cur, sid, slot) : null
      const me = cur.screens.find((s) => s.id === sid)
      setPreview(null)
      setDragId(null)
      // let go anywhere else: it stays where it was put (out of the order, at that spot; in it, that far from its row place)
      if (!ops) {
        if (me?.at) return void change('Move screen', [{ op: 'update_screen', screen: sid, at: last }])
        const n = me?.nudge ?? { x: 0, y: 0 }
        return void change('Move screen', [{ op: 'update_screen', screen: sid, nudge: { x: n.x + last.x - base.x, y: n.y + last.y - base.y } }])
      }
      // put in between two screens: it glides from where it was let go to its new place in the rows
      el.style.transform = `translate(${base.x}px, ${base.y}px)`
      const next = change('Move screen', [...ops, { op: 'update_screen', screen: sid, nudge: null }])
      const to = slot && !('first' in slot) ? slot.to : cur.start
      const made = next?.links.find((l) => l.from === sid && l.to === to && l.action === 'go on' && !cur.links.some((x) => x.id === l.id))
      if (made) setEdit({ kind: 'way', id: made.id })
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }

  // linking: drag from a card's handle to another card, then name the way
  const startLink = (e: React.PointerEvent, from: string): void => {
    e.stopPropagation()
    e.preventDefault()
    try {
      ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    } catch {
      // a pointer the browser no longer tracks: the way still follows the moves that reach the map
    }
    const p = toMap(e.clientX, e.clientY)
    setLinking({ from, ...p, x0: p.x, y0: p.y, over: null })
  }
  const moveLink = (e: React.PointerEvent): void => {
    if (!linking) return
    const cx = e.clientX
    const cy = e.clientY
    aimLink(cx, cy)
    edgeFollow(cx, cy, () => aimLink(cx, cy))
  }
  /** The way being drawn reaches to the pointer (and the card under it lights). */
  const aimLink = (cx: number, cy: number): void => {
    const { x, y } = toMap(cx, cy)
    const over = f.screens.find((s) => {
      const p = at(s.id)
      return x >= p.x && x <= p.x + CARD_W && y >= p.y && y <= p.y + CARD_H
    })
    setLinking((l) => (l ? { ...l, x, y, over: over?.id ?? null } : l))
  }
  const endLink = (): void => {
    edgeStop()
    const l = linking
    setLinking(null)
    if (!l) return
    if (!l.over) {
      // let go on empty space, well away from where it started: a new screen there, the way leading to it
      if (Math.hypot(l.x - l.x0, l.y - l.y0) < 40) return
      return addScreen({ x: l.x - CARD_W / 2, y: l.y }, l.from)
    }
    if (l.over === l.from) return
    const next = change('Link screens', [{ op: 'link', from: l.from, to: l.over, action: 'go on' }])
    const made = next?.links.find((x) => x.from === l.from && x.to === l.over && x.action === 'go on')
    if (made) setEdit({ kind: 'way', id: made.id })
  }
  /** A new screen where it is put (the middle of the view for + Screen), named in place; from a handle, linked to it. */
  const addScreen = (spotAt?: { x: number; y: number }, from?: string): void => {
    let n = f.screens.length + 1
    while (f.screens.some((s) => s.name.toLowerCase() === `screen ${n}`)) n++
    const v = view.current?.getBoundingClientRect()
    const mid = v ? toMap(v.left + v.width / 2, v.top + v.height / 2) : { x: 0, y: 0 }
    // + Screen: the middle of the view, else the nearest free place to its right, then below (never on another card)
    const taken = (q: { x: number; y: number }): boolean => Object.values(lay.at).some((o) => Math.abs(o.x - q.x) < CARD_W + 16 && Math.abs(o.y - q.y) < CARD_H + 16)
    const tries = Array.from({ length: 24 }, (_, i) => ({ x: mid.x - CARD_W / 2 + (i % 6) * (CARD_W + 24), y: mid.y - CARD_H / 2 + Math.floor(i / 6) * (CARD_H + 24) }))
    const spot = spotAt ?? tries.find((q) => !taken(q)) ?? tries[0]!
    const id = `s${Date.now().toString(36)}`
    const next = change(from ? 'Add screen and way' : 'Add screen', [{ op: 'add_screen', id, name: `Screen ${n}`, kind: 'app', at: spot }, ...(from ? [{ op: 'link', from, to: id, action: 'go on' } as FlowOp] : [])])
    if (next?.screens.some((s) => s.id === id)) {
      setSel([id])
      setEdit({ kind: 'screen', id, fresh: true })
    }
  }
  const nameOf = (sid: string): string => f.screens.find((x) => x.id === sid)?.name ?? sid
  // empty space: a drag pans the map, Ctrl+drag draws a box that picks what it touches, a click lets go of what is picked
  const onViewDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(ON_ITEM)) return
    const x0 = e.clientX
    const y0 = e.clientY
    const boxing = e.ctrlKey || e.metaKey
    const start = toMap(x0, y0)
    const c0 = { ...cam.current }
    let moved = false
    const move = (ev: PointerEvent): void => {
      if (!moved && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 4) return
      moved = true
      if (boxing) {
        const cx = ev.clientX
        const cy = ev.clientY
        const reach = (): void => ((p) => setBox({ x0: start.x, y0: start.y, x1: p.x, y1: p.y }))(toMap(cx, cy))
        reach()
        return edgeFollow(cx, cy, reach)
      }
      view.current?.classList.add('panning')
      cam.current = { ...c0, x: c0.x + ev.clientX - x0, y: c0.y + ev.clientY - y0 }
      const c = cam.current
      if (canvas.current) canvas.current.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.k})`
      if (view.current) view.current.style.backgroundPosition = `${c.x}px ${c.y}px`
    }
    const up = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      edgeStop()
      view.current?.classList.remove('panning')
      if (!moved) return setSel([])
      if (!boxing) return
      const p = toMap(ev.clientX, ev.clientY)
      const [bx0, bx1] = [Math.min(start.x, p.x), Math.max(start.x, p.x)]
      const [by0, by1] = [Math.min(start.y, p.y), Math.max(start.y, p.y)]
      const lay0 = layoutFlow(fRef.current ?? f)
      setSel(Object.entries(lay0.at).filter(([, q]) => q.x < bx1 && q.x + CARD_W > bx0 && q.y < by1 && q.y + CARD_H > by0).map(([id]) => id))
      setBox(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  // what is picked is in focus: the ways touching it and the screens at their other ends stay clear, the rest fades
  const touches = (l: { from: string; to: string }): boolean => sel.includes(l.from) || sel.includes(l.to)
  const near = new Set(shown.links.filter(touches).flatMap((l) => [l.from, l.to]))
  const focusing = sel.length > 0 && !dragId && !linking
  const lastUndo = undo[undo.length - 1]
  const lastRedo = redo[redo.length - 1]
  const tail = linking ? at(linking.from) : null

  return (
    <div className="flow">
      <div className="flow-head">
        <input key={f.title} className="flow-title" defaultValue={f.title} aria-label="Flow name" onBlur={(e) => e.target.value.trim() && e.target.value !== f.title && change('Rename', [{ op: 'settings', title: e.target.value }])} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <span className="proto-tools">
          <button className="icon-btn" disabled={!lastUndo} title={lastUndo ? `Undo ${lastUndo.label} (Ctrl+Z)` : 'Nothing to undo'} onClick={() => back(undo, setUndo, setRedo)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
          </button>
          <button className="icon-btn" disabled={!lastRedo} title={lastRedo ? `Redo ${lastRedo.label} (Ctrl+Y)` : 'Nothing to redo'} onClick={() => back(redo, setRedo, setUndo)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
          </button>
          <VersionsButton versions={versions} unsaved={unsaved} detail={(v) => `${v.screens} screen${v.screens === 1 ? '' : 's'} · ${v.ways} way${v.ways === 1 ? '' : 's'}`} onBack={(n, name) => void goBack(n, name)} onRename={(n, name) => void api.flow.renameVersion(id, n, name).then(setVersions, (e: unknown) => toast(clean(e)))} />
          <SaveButton unsaved={unsaved} busy={savingVersion} onSave={() => void saveVersion()} />
          <button className="kind-chip" onClick={() => addScreen()}>
            + Screen
          </button>
          <button className="icon-btn" title={full ? 'Leave full screen' : 'Full screen'} onClick={() => onFull(!full)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
          </button>
        </span>
      </div>
      <div ref={view} className="flow-view" onPointerDown={onViewDown} onScroll={(e) => ((e.currentTarget.scrollTop = 0), (e.currentTarget.scrollLeft = 0))}>
        <div ref={canvas} className={`flow-canvas ${linking ? 'linking' : ''} ${dragId ? 'moving' : ''} ${focusing ? 'focusing' : ''}`} onPointerMove={moveLink} onPointerUp={endLink}>
          <svg className="flow-lines" width="1" height="1" aria-hidden="true">
            <defs>
              <marker id="flow-tip" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path d="M0 0 10 5 0 10z" fill="currentColor" />
              </marker>
            </defs>
            {ways.map((w) => (
              <g key={w.l.id}>
                <path className={`flow-line ${w.back ? 'back' : ''} ${touches(w.l) ? 'lit' : ''}`} d={w.d} markerEnd="url(#flow-tip)" />
                <path className="flow-line-hit" d={w.d} onClick={() => setEdit({ kind: 'way', id: w.l.id })} />
              </g>
            ))}
            {lit && <path className="flow-target" d={`M ${lit[0]} ${lit[1]} L ${lit[2]} ${lit[3]}`} />}
            {lit && <circle className="flow-target-dot" cx={(lit[0] + lit[2]) / 2} cy={(lit[1] + lit[3]) / 2} r="6" />}
            {linking && tail && <path className="flow-line drawing" d={`M ${tail.x + CARD_W / 2} ${tail.y + CARD_H} L ${linking.x} ${linking.y}`} />}
          </svg>
          {shown.screens.map((s) => {
            const p = s.id === dragId ? dragBase.current : at(s.id)
            const mini = minis.get(s.id)
            const returns = shown.links.filter((l) => l.from === s.id && lay.back.has(l.id))
            const peeked = peek ? f.links.find((l) => l.id === peek) : null
            return (
              <div
                key={s.id}
                className={`flow-card k-${s.kind} ${sel.includes(s.id) ? 'sel' : near.has(s.id) ? 'near' : ''} ${dragId === s.id ? 'moving' : ''} ${(linking?.over === s.id && linking.from !== s.id) || peeked?.to === s.id ? 'target' : ''}`}
                style={{ transform: `translate(${p.x}px, ${p.y}px)`, width: CARD_W, height: CARD_H }}
                onPointerDown={(e) => startMove(e, s.id)}
                onDoubleClick={(e) => !(e.target as HTMLElement).closest('button, .flow-return, .flow-handle') && setEdit({ kind: 'screen', id: s.id })}
              >
                <div className="flow-card-top">
                  {shown.start === s.id && <span className="flow-start">Start</span>}
                  <b>{s.name}</b>
                  {(minis.get(s.id) ? minis.get(s.id)!.elements.some((e) => e.kind === 'player') : s.kind === 'game') && (
                    <span className="flow-kind" title="Played: a level you play, steering a character">
                      <PlayedIcon />
                    </span>
                  )}
                </div>
                {mini ? (
                  <button className="flow-mini-open" title={`Open ${s.name} in the prototype`} onClick={() => onOpen?.(s)}>
                    <Mini screen={mini} proto={proto!} />
                  </button>
                ) : (
                  <p className="flow-note">{s.note || '—'}</p>
                )}
                {returns.length > 0 && (
                  <div className="flow-returns">
                    {returns.map((l) => (
                      <span key={l.id} className="flow-return" title={`${l.action} → back to ${f.screens.find((x) => x.id === l.to)?.name ?? '?'}`} onPointerEnter={() => setPeek(l.id)} onPointerLeave={() => setPeek(null)} onClick={(e) => (e.stopPropagation(), setEdit({ kind: 'way', id: l.id }))} onDoubleClick={(e) => e.stopPropagation()}>
                        ↩ {f.screens.find((x) => x.id === l.to)?.name}
                      </span>
                    ))}
                  </div>
                )}
                <span className="flow-handle" title="Drag onto another screen to link them, or onto empty space for a new one" onPointerDown={(e) => startLink(e, s.id)} />
              </div>
            )
          })}
          {ways
            .filter((w) => !w.back)
            .map((w) => (
              <span key={w.l.id} className={`flow-pill ${touches(w.l) ? 'near' : ''}`} style={{ left: pills.get(w.l.id)?.x ?? w.mid.x, top: pills.get(w.l.id)?.y ?? w.mid.y, maxWidth: pills.get(w.l.id)?.max ?? PILL_MAX }} title={w.l.action} onClick={() => setEdit({ kind: 'way', id: w.l.id })}>
                <span className="flow-pill-text">{w.l.action}</span>
              </span>
            ))}
          {edit?.kind === 'screen' &&
            !dragId &&
            (() => {
              const s = f.screens.find((x) => x.id === edit.id)
              if (!s) return null
              const p = at(s.id)
              const ps = minis.get(s.id)
              return (
                <ScreenCard
                  key={s.id}
                  screen={s}
                  facts={ps && proto ? screenFacts(ps, proto.screens) : null}
                  mini={ps && proto ? <Mini screen={ps} proto={proto} /> : null}
                  out={f.links.filter((l) => l.from === s.id).map((l) => ({ id: l.id, action: l.action, other: nameOf(l.to) }))}
                  into={f.links.filter((l) => l.to === s.id).map((l) => ({ id: l.id, action: l.action, other: nameOf(l.from) }))}
                  card={p}
                  k={zoom}
                  toMap={toMap}
                  edge={{ follow: edgeFollow, stop: edgeStop }}
                  fresh={!!edit.fresh}
                  onOpen={onOpen && isScreen(s) && ps ? () => (setEdit(null), onOpen(s)) : undefined}
                  onWay={(id) => setEdit({ kind: 'way', id })}
                  onDone={(patch) => {
                    setEdit((e) => (e?.kind === 'screen' && e.id === s.id ? null : e))
                    // kept as it closes (also when another screen's details take its place); not for a screen just deleted
                    if (patch && fRef.current?.screens.some((x) => x.id === s.id)) change('Edit screen', [{ op: 'update_screen', screen: s.id, ...patch }])
                  }}
                />
              )
            })()}
          {edit?.kind === 'way' &&
            (() => {
              const l = f.links.find((x) => x.id === edit.id)
              if (!l) return null
              const w = ways.find((x) => x.l.id === l.id)
              const a = at(l.from)
              const spot = pills.get(l.id) ?? w?.mid ?? { x: a.x + CARD_W / 2, y: a.y + CARD_H }
              return (
                <WayEdit
                  key={l.id}
                  action={l.action}
                  from={nameOf(l.from)}
                  to={nameOf(l.to)}
                  at={{ x: spot.x, y: spot.y + 16 }}
                  above={spot.y - 16}
                  k={zoom}
                  onDone={(action) => {
                    setEdit(null)
                    if (action !== null && action !== l.action) change('Name the way', [{ op: 'update_link', id: l.id, action }])
                  }}
                  onRemove={() => {
                    setEdit(null)
                    setPeek(null)
                    change('Remove way', [{ op: 'unlink', id: l.id }])
                  }}
                />
              )
            })()}
          {box && <span className="flow-box" style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }} />}
        </div>
        <div className="flow-zoom">
          <button title="Zoom out" onClick={() => view.current && zoomAt(cam.current.k / 1.2, view.current.clientWidth / 2, view.current.clientHeight / 2)}>
            −
          </button>
          <span>{Math.round(zoom * 100)}%</span>
          <button title="Zoom in" onClick={() => view.current && zoomAt(cam.current.k * 1.2, view.current.clientWidth / 2, view.current.clientHeight / 2)}>
            +
          </button>
          <button className="fit" title="Show everything" onClick={() => frame(true)}>
            Fit
          </button>
          {f.screens.some((s) => s.nudge) && (
            <button className="fit" title="Put every card back where the automatic layout puts it" onClick={() => change('Arrange', [{ op: 'arrange' }])}>
              Arrange
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * A screen's details, beside it on the map (a click on it): its picture (a click opens it in the prototype), its name
 * and words as text that can be typed into, its kind; then what is on it (chips with an icon for each kind), what can
 * happen there (a line each, with its icon) and its ways (→ out, ← in; a click opens one). Enter or a click away keeps
 * the changes, Esc drops them. It keeps its size at any zoom and stays wholly in view (on the card's left when there is
 * no room on its right), its lists scrolling when it is taller than the view.
 */
function ScreenCard({ screen, facts, mini, out, into, card, k, toMap, edge, fresh, onOpen, onWay, onDone }: { screen: FlowScreen; facts: ScreenFacts | null; mini: React.ReactNode; out: { id: string; action: string; other: string }[]; into: { id: string; action: string; other: string }[]; card: { x: number; y: number }; k: number; toMap: (cx: number, cy: number) => { x: number; y: number }; edge: { follow: (x: number, y: number, onPan: () => void) => void; stop: () => void }; fresh: boolean; onOpen?: () => void; onWay: (id: string) => void; onDone: (patch: { name?: string; note?: string; kind?: FlowKind } | null) => void }): React.JSX.Element {
  const [name, setName] = useState(screen.name)
  const [note, setNote] = useState(screen.note ?? '')
  // a screen or not (No screen: something that happens between screens); whether a screen is played follows the prototype
  const [noScreen, setNoScreen] = useState(screen.kind === 'step')
  // it closes by its ×, a click away (never a drag across the map), a click on a screen, or Esc (dropping the changes);
  // however else it closes, what was typed is kept
  const typed = useRef({ name, note, noScreen })
  typed.current = { name, note, noScreen }
  const closed = useRef(false)
  const done = (keep: boolean): void => {
    if (closed.current) return
    closed.current = true
    if (!keep) return onDone(null)
    const t = typed.current
    const patch: { name?: string; note?: string; kind?: FlowKind } = {}
    if (t.name.trim() && t.name.trim() !== screen.name) patch.name = t.name.trim()
    if (t.note.trim() !== (screen.note ?? '')) patch.note = t.note.trim()
    if (t.noScreen !== (screen.kind === 'step')) patch.kind = t.noScreen ? 'step' : 'app'
    onDone(Object.keys(patch).length ? patch : null)
  }
  const doneRef = useRef(done)
  doneRef.current = done
  useEffect(() => () => doneRef.current(true), [])
  const box = useRef<HTMLDivElement | null>(null)
  useClickNotDrag(box, () => done(true))
  const nameField = useRef<HTMLInputElement | null>(null)
  // a screen just made is named at once; one opened to look at does not take the keyboard
  useEffect(() => void (fresh && nameField.current?.focus({ preventScroll: true })), [fresh])
  // beside the card, on its right; on its left when the view has no room there; moved up or down to stay in view
  const [spot, setSpot] = useState({ x: card.x + CARD_W + 12, y: card.y })
  useLayoutEffect(() => {
    const el = box.current
    const view = el?.closest('.flow-view')?.getBoundingClientRect()
    if (!el || !view) return
    // never taller than the view (its lists scroll inside)
    el.style.maxHeight = `${Math.max(160, view.height - 16)}px`
    const r = el.getBoundingClientRect()
    let { x, y } = spot
    if (r.right > view.right - 8) x = card.x - 12 - r.width / k
    if (r.bottom > view.bottom - 8) y -= (r.bottom - view.bottom + 8) / k
    if (r.top + (y - spot.y) * k < view.top + 8) y += (view.top + 8 - (r.top + (y - spot.y) * k)) / k
    if (x !== spot.x || y !== spot.y) setSpot({ x, y })
  }, [])
  const ways = [...out.map((w) => ({ ...w, dir: 'out' as const })), ...into.map((w) => ({ ...w, dir: 'in' as const }))]
  // moved by its grip: it follows the pointer one to one at any zoom (the map scrolling when it nears the edge) and stays
  // where it is put while it is open
  const grab = (e: React.PointerEvent): void => {
    e.preventDefault()
    const m = toMap(e.clientX, e.clientY)
    const off = { x: m.x - spot.x, y: m.y - spot.y }
    const move = (ev: PointerEvent): void => {
      const cx = ev.clientX
      const cy = ev.clientY
      const put = (): void => ((p) => setSpot({ x: p.x - off.x, y: p.y - off.y }))(toMap(cx, cy))
      put()
      edge.follow(cx, cy, put)
    }
    const up = (): void => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      edge.stop()
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
  }
  return (
    <div ref={box} className="flow-editor flow-details" style={{ left: spot.x, top: spot.y, scale: String(1 / k) }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => (e.key === 'Escape' ? done(false) : e.key === 'Enter' && !e.shiftKey && (e.target as HTMLElement).tagName !== 'BUTTON' && (e.preventDefault(), done(true)))}>
      <div className="flow-details-grip" title="Drag to move" onPointerDown={grab}>
        <button className="flow-details-x" title="Close" aria-label="Close" onPointerDown={(e) => e.stopPropagation()} onClick={() => done(true)}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      </div>
      {mini && onOpen && (
        <button className="flow-details-shot" title="Open in the prototype" onClick={() => (done(true), onOpen())}>
          {mini}
          <span>
            Open
            <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </span>
        </button>
      )}
      <input ref={nameField} className="flow-details-name" value={name} aria-label="Name" onChange={(e) => setName(e.target.value)} />
      <textarea className="flow-details-note" rows={2} value={note} placeholder={noScreen ? 'What happens…' : 'What is on it…'} aria-label={noScreen ? 'What happens' : 'What is on the screen'} onChange={(e) => setNote(e.target.value)} />
      <button className="flow-details-noscreen" role="switch" aria-checked={noScreen} title="Something that happens between screens (saving, a check): the prototype makes no screen for it" onClick={() => setNoScreen(!noScreen)}>
        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4" y="5" width="16" height="14" rx="2.5" strokeDasharray="3 3" />
        </svg>
        No screen
        <i aria-hidden="true" />
      </button>
      {facts && facts.items.length > 0 && (
        <section>
          <h5>On screen</h5>
          <div className="flow-details-chips">
            {facts.items.map((it) => (
              <span key={`${it.kind}:${it.label}`} className="flow-details-chip" title={`${ITEM_NAME[it.kind]}${it.label ? `: ${it.label}` : ''}${it.n > 1 ? ` (${it.n})` : ''}`}>
                {JOB_FACT[it.label] ? <FactIcon kind={JOB_FACT[it.label]!} /> : <ItemIcon kind={it.kind} />}
                {(it.label || ITEM_NAME[it.kind]).replace(/^./, (c) => c.toUpperCase())}
                {it.n > 1 && <b>×{it.n}</b>}
              </span>
            ))}
          </div>
        </section>
      )}
      {facts && facts.can.length > 0 && (
        <section>
          <h5>What can happen</h5>
          {facts.can.map((c) => (
            <p key={c.text} className={`flow-details-fact f-${c.kind}`}>
              <FactIcon kind={c.kind} />
              {c.text}
            </p>
          ))}
        </section>
      )}
      {ways.length > 0 && (
        <section>
          <h5>Ways</h5>
          {ways.map((w) => (
            <button key={`${w.dir}:${w.id}`} className={`flow-details-way ${w.dir}`} title={w.dir === 'out' ? `Goes to ${w.other}: ${w.action}` : `Comes from ${w.other}: ${w.action}`} onClick={() => (done(true), onWay(w.id))}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                {w.dir === 'out' ? <path d="M5 12h13M13 6l6 6-6 6" /> : <path d="M19 12H6M11 6l-6 6 6 6" />}
              </svg>
              <b>{w.other}</b>
              <i>{w.action}</i>
            </button>
          ))}
        </section>
      )}
    </div>
  )
}

/** A game piece named only by its job is drawn with that job's icon (a coin, a warning, a flag). */
const JOB_FACT: Record<string, FactKind | undefined> = { pickup: 'collect', hazard: 'hazard', goal: 'goal' }
const ITEM_NAME: Record<ElementKind, string> = { box: 'Box', text: 'Text', button: 'Button', image: 'Picture', player: 'Player', counter: 'Counter', bar: 'Bar' }

/** A prototype piece's kind as a small line icon. */
function ItemIcon({ kind }: { kind: ElementKind }): React.JSX.Element {
  const d: Record<ElementKind, React.ReactNode> = {
    box: <rect x="5" y="5" width="14" height="14" rx="2.5" />,
    text: <path d="M6 6.5h12M12 6.5V18" />,
    button: (
      <>
        <rect x="3.5" y="7" width="17" height="10" rx="5" />
        <path d="M9.5 12h5" />
      </>
    ),
    image: (
      <>
        <rect x="4" y="5" width="16" height="14" rx="2.5" />
        <path d="m5 17 5-5 4 4 2-2 3 3" />
      </>
    ),
    player: (
      <>
        <circle cx="12" cy="7.5" r="3" />
        <path d="M6.5 19.5c.6-3.6 2.7-5.5 5.5-5.5s4.9 1.9 5.5 5.5" />
      </>
    ),
    counter: <path d="M9 4.5 7.5 19.5M16.5 4.5 15 19.5M5 9h14.5M4.5 15h14.5" />,
    bar: (
      <>
        <rect x="3.5" y="9" width="17" height="6" rx="3" />
        <path d="M6.5 12h6" />
      </>
    )
  }
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d[kind]}
    </svg>
  )
}

/** What can happen, as a small line icon: moving, collecting, getting hurt, winning, health, counting, losing. */
function FactIcon({ kind }: { kind: FactKind }): React.JSX.Element {
  const d: Record<FactKind, React.ReactNode> = {
    move: <path d="M4 18c3-9 9-12 16-12M16 3l4 3-4 3" />,
    collect: (
      <>
        <circle cx="12" cy="12" r="7.5" />
        <path d="M12 8.5v7" />
      </>
    ),
    hazard: <path d="M12 4 21 19.5H3L12 4ZM12 10v4M12 17v.01" />,
    goal: <path d="M6 21V4M6 4h11l-2.5 4L17 12H6" />,
    health: <path d="M12 19.5s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.5c0 5.6-7.5 10-7.5 10Z" />,
    count: <path d="M9 4.5 7.5 19.5M16.5 4.5 15 19.5M5 9h14.5M4.5 15h14.5" />,
    lose: <path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />
  }
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {d[kind]}
    </svg>
  )
}

/** The small card a way is edited in (a click on it, its label or its chip): what moves the user on, and a bin to remove it. */
function WayEdit({ action, from, to, at, above, k, onDone, onRemove }: { action: string; from: string; to: string; at: { x: number; y: number }; above: number; k: number; onDone: (action: string | null) => void; onRemove: () => void }): React.JSX.Element {
  const [text, setText] = useState(action === 'go on' ? '' : action)
  const done = (keep: boolean): void => onDone(keep && text.trim() ? text.trim() : null)
  const box = useClickAway(() => done(true))
  const first = useFocusInPlace()
  const up = useRoomBelow(box)
  return (
    <div ref={box} className={`flow-editor way ${up ? 'up' : ''}`} style={{ left: at.x, top: up ? above : at.y, scale: String(1 / k) }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()} onKeyDown={(e) => (e.key === 'Escape' ? done(false) : e.key === 'Enter' && (e.preventDefault(), done(true)))}>
      <span className="flow-editor-top">
        <small>
          {from} → {to}
        </small>
        <button className="flow-editor-bin" title="Remove this way" onClick={onRemove}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h16M9 7V4.5h6V7M6.5 7l1 12.5h9l1-12.5" />
          </svg>
        </button>
      </span>
      <input ref={first} value={text} placeholder="click Play" aria-label="What moves the user on" onFocus={(e) => e.target.select()} onChange={(e) => setText(e.target.value)} />
    </div>
  )
}

/** Whether a floating card would run past the bottom of the map's view where it opened: it then opens above instead. */
function useRoomBelow(box: React.RefObject<HTMLDivElement | null>): boolean {
  const [up, setUp] = useState(false)
  useLayoutEffect(() => {
    const el = box.current
    const view = el?.closest('.flow-view')
    if (el && view && el.getBoundingClientRect().bottom > view.getBoundingClientRect().bottom - 8) setUp(true)
  }, [])
  return up
}

/** A field that takes the keyboard when it appears, without scrolling the map to it (the map moves by its camera). */
function useFocusInPlace(): React.RefObject<HTMLInputElement | null> {
  const ref = useRef<HTMLInputElement | null>(null)
  useEffect(() => ref.current?.focus({ preventScroll: true }), [])
  return ref
}

/**
 * Calls back on a click outside a card: pressed and let go in place, so dragging the map to look round never counts.
 * A click on a map card or another small card is theirs to handle (they open their own details).
 */
function useClickNotDrag(box: React.RefObject<HTMLDivElement | null>, onAway: () => void): void {
  const cb = useRef(onAway)
  cb.current = onAway
  useEffect(() => {
    let start: { x: number; y: number } | null = null
    const down = (e: PointerEvent): void => {
      const t = e.target as Element | null
      start = box.current?.contains(t) || t?.closest?.('.flow-card, .flow-editor') ? null : { x: e.clientX, y: e.clientY }
    }
    const up = (e: PointerEvent): void => {
      if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) < 5) cb.current()
      start = null
    }
    window.addEventListener('pointerdown', down, true)
    window.addEventListener('pointerup', up, true)
    return () => {
      window.removeEventListener('pointerdown', down, true)
      window.removeEventListener('pointerup', up, true)
    }
  }, [])
}

/** A ref for a floating card that calls back when the pointer goes down anywhere outside it. */
function useClickAway(onAway: () => void): React.RefObject<HTMLDivElement | null> {
  const ref = useRef<HTMLDivElement | null>(null)
  const cb = useRef(onAway)
  cb.current = onAway
  useEffect(() => {
    const down = (e: PointerEvent): void => {
      if (ref.current && !ref.current.contains(e.target as Node)) cb.current()
    }
    window.addEventListener('pointerdown', down, true)
    return () => window.removeEventListener('pointerdown', down, true)
  }, [])
  return ref
}

/** A card's kind, as its chip names it; a click moves it on to the next. */
/** A screen that is played (a level with a character to steer): a game controller. */
function PlayedIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 8h10a4 4 0 0 1 3.9 4.8l-.8 3.6a2.3 2.3 0 0 1-4 1L14.5 15.5h-5L7.9 17.4a2.3 2.3 0 0 1-4-1l-.8-3.6A4 4 0 0 1 7 8Z" />
      <path d="M8 10.8v2.6M6.7 12.1h2.6M15.5 11.3v.01M17.3 12.9v.01" />
    </svg>
  )
}

/** A screen of the prototype in miniature: its pieces as blocks in the prototype's colours. */

function Mini({ screen, proto }: { screen: ProtoScreen; proto: Prototype }): React.JSX.Element {
  const [bg, surface, accent, text] = proto.palette
  return (
    <span className="flow-mini" style={{ background: screen.background ?? bg, aspectRatio: String(DEVICE_RATIO[proto.device]) }}>
      {screen.elements.map((e) => (
        <i
          key={e.id}
          style={{
            left: `${e.x}%`,
            top: `${e.y}%`,
            width: `${e.w}%`,
            height: `${e.h}%`,
            background: e.kind === 'text' || e.kind === 'counter' ? 'transparent' : e.role === 'cta' || e.kind === 'player' || e.kind === 'button' ? accent : surface,
            ...(e.kind === 'text' || e.kind === 'counter' ? { borderBottom: `2px solid ${text}`, opacity: 0.6 } : {}),
            ...(e.kind === 'player' ? { borderRadius: '30%' } : {})
          }}
        />
      ))}
    </span>
  )
}
