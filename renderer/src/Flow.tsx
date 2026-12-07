import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { applyFlowOps, CARD_H, CARD_W, deleteOps, flowSlots, flowSum, isScreen, layoutFlow, moveScreenOps, type Flow, type FlowVersions, type FlowScreen, type FlowOp, type FlowSlot } from '../../shared/flow'
import { SaveButton, VersionsButton } from './Versions'
import { useCamera, type Cam } from './diagram/camera'
import { trackDrag, useDiagramKeys } from './diagram/pointer'
import { focusAround, pickInBox } from './diagram/select'
import { placeLabels } from './diagram/labels'
import { EditCard, useFocusInPlace } from './diagram/cards'
import { ScreenThumb } from './protoShape'
import { ZoomCorner } from './diagram/controls'
import type { Prototype, ProtoScreen } from '../../shared/prototype'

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
  const view = useRef<HTMLDivElement>(null)
  // a screen or a way open in the small editing card (double-click; or just made, to name it)
  const [edit, setEdit] = useState<{ kind: 'screen' | 'way'; id: string } | null>(null)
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
  useDiagramKeys(view, {
    undo: () => back(undo, setUndo, setRedo),
    redo: () => back(redo, setRedo, setUndo),
    remove: () => {
      const cur = fRef.current
      const picked = sel.filter((id) => cur?.screens.some((s) => s.id === id))
      if (!cur || !picked.length) return false
      change(picked.length > 1 ? 'Delete screens' : 'Delete screen', deleteOps(cur, picked))
      setSel([])
      return true
    }
  })

  const lay = useMemo(() => (f ? layoutFlow(preview ?? f) : null), [f, preview])

  // the camera (the map spreads both ways: the wheel zooms round the pointer, a drag pans any way), written straight to
  // the canvas (and the dotted ground moving with it); the zoom readout follows
  const drawCam = (c: Cam): void => {
    if (canvas.current) canvas.current.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.k})`
    if (view.current) {
      view.current.style.backgroundPosition = `${c.x}px ${c.y}px`
      view.current.style.backgroundSize = `${18 * c.k}px ${18 * c.k}px`
    }
    setZoom(c.k)
  }
  const camera = useCamera(view, { wheel: 'zoom', axis: 'both', keepMiddle: 'x', min: ZOOM_MIN, max: ZOOM_MAX, ownWheel: '[data-dg-float]', draw: drawCam }, !!lay)
  const { toMap, edge } = camera
  /** Everything in view (the Fit button), or on opening: from its top, at full size when it fits, never under 60%. */
  const frame = (all: boolean): void => {
    const v = view.current
    const b = lay?.box
    if (!v || !b) return
    const w = b.w + PAD * 2 + BACK_REACH
    const h = b.h + PAD * 2
    const k = all ? clampK(Math.min(1, v.clientWidth / w, v.clientHeight / h)) : clampK(Math.max(0.6, Math.min(1, v.clientWidth / w)))
    camera.set({ k, x: v.clientWidth / 2 - (b.x + b.w / 2) * k, y: all ? v.clientHeight / 2 - (b.y + b.h / 2) * k : PAD - b.y * k })
  }
  const framed = useRef(false)
  useLayoutEffect(() => {
    if (!lay || framed.current) return
    framed.current = true
    frame(false)
  })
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
  const shiftOf = (l: (typeof shown.links)[number]): number => {
    const twins = shown.links.filter((x) => x.from === l.from && x.to === l.to)
    return (twins.indexOf(l) - (twins.length - 1) / 2) * 26
  }
  // a way back, a way that leads up the map (screens kept in their own places) or a way down that would pass behind
  // another card (it skips a row): drawn round the right side, never a line across the cards
  const roundSide = (l: (typeof shown.links)[number]): boolean => {
    const a = at(l.from)
    const b = at(l.to)
    if (lay.back.has(l.id) || b.y + CARD_H / 2 < a.y) return true
    return shown.screens.some((c) => {
      if (c.id === l.from || c.id === l.to) return false
      const p = at(c.id)
      if (p.y <= a.y || p.y >= b.y) return false
      const t = (p.y + CARD_H / 2 - (a.y + CARD_H)) / Math.max(1, b.y - (a.y + CARD_H))
      const x = a.x + (b.x - a.x) * Math.min(1, Math.max(0, t)) + CARD_W / 2 + shiftOf(l)
      return x > p.x - 8 && x < p.x + CARD_W + 8
    })
  }
  const drawn = shown.links.filter((l) => !lay.back.has(l.id) || l.id === peek)
  const sides = new Set(drawn.filter(roundSide).map((l) => l.id))
  // each way on as a curve with its label at the middle; a way back is drawn (round the right) only while pointed at
  const ways = drawn.map((l) => {
    const a = at(l.from)
    const b = at(l.to)
    const shift = shiftOf(l)
    if (sides.has(l.id)) {
      // several round the side from one card leave it apart and keep apart all the way (the longest outermost)
      const out_ = drawn.filter((x) => x.from === l.from && sides.has(x.id)).sort((x, y) => Math.abs(at(x.to).y - a.y) - Math.abs(at(y.to).y - a.y))
      const k = out_.indexOf(l)
      const reach = BACK_REACH + k * 22
      const x0 = a.x + CARD_W
      const y0 = a.y + CARD_H / 2 + (k - (out_.length - 1) / 2) * 12 + shift / 3
      const x3 = b.x + CARD_W
      const y3 = b.y + CARD_H / 2 - shift / 3
      // clear of every card between the two it joins
      const past = shown.screens.filter((c) => at(c.id).y > Math.min(a.y, b.y) - CARD_H && at(c.id).y < Math.max(a.y, b.y) + CARD_H).map((c) => at(c.id).x + CARD_W)
      const out = Math.max(x0, x3, ...past) + reach
      const round = (t: number): { x: number; y: number } => {
        const u = 1 - t
        return { x: u * u * u * x0 + 3 * u * u * t * out + 3 * u * t * t * out + t * t * t * (x3 + 6), y: u * u * u * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y3 + t * t * t * y3 }
      }
      return { l, back: lay.back.has(l.id), side: true, d: `M ${x0} ${y0} C ${out} ${y0}, ${out} ${y3}, ${x3 + 6} ${y3}`, mid: round(0.5), along: round }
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
  // labels never sit on each other or on a card (the shared placement: middle first, else along the way, else cut short)
  const pills = placeLabels(
    ways.flatMap((w) => (w.back ? [] : [{ id: w.l.id, text: w.l.action, along: w.along }])),
    { max: PILL_MAX, min: PILL_MIN },
    shown.screens.map((c) => ({ ...at(c.id), w: CARD_W, h: CARD_H }))
  )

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
    let slot: FlowSlot | null = null
    let rest: ReturnType<typeof setTimeout> | null = null
    // held on a way until the cards made room: only then does a drop put it in between (else it is placed where let go)
    let held = false
    // where on the card it was taken, so it stays under the pointer (also while the map scrolls at the edge)
    const grip = ((m) => ({ x: m.x - base.x, y: m.y - base.y }))(toMap(e.clientX, e.clientY))
    let px = e.clientX
    let py = e.clientY
    let last = { x: base.x, y: base.y }
    let moving = false
    const move = (ev: PointerEvent): void => {
      px = ev.clientX
      py = ev.clientY
      if (!moving) {
        moving = true
        dragBase.current = base
        setDragId(sid)
      }
      place()
      edge.follow(px, py, place)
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
      edge.stop()
      if (rest) clearTimeout(rest)
      // a click, not a drag: it is picked (in focus, its strip above it)
      if (!moving) return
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
    trackDrag(e, { slop: 5, move, end: up })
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
    edge.follow(cx, cy, () => aimLink(cx, cy))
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
    edge.stop()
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
      setEdit({ kind: 'screen', id })
    }
  }
  const nameOf = (sid: string): string => f.screens.find((x) => x.id === sid)?.name ?? sid
  // empty space: a drag pans the map, Ctrl+drag draws a box that picks what it touches, a click lets go of what is picked
  const onViewDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0 || (e.target as HTMLElement).closest(ON_ITEM)) return
    const boxing = e.ctrlKey || e.metaKey
    const start = toMap(e.clientX, e.clientY)
    const pan = camera.panner()
    trackDrag(e, {
      move: (ev) => {
        if (boxing) {
          const cx = ev.clientX
          const cy = ev.clientY
          const reach = (): void => ((p) => setBox({ x0: start.x, y0: start.y, x1: p.x, y1: p.y }))(toMap(cx, cy))
          reach()
          return edge.follow(cx, cy, reach)
        }
        view.current?.classList.add('panning')
        pan(ev.clientX - e.clientX, ev.clientY - e.clientY)
      },
      end: (ev, moved) => {
        edge.stop()
        view.current?.classList.remove('panning')
        if (!moved) return setSel([])
        if (!boxing) return
        setSel(pickInBox(Object.entries(layoutFlow(fRef.current ?? f).at), CARD_W, CARD_H, start, toMap(ev.clientX, ev.clientY)))
        setBox(null)
      }
    })
  }
  // what is picked is in focus: the ways touching it and the screens at their other ends stay clear, the rest fades
  const { touches, near } = focusAround(sel, shown.links)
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
      <div ref={view} className="flow-view" data-dg-view="" onPointerDown={onViewDown} onScroll={(e) => ((e.currentTarget.scrollTop = 0), (e.currentTarget.scrollLeft = 0))}>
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
                data-dg-item=""
                className={`flow-card k-${s.kind} ${sel.includes(s.id) ? 'sel' : near.has(s.id) ? 'near' : ''} ${dragId === s.id ? 'moving' : ''} ${(linking?.over === s.id && linking.from !== s.id) || peeked?.to === s.id ? 'target' : ''}`}
                style={{ transform: `translate(${p.x}px, ${p.y}px)`, width: CARD_W, height: CARD_H }}
                onPointerDown={(e) => startMove(e, s.id)}
                onDoubleClick={(e) => !(e.target as HTMLElement).closest('button, input, .flow-return, .flow-handle') && (mini && onOpen ? onOpen(s) : setEdit({ kind: 'screen', id: s.id }))}
                title={s.note || undefined}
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
                  <button className="flow-mini-open" title={`Open ${s.name} in Screens`} onClick={() => onOpen?.(s)}>
                    <ScreenThumb screen={mini} proto={proto!} />
                  </button>
                ) : (
                  <span className="flow-purpose-wrap">
                    <span className="flow-purpose" aria-hidden="true">
                      <PurposeIcon name={s.name} step={!isScreen(s)} />
                    </span>
                    {s.note && <p className="flow-note">{s.note}</p>}
                  </span>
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
          {sel.length === 1 &&
            !dragId &&
            !linking &&
            (() => {
              const s = f.screens.find((x) => x.id === sel[0])
              if (!s) return null
              const ps = minis.get(s.id)
              return (
                <CardStrip
                  key={s.id}
                  screen={s}
                  at={at(s.id)}
                  k={zoom}
                  naming={edit?.kind === 'screen' && edit.id === s.id}
                  onOpen={onOpen && isScreen(s) && ps ? () => onOpen(s) : undefined}
                  onRename={(name) => {
                    setEdit((e) => (e?.kind === 'screen' ? null : e))
                    if (name && name !== s.name && fRef.current?.screens.some((x) => x.id === s.id)) change('Rename screen', [{ op: 'update_screen', screen: s.id, name }])
                  }}
                  onScreen={() => change(isScreen(s) ? 'No screen' : 'Make it a screen', [{ op: 'update_screen', screen: s.id, kind: isScreen(s) ? 'step' : 'app' }])}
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
        <ZoomCorner k={zoom} onZoom={camera.zoomMiddle} onFit={() => frame(true)}>
          {f.screens.some((s) => s.nudge) && (
            <button className="fit" title="Put every card back where the automatic layout puts it" onClick={() => change('Arrange', [{ op: 'arrange' }])}>
              Arrange
            </button>
          )}
        </ZoomCorner>
      </div>
    </div>
  )
}

/**
 * The picked card's strip, just above it (keeping its size at any zoom): its name, typed into in place (a card just
 * made is named at once; Enter or leaving keeps it, Esc puts it back), Open in Screens, and whether it is a screen at
 * all (No screen: something that happens between screens, which the prototype makes no screen for).
 */
function CardStrip({ screen, at, k, naming, onOpen, onRename, onScreen }: { screen: FlowScreen; at: { x: number; y: number }; k: number; naming: boolean; onOpen?: (() => void) | undefined; onRename: (name: string) => void; onScreen: () => void }): React.JSX.Element {
  const field = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (naming) field.current?.focus({ preventScroll: true })
    if (naming) field.current?.select()
  }, [naming])
  return (
    <div className="flow-strip" data-dg-float="" style={{ transform: `translate(${at.x}px, ${at.y}px) scale(${1 / k}) translateY(-100%)` }} onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <input
        ref={field}
        key={screen.name}
        className="flow-strip-name"
        defaultValue={screen.name}
        aria-label="Name"
        onBlur={(e) => onRename(e.target.value.trim())}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key === 'Escape') {
            e.currentTarget.value = screen.name
            e.currentTarget.blur()
          }
          e.stopPropagation()
        }}
      />
      {onOpen && (
        <button className="flow-strip-btn" title="Open it in Screens" onClick={onOpen}>
          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M14 4h6v6M20 4l-8 8M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
          </svg>
          Open
        </button>
      )}
      <button className={`flow-strip-btn ${isScreen(screen) ? '' : 'on'}`} role="switch" aria-checked={!isScreen(screen)} title="Something that happens between screens (saving, a check): the prototype makes no screen for it" onClick={onScreen}>
        No screen
      </button>
    </div>
  )
}

/** What a card is for, from its name, as a line icon (help, settings, a level, home, winning…), so a card with no screen drawn yet still reads at a glance. */
const PURPOSES: [RegExp, React.ReactNode][] = [
  [/tutorial|hint|tip|learn|onboard/i, <path key="t" d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z" />],
  [/help|how to|guide|faq|rules|\?$/i, <><circle key="c" cx="12" cy="12" r="8.5" /><path key="q" d="M9.6 9.4a2.5 2.5 0 0 1 4.8 1c0 1.7-2.4 2.2-2.4 3.6M12 17v.01" /></>],
  [/setting|option|preference|config/i, <><circle key="c" cx="12" cy="12" r="3" /><path key="g" d="M12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8" /></>],
  [/pause/i, <path key="p" d="M9 5v14M15 5v14" />],
  [/win|victory|complete|clear|reward|result|score|star/i, <path key="w" d="M8 4h8v4a4 4 0 0 1-8 0V4ZM8 6H5a3 3 0 0 0 3 3M16 6h3a3 3 0 0 1-3 3M12 12v4M8.5 20h7M10 16h4l.5 4h-5z" />],
  [/lose|lost|game over|fail|try again|retry|dead/i, <path key="l" d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4.5h4.5" />],
  [/level|stage|puzzle|board|round|play|game|match|room/i, <><rect key="r" x="4" y="4" width="16" height="16" rx="2" /><path key="g" d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16" /></>],
  [/album|collection|postcard|gallery|photo|sticker|card/i, <><rect key="r" x="4" y="5" width="16" height="14" rx="2.5" /><path key="m" d="m5 17 5-5 4 4 2-2 3 3M15.5 9.5v.01" /></>],
  [/shop|store|buy|purchase|coin/i, <path key="s" d="M5 8h14l-1 12H6L5 8ZM9 8V6.5a3 3 0 0 1 6 0V8" />],
  [/map|world|select|choose|chapter/i, <path key="m" d="m3.5 6.5 5.5-2 6 2 5.5-2v13l-5.5 2-6-2-5.5 2v-13ZM9 4.5v13M15 6.5v13" />],
  [/story|intro|dialog|chat|talk|cutscene|message/i, <path key="d" d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" />],
  [/profile|account|sign|login|log in|player/i, <><circle key="c" cx="12" cy="8" r="3.5" /><path key="b" d="M5 20c.8-4 3.4-6 7-6s6.2 2 7 6" /></>],
  [/save|load|progress|sync/i, <path key="s" d="M5 4h11l3 3v12a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4ZM8 4v5h7V4M8 20v-6h8v6" />],
  [/home|title|menu|main|start|splash|welcome/i, <path key="h" d="M4 11 12 4l8 7M6 9.5V20h4.5v-5h3v5H18V9.5" />]
]

function PurposeIcon({ name, step }: { name: string; step: boolean }): React.JSX.Element {
  const hit = PURPOSES.find(([re]) => re.test(name))?.[1]
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      {hit ?? (step ? <path d="M12 3.5 20.5 12 12 20.5 3.5 12Z" /> : <rect x="6" y="3" width="12" height="18" rx="2.5" />)}
    </svg>
  )
}

/** The small card a way is edited in (a click on it, its label or its chip): what moves the user on, and a bin to remove it. */
function WayEdit({ action, from, to, at, above, k, onDone, onRemove }: { action: string; from: string; to: string; at: { x: number; y: number }; above: number; k: number; onDone: (action: string | null) => void; onRemove: () => void }): React.JSX.Element {
  const [text, setText] = useState(action === 'go on' ? '' : action)
  const first = useFocusInPlace()
  return (
    <EditCard at={at} above={above} k={k} className="way" onClose={(keep) => onDone(keep && text.trim() ? text.trim() : null)}>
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
    </EditCard>
  )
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
