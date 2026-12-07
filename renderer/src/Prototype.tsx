import { useEffect, useMemo, useRef, useState } from 'react'
import { makeGame, resizeGame, settled, stepGame, type Game } from '../../shared/protoGame'
import { SaveButton, VersionsButton } from './Versions'
import { ASSET_DRAG, AssetsPanel, crisp } from './AssetLibrary'
import { FinishPanel } from './FinishPanel'
import { playAsset, playMusic, playSynth } from './sfx'
import { DEFAULT_SOUND, GAME_MOMENTS, type Asset, type AssetDraft, type AssetKind, type SoundOn } from '../../shared/assets'
import { applyProtoOps, finishingPass, gridOf, labelFont,DEVICE_RATIO, JOBS, normRot, type Job, protoSum, type ProtoVersions, DEVICES, type Device, type ElementKind, type Motion, type ProtoElement, type ProtoOp, type ProtoScreen, type Prototype, type Role, type SetUpResult } from '../../shared/prototype'

/**
 * A prototype beside the chat: screens that look like they work. Edit: drag, resize and retype elements, add screens,
 * link buttons to screens; Plotter drafts and changes it from the chat. Play: buttons click through, the player
 * moves with the arrow keys, counters tick, bars drain, things move. Paint: the screen as a finished-looking mockup,
 * with the user's image key, behind the outline.
 */

const api = window.plotter
const clean = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

const DEFAULT_ROLE: Record<ElementKind, Role> = { box: 'card', text: 'text', button: 'cta', image: 'card', player: 'cta', counter: 'text', bar: 'cta' }
/** When a piece's sound plays, in words. */
const SOUND_WHEN: Record<SoundOn, string> = { pickup: 'when it is collected', hurt: 'when it hurts', click: 'when it is clicked', win: 'when the level is won', lose: 'when the level is lost', jump: 'when the player jumps', appear: 'when its screen appears' }
const KIND_NAME: Record<ElementKind, string> = { box: 'Box', text: 'Text', button: 'Button', image: 'Picture', player: 'Player', counter: 'Counter', bar: 'Bar' }
const MOTION_NAME: Record<Motion, string> = { none: 'Still', pulse: 'Pulse', float: 'Float', spin: 'Spin', blink: 'Blink', shake: 'Shake', 'slide-in': 'Slide in', 'fade-in': 'Fade in', patrol: 'Patrol' }
/** Each motion's class while playing (named in full, so a sweep for unused styles finds them). */
const MOTION_CLASS: Record<Motion, string> = { none: '', pulse: 'pm-pulse', float: 'pm-float', spin: 'pm-spin', blink: 'pm-blink', shake: 'pm-shake', 'slide-in': 'pm-slide-in', 'fade-in': 'pm-fade-in', patrol: 'pm-patrol' }
const ROLE_NAME: Record<Role, string> = { hero: 'Hero', card: 'Card', cta: 'Main action', text: 'Text', muted: 'Muted', danger: 'Danger' }

/** An element's colours from the palette (bg, surface, accent, text, muted). */
function look(e: ProtoElement, pal: Prototype['palette']): React.CSSProperties {
  const [, surface, accent, text, muted] = pal
  const role = e.role ?? DEFAULT_ROLE[e.kind]
  if (e.kind === 'bar') return { background: `color-mix(in srgb, ${muted} 35%, transparent)` }
  if (role === 'cta') return { background: accent, color: '#fff' }
  if (role === 'hero') return { background: `color-mix(in srgb, ${accent} 16%, ${surface})`, color: text, fontWeight: 700 }
  if (role === 'card') return { background: surface, color: text, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${muted} 45%, transparent)` }
  if (role === 'danger') return { background: '#d9302c', color: '#fff' }
  if (role === 'muted') return { color: muted }
  return { color: text }
}

/** How many pickups a screen has (a counter of pickups shows "3 / 8"). */
const pickupsOf = (s: ProtoScreen): number => s.elements.filter((e) => e.job === 'pickup').length
/** A game job's name and the small mark that shows it on the element while editing. */
const JOB_NAME: Record<Job, string> = { solid: 'Solid: stood on, bumped into', pickup: 'Pickup: collected when touched', hazard: 'Hazard: hurts when touched', goal: 'Goal: touched to win' }
const JOB_MARK: Record<Job, string> = { solid: '▦', pickup: '●', hazard: '✕', goal: '⚑' }

/** What a drag holds: the element itself (move), a side or corner (hx, hy: −1, 0 or 1 from the centre), or the knob (turn). */
type Handle = 'move' | 'rotate' | { hx: -1 | 0 | 1; hy: -1 | 0 | 1 }
/** The element as it is while dragged (drawn at once, saved as one step when let go). */
type Live = { id: string; x: number; y: number; w: number; h: number; rot: number; turning?: boolean }
/** The eight handles: four corners (both sides at once) and four sides (one way only). */
const SIZE_HANDLES: [-1 | 0 | 1, -1 | 0 | 1][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]]
const CURSORS = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize']
/** A handle's resize cursor, turned with its element. */
const sizeCursor = (hx: number, hy: number, rot: number): string => CURSORS[((Math.round((Math.atan2(hy, hx) * 180) / Math.PI + rot) / 45) % 4 + 4) % 4]!

/**
 * Where a drag puts the element, worked out in pixels (the screen is rarely square) and given back in %:
 * moving keeps it on the screen; a side or corner stretches it in its own turned frame while the opposite side stays
 * put (Shift on a corner keeps its proportions); the knob turns it about its centre, snapping to 45° when close
 * (Shift: steps of 15°).
 */
function dragTo(el: ProtoElement, how: Handle, from: { x: number; y: number }, to: { x: number; y: number }, stage: DOMRect, shift: boolean): Live {
  const W = stage.width
  const H = stage.height
  const rot = el.rot ?? 0
  const at: Live = { id: el.id, x: el.x, y: el.y, w: el.w, h: el.h, rot }
  if (how === 'move') {
    const r = (n: number): number => Math.round(n * 10) / 10
    return { ...at, x: r(Math.max(0, Math.min(100 - el.w, el.x + ((to.x - from.x) / W) * 100))), y: r(Math.max(0, Math.min(100 - el.h, el.y + ((to.y - from.y) / H) * 100))) }
  }
  const cx = ((el.x + el.w / 2) / 100) * W
  const cy = ((el.y + el.h / 2) / 100) * H
  if (how === 'rotate') {
    let deg = (Math.atan2(to.y - stage.top - cy, to.x - stage.left - cx) * 180) / Math.PI + 90
    if (shift) deg = Math.round(deg / 15) * 15
    else if (Math.abs(deg - Math.round(deg / 45) * 45) < 4) deg = Math.round(deg / 45) * 45
    return { ...at, rot: normRot(deg), turning: true }
  }
  const t = (rot * Math.PI) / 180
  const cos = Math.cos(t)
  const sin = Math.sin(t)
  // the pointer's move in the element's own (turned) frame
  const dx = to.x - from.x
  const dy = to.y - from.y
  const lx = dx * cos + dy * sin
  const ly = -dx * sin + dy * cos
  const w0 = (el.w / 100) * W
  const h0 = (el.h / 100) * H
  const min = Math.min(W, H) * 0.02
  let w = Math.max(min, w0 + how.hx * lx)
  let h = Math.max(min, h0 + how.hy * ly)
  if (!how.hx) w = w0
  if (!how.hy) h = h0
  if (shift && how.hx && how.hy) {
    const k = Math.max(w / w0, h / h0)
    w = w0 * k
    h = h0 * k
  }
  // the opposite side stays where it was: the centre moves half the growth, along the turned axes
  const gx = (how.hx * (w - w0)) / 2
  const gy = (how.hy * (h - h0)) / 2
  let ncx = cx + gx * cos - gy * sin
  let ncy = cy + gx * sin + gy * cos
  if (!rot) {
    // upright: never past the screen's edges
    const l = Math.max(0, ncx - w / 2)
    const r = Math.min(W, ncx + w / 2)
    const tp = Math.max(0, ncy - h / 2)
    const b = Math.min(H, ncy + h / 2)
    w = r - l
    h = b - tp
    ncx = (l + r) / 2
    ncy = (tp + b) / 2
  }
  const pct = (n: number, of: number): number => Math.round((n / of) * 1000) / 10
  return { ...at, x: pct(ncx - w / 2, W), y: pct(ncy - h / 2, H), w: pct(w, W), h: pct(h, H) }
}

/** A label as drawn: a board written as rows is a grid of cells; any other keeps the lines it was written in. */
function Label({ label }: { label: string }): React.JSX.Element {
  const grid = gridOf(label)
  if (!grid) return <span className="pt-label">{label}</span>
  return (
    <span className="pt-grid" style={{ gridTemplateColumns: `repeat(${grid[0]!.length}, 1fr)`, gridTemplateRows: `repeat(${grid.length}, 1fr)` }}>
      {grid.flat().map((c, i) => (
        <span key={i}>{c}</span>
      ))}
    </span>
  )
}

/** One element as drawn, in edit and play alike. value: a counter's number now, or a health bar's level now. */
function Shape({ e, pal, value, playing, of }: { e: ProtoElement; pal: Prototype['palette']; value?: number; playing: boolean; of?: number }): React.JSX.Element {
  const inner =
    e.kind === 'bar' ? (
      <span className="pt-fill" style={{ width: `${value ?? e.fill ?? 100}%`, background: pal[2], ...(playing && e.drain === 'time' ? { animation: 'pt-drain 15s linear forwards' } : {}) }} />
    ) : e.image ? (
      <img src={e.image} alt="" draggable={false} onLoad={crisp} />
    ) : e.kind === 'counter' ? (
      <span className="pt-label">
        {e.label ? `${e.label} ` : ''}
        <b>
          {value ?? e.count?.from ?? 0}
          {e.count?.on === 'pickup' && of ? ` / ${(e.count.from ?? 0) + e.count.step * of}` : ''}
        </b>
      </span>
    ) : (
      <Label label={e.label} />
    )
  return (
    <span className={`pt-shape k-${e.kind} ${e.image ? 'pic' : ''}`} style={{ ...look(e, pal), fontSize: labelFont(e, e.kind === 'counter' ? 4 : 0) }}>
      {inner}
    </span>
  )
}

/** A picture of a screen's layout (for the image model to follow): its boxes in their colours, with their labels. */
function outlinePng(p: Prototype, s: ProtoScreen): string {
  const r = DEVICE_RATIO[p.device]
  const W = r >= 1 ? 768 : Math.round(768 * r)
  const H = r >= 1 ? Math.round(768 / r) : 768
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  g.fillStyle = s.background ?? p.palette[0]
  g.fillRect(0, 0, W, H)
  for (const e of s.elements) {
    const x = (e.x / 100) * W
    const y = (e.y / 100) * H
    const w = (e.w / 100) * W
    const h = (e.h / 100) * H
    const role = e.role ?? DEFAULT_ROLE[e.kind]
    g.save()
    if (e.rot) {
      g.translate(x + w / 2, y + h / 2)
      g.rotate((e.rot * Math.PI) / 180)
      g.translate(-(x + w / 2), -(y + h / 2))
    }
    g.fillStyle = role === 'cta' || e.kind === 'player' ? p.palette[2] : role === 'text' || role === 'muted' ? 'rgba(0,0,0,0)' : p.palette[1]
    g.fillRect(x, y, w, h)
    g.strokeStyle = p.palette[4]
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1)
    g.fillStyle = role === 'cta' ? '#fff' : p.palette[3]
    // a label written in lines (a board's rows) is drawn line under line
    const lines = e.kind === 'player' ? [e.label || 'player'] : e.label.split('\n')
    const size = Math.max(10, Math.min((h * 0.45) / Math.max(1, lines.length * 0.6), 40))
    g.font = `${size}px sans-serif`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    lines.forEach((l, i) => g.fillText(l, x + w / 2, y + h / 2 + (i - (lines.length - 1) / 2) * size * 1.15, w - 6))
    g.restore()
  }
  return c.toDataURL('image/png')
}

interface Step {
  label: string
  p: Prototype
}

/** A flow screen to open the prototype at (a card on the flow was opened); n tells one ask from the next. */
export interface ProtoFocus {
  flowId: string
  name: string
  kind: 'app' | 'game'
  n: number
}

export function PrototypePanel({ id, full, onFull, toast, onChange, focus }: { id: string; full: boolean; onFull: (on: boolean) => void; toast: (m: string) => void; onChange?: (p: Prototype) => void; focus?: ProtoFocus | null }): React.JSX.Element {
  const [p, setP] = useState<Prototype | null>(null)
  const [screenId, setScreenId] = useState<string | null>(null)
  const [sel, setSel] = useState<string | null>(null)
  const [mode, setMode] = useState<'edit' | 'play'>('edit')
  const [undo, setUndo] = useState<Step[]>([])
  const [redo, setRedo] = useState<Step[]>([])
  const [painting, setPainting] = useState<string | null>(null)
  const [lookOpen, setLookOpen] = useState(false)
  // an element being retyped in place (double-click)
  const [typing, setTyping] = useState<string | null>(null)
  const pRef = useRef<Prototype | null>(null)
  pRef.current = p
  // the Build panel keeps its steps and its update offer current with every change
  useEffect(() => void (p && onChange?.(p)), [p, onChange])
  // why it could not be opened (it is gone, or Plotter's back end is not answering), with a way to try again
  const [failed, setFailed] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let gone = false
    setFailed(null)
    void api.prototype.get(id).then(
      (x) => {
        if (gone) return
        if (!x) return setFailed('This prototype is gone.')
        setP(x)
        setScreenId(x.start)
        void api.prototype.versions(id).then((v) => !gone && setVersions(v))
      },
      (e: unknown) => !gone && setFailed(clean(e))
    )
    // Plotter changed it (or a painting finished): one more step to undo
    const off = api.prototype.onChanged((e) => {
      if (e.id !== id) return
      void api.prototype.get(id).then((x) => {
        const cur = pRef.current
        if (!x) return
        if (cur) setUndo((u) => [...u.slice(-49), { label: 'Plotter’s change', p: cur }])
        setRedo([])
        setP(x)
        setScreenId((s) => (x.screens.some((y) => y.id === s) ? s : x.start))
      })
    })
    return () => {
      gone = true
      off()
    }
  }, [id, attempt])

  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const persist = (next: Prototype): void => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => void api.prototype.save(next).catch((e) => toast(clean(e))), 300)
  }
  /** Writes what is on screen now (a change may still be waiting for its pause). */
  const flush = async (): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = null
    if (pRef.current) await api.prototype.save(pRef.current)
  }

  // ── saved versions: the work on screen is kept as it goes (nothing is lost), Save keeps it as a version to come back to ──
  const [versions, setVersions] = useState<ProtoVersions | null>(null)
  const [savingVersion, setSavingVersion] = useState(false)
  const sum = useMemo(() => (p ? protoSum(p) : ''), [p])
  const unsaved = !!p && sum !== versions?.head?.sum
  const saveVersion = async (): Promise<void> => {
    if (!unsaved || savingVersion) return
    setSavingVersion(true)
    try {
      await flush()
      setVersions(await api.prototype.saveVersion(id))
    } catch (e) {
      toast(clean(e))
    } finally {
      setSavingVersion(false)
    }
  }
  const goBack = async (n: number, name: string): Promise<void> => {
    const cur = pRef.current
    if (!cur) return
    try {
      await flush()
      const r = await api.prototype.restore(id, n)
      setUndo((u) => [...u.slice(-49), { label: `going back to ${name}`, p: cur }])
      setRedo([])
      setP(r.prototype)
      setVersions(r.versions)
      setSel(null)
      setScreenId((s) => (r.prototype.screens.some((x) => x.id === s) ? s : r.prototype.start))
    } catch (e) {
      toast(clean(e))
    }
  }
  // Ctrl+S saves a version, in Edit and Play alike
  useEffect(() => {
    const onSave = (e: KeyboardEvent): void => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        void saveVersion()
      }
    }
    window.addEventListener('keydown', onSave)
    return () => window.removeEventListener('keydown', onSave)
  })
  /** A change by hand: shown at once, saved after, one step to undo. */
  const change = (label: string, ops: ProtoOp[]): void => {
    const cur = pRef.current
    if (!cur) return
    try {
      const next = applyProtoOps(cur, ops)
      setUndo((u) => [...u.slice(-49), { label, p: cur }])
      setRedo([])
      setP(next)
      persist(next)
    } catch (e) {
      toast(clean(e))
    }
  }
  const back = (from: Step[], setFrom: (s: Step[]) => void, setTo: (f: (s: Step[]) => Step[]) => void): void => {
    const step = from[from.length - 1]
    const cur = pRef.current
    if (!step || !cur) return
    setFrom(from.slice(0, -1))
    setTo((s) => [...s, { label: step.label, p: cur }])
    setP(step.p)
    persist(step.p)
    setSel(null)
  }

  const screen = p?.screens.find((s) => s.id === screenId) ?? p?.screens[0]
  const selected = screen?.elements.find((e) => e.id === sel)
  // ── the asset library beside the screen, and Set up: pieces' settings read from what the user wrote they do ──
  const [assetsOpen, setAssetsOpen] = useState(false)
  // the tab the library opens at (the finishing pass opens it at pictures or sounds)
  const [assetsKind, setAssetsKind] = useState<AssetKind | undefined>(undefined)
  // the finishing pass: what still looks AI-made (one side panel at a time: it and the library take turns)
  const [finishOpen, setFinishOpen] = useState(false)
  const finish = useMemo(() => (p ? finishingPass(p, GAME_MOMENTS.map((m) => m.on)) : []), [p])
  const finishLeft = finish.reduce((n, g) => n + (g.id === 'sounds' ? (g.left ?? 0) : g.items.length), 0)
  const [settingUp, setSettingUp] = useState(false)
  // what the last Set up did, shown over the screen until put away
  const [setUpDone, setSetUpDone] = useState<Omit<SetUpResult, 'prototype'> | null>(null)
  const [sound, setSound] = useState(() => localStorage.getItem('plotter.proto.sound') !== 'off')
  const waitingPieces = p ? p.screens.flatMap((s) => s.elements.filter((e) => e.note?.trim() && e.note !== e.setUp)) : []
  const waiting = waitingPieces.length
  const setUp = async (): Promise<void> => {
    const cur = pRef.current
    if (!cur || settingUp) return
    setSettingUp(true)
    try {
      await flush()
      setSetUpDone(null)
      const r = await api.prototype.setUp(id)
      setUndo((u) => [...u.slice(-49), { label: 'Set up', p: cur }])
      setRedo([])
      setP(r.prototype)
      setSetUpDone({ done: r.done, unchanged: r.unchanged, said: r.said })
    } catch (e) {
      toast(clean(e))
    } finally {
      setSettingUp(false)
    }
  }
  /** A library asset onto the screen: a piece where it is dropped (with what it does), a picture as a piece or as the look
   *  of the piece it lands on, a sound onto a piece (at the moment that fits it), music behind the screen. */
  const placeAsset = async (given: Asset | AssetDraft, x: number, y: number, target?: ProtoElement): Promise<void> => {
    if (!screen) return
    // something the AI just made is kept once it is used
    let a: Asset
    try {
      a = 'draft' in given ? await api.assets.keep(given) : given
    } catch (e) {
      return toast(clean(e))
    }
    const near = (v: number, size: number): number => Math.max(0, Math.min(100 - size, v - size / 2))
    if (a.kind === 'piece' && a.piece?.length) {
      const first = a.piece[0]!
      const x0 = near(x, Number(first['w']) || 10)
      const y0 = near(y, Number(first['h']) || 10)
      const stamp = Date.now().toString(36)
      const els = a.piece.map((t, i) => {
        const { dx, dy, ...rest } = t
        return { ...rest, id: `e${stamp}${i}`, x: x0 + (Number(dx) || 0), y: y0 + (Number(dy) || 0), asset: a.id, ...(i === 0 && a.does ? { note: a.does, setUp: a.does } : {}) }
      })
      change(`Add ${a.name.toLowerCase()}`, [{ op: 'add', screen: screen.id, elements: els }])
      return setSel(`e${stamp}0`)
    }
    if (a.kind === 'music') {
      change('Music', [{ op: 'update_screen', screen: screen.id, music: a.id }])
      return toast(`${a.name} plays behind this screen`)
    }
    if (a.kind === 'picture') {
      const data = await api.assets.data(a.id)
      if (!data) return toast('That picture is missing from the library')
      if (target) return change('Picture', [{ op: 'update', screen: screen.id, id: target.id, image: data, asset: a.id }])
      const img = await new Promise<HTMLImageElement>((ok) => {
        const i = new Image()
        i.onload = () => ok(i)
        i.onerror = () => ok(i)
        i.src = data
      })
      const w = 16
      const h = Math.min(60, (w * (img.naturalHeight || 1)) / (img.naturalWidth || 1) * ratio)
      const id = `e${Date.now().toString(36)}`
      change(`Add ${a.name.toLowerCase()}`, [{ op: 'add', screen: screen.id, elements: [{ id, kind: 'image', label: a.name, image: data, asset: a.id, x: near(x, w), y: near(y, h), w, h, ...(a.does ? { note: a.does } : {}) }] }])
      return setSel(id)
    }
    if (!target) return toast('Drop a sound on a piece: it plays at one of its moments')
    const on: SoundOn = target.kind === 'button' ? 'click' : target.kind === 'player' ? 'jump' : target.job === 'pickup' ? 'pickup' : target.job === 'hazard' ? 'hurt' : target.job === 'goal' ? 'win' : 'appear'
    change('Sound', [{ op: 'update', screen: screen.id, id: target.id, sounds: [...(target.sounds ?? []).filter((s) => s.on !== on), { on, asset: a.id }] }])
    toast(`${a.name} plays ${SOUND_WHEN[on]}`)
  }
  const dropAsset = (ev: React.DragEvent<HTMLDivElement>): void => {
    const raw = ev.dataTransfer.getData(ASSET_DRAG)
    const stage = stageRef.current
    if (!raw || !stage || !screen) return
    ev.preventDefault()
    const r = stage.getBoundingClientRect()
    const onId = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('.proto-el')?.dataset['id']
    void placeAsset(JSON.parse(raw) as Asset | AssetDraft, ((ev.clientX - r.left) / r.width) * 100, ((ev.clientY - r.top) / r.height) * 100, screen.elements.find((e) => e.id === onId))
  }
  // a card opened on the flow: its screen here (made, blank, when the prototype has none for it yet)
  const loaded = !!p
  useEffect(() => {
    const cur = pRef.current
    if (!focus || !cur) return
    const hit = cur.screens.find((s) => s.flowId === focus.flowId) ?? cur.screens.find((s) => !s.flowId && s.name.toLowerCase() === focus.name.toLowerCase())
    setSel(null)
    if (hit) return setScreenId(hit.id)
    const sid = `s${Date.now().toString(36)}`
    change('Add screen', [{ op: 'add_screen', id: sid, name: focus.name, kind: focus.kind, flow: focus.flowId }])
    setScreenId(sid)
  }, [focus?.n, loaded])

  // edit keys: Delete removes the picked element, arrows nudge it, Ctrl+Z / Ctrl+Y
  useEffect(() => {
    if (mode !== 'edit') return
    const onKey = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') return void (e.preventDefault(), e.shiftKey ? back(redo, setRedo, setUndo) : back(undo, setUndo, setRedo))
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') return void (e.preventDefault(), back(redo, setRedo, setUndo))
      if (!selected || !screen) return
      if (e.key === 'Delete' || e.key === 'Backspace') return void (change('Delete', [{ op: 'remove', screen: screen.id, ids: [selected.id] }]), setSel(null))
      const d = e.shiftKey ? 5 : 1
      const move = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] }[e.key]
      if (move) {
        e.preventDefault()
        change('Move', [{ op: 'update', screen: screen.id, id: selected.id, x: selected.x + move[0]!, y: selected.y + move[1]! }])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  // ── dragging and resizing in edit mode (the element follows the pointer; one step when let go) ──
  const stageRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: string; how: Handle; sx: number; sy: number; el: ProtoElement } | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  const selAt = selected && (live?.id === selected.id ? live : { ...selected, rot: selected.rot ?? 0 })
  const down = (e: React.PointerEvent, el: ProtoElement, how: Handle): void => {
    if (mode !== 'edit' || !p) return
    e.stopPropagation()
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    setSel(el.id)
    drag.current = { id: el.id, how, sx: e.clientX, sy: e.clientY, el }
  }
  const moveP = (e: React.PointerEvent): void => {
    const d = drag.current
    const r = stageRef.current?.getBoundingClientRect()
    if (!d || !r) return
    if (d.how !== 'rotate' && Math.abs(e.clientX - d.sx) + Math.abs(e.clientY - d.sy) < 3 && !live) return
    setLive(dragTo(d.el, d.how, { x: d.sx, y: d.sy }, { x: e.clientX, y: e.clientY }, r, e.shiftKey))
  }
  const upP = (): void => {
    const d = drag.current
    drag.current = null
    if (!d || !live || !screen) return setLive(null)
    change(d.how === 'move' ? 'Move' : d.how === 'rotate' ? 'Turn' : 'Resize', [{ op: 'update', screen: screen.id, id: d.id, x: live.x, y: live.y, w: live.w, h: live.h, rot: live.rot }])
    setLive(null)
  }

  const addElement = (kind: ElementKind): void => {
    if (!screen) return
    const id = `e${Date.now().toString(36)}`
    const label = { box: 'Panel', text: 'Heading', button: 'Button', image: 'Picture', player: 'Player', counter: 'Score', bar: 'Health' }[kind]
    change(`Add ${KIND_NAME[kind].toLowerCase()}`, [{ op: 'add', screen: screen.id, elements: [{ id, kind, label, x: 35, y: 40, ...(kind === 'counter' ? { count: { from: 0, step: 1, every: 1000 } } : {}) }] }])
    setSel(id)
  }

  const paint = async (): Promise<void> => {
    if (!p || !screen || painting) return
    setPainting(screen.id)
    try {
      await api.prototype.paint(p.id, screen.id, outlinePng(p, screen))
    } catch (e) {
      toast(clean(e))
    } finally {
      setPainting(null)
    }
  }

  if (failed)
    return (
      <div className="proto proto-failed">
        <span>{failed}</span>
        <button className="btn small" onClick={() => setAttempt((n) => n + 1)}>
          Try again
        </button>
      </div>
    )
  if (!p || !screen) return <div className="proto" />
  const ratio = DEVICE_RATIO[p.device]
  const lastUndo = undo[undo.length - 1]
  const lastRedo = redo[redo.length - 1]
  const mock = screen.mock && screen.showMock !== false ? screen.mock.image : null

  return (
    <div className="proto">
      <div className="proto-head">
        <input key={p.title} className="proto-title" defaultValue={p.title} onBlur={(e) => e.target.value.trim() && e.target.value !== p.title && change('Rename', [{ op: 'settings', title: e.target.value }])} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} aria-label="Prototype name" />
        <span className="proto-mode" role="radiogroup" aria-label="Edit or play">
          <button role="radio" aria-checked={mode === 'edit'} className={mode === 'edit' ? 'on' : ''} onClick={() => setMode('edit')}>
            Edit
          </button>
          <button role="radio" aria-checked={mode === 'play'} className={mode === 'play' ? 'on play' : ''} onClick={() => (setMode('play'), setSel(null), setScreenId(p.start))} title="Play: buttons click through, the arrow keys move the player">
            ▶ Play
          </button>
        </span>
        <span className="proto-tools">
          <button className="icon-btn" disabled={!lastUndo} title={lastUndo ? `Undo ${lastUndo.label} (Ctrl+Z)` : 'Nothing to undo'} onClick={() => back(undo, setUndo, setRedo)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>
          </button>
          <button className="icon-btn" disabled={!lastRedo} title={lastRedo ? `Redo ${lastRedo.label} (Ctrl+Y)` : 'Nothing to redo'} onClick={() => back(redo, setRedo, setUndo)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>
          </button>
          <span className="proto-look-wrap">
            <button className="icon-btn" title="Look: device, colours, style" onClick={() => setLookOpen(!lookOpen)}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="8.5" /><circle cx="8.5" cy="10" r="1.2" /><circle cx="12" cy="7.5" r="1.2" /><circle cx="15.5" cy="10" r="1.2" /><path d="M12 20.5a2.5 2.5 0 0 1 0-5h2" /></svg>
            </button>
            {lookOpen && (
              <div className="pop proto-look">
                <label>
                  Device
                  <select value={p.device} onChange={(e) => change('Device', [{ op: 'settings', device: e.target.value as Device }])}>
                    {DEVICES.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
                <div className="proto-pal">
                  {p.palette.map((c, i) => (
                    <label key={i} title={['Background', 'Surfaces', 'Accent', 'Text', 'Muted'][i]}>
                      <input type="color" value={c} onChange={(e) => change('Colour', [{ op: 'settings', palette: p.palette.map((x, k) => (k === i ? e.target.value : x)) }])} />
                    </label>
                  ))}
                </div>
                <label>
                  Style
                  <input value={p.style} placeholder="cosy pixel art, soft greens" onChange={(e) => change('Style', [{ op: 'settings', style: e.target.value }])} />
                </label>
              </div>
            )}
          </span>
          <VersionsButton versions={versions} unsaved={unsaved} detail={(v) => `${v.screens} screen${v.screens === 1 ? '' : 's'} · ${v.elements} item${v.elements === 1 ? '' : 's'}`} onBack={(n, name) => void goBack(n, name)} onRename={(n, name) => void api.prototype.renameVersion(id, n, name).then(setVersions, (e: unknown) => toast(clean(e)))} />
          <SaveButton unsaved={unsaved} busy={savingVersion} onSave={() => void saveVersion()} />
          <button className="btn small proto-paint" disabled={!!painting} title="Paint this screen as a finished-looking mockup with your image model (billed to your key)" onClick={() => void paint()}>
            {painting === screen.id ? 'Painting…' : 'Paint'}
          </button>
          <button className="icon-btn" title={full ? 'Leave full screen' : 'Full screen'} onClick={() => onFull(!full)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">{full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}</svg>
          </button>
        </span>
      </div>

      <div className="proto-body">
        {finishOpen && !assetsOpen && mode === 'edit' && (
          <FinishPanel
            groups={finish}
            onClose={() => setFinishOpen(false)}
            onPick={(sid, id) => (setScreenId(sid), setSel(id))}
            onAssets={(k) => (setAssetsKind(k), setFinishOpen(false), setAssetsOpen(true))}
          />
        )}
        {assetsOpen && mode === 'edit' && <AssetsPanel key={assetsKind ?? 'any'} {...(assetsKind ? { startKind: assetsKind } : {})} proto={p} onClose={() => setAssetsOpen(false)} onPlace={(a) => void placeAsset(a, 50, 50, selected)} onSounds={(sounds, label) => change(label, [{ op: 'settings', sounds }])} toast={toast} />}

        <div className="proto-main">
          {mode === 'play' && (
            <div className="proto-add">
              <button className="kind-chip" disabled={screen.id === p.start} onClick={() => setScreenId(p.start)}>
                ↺ Start over
              </button>
              <button className="icon-btn" title={sound ? 'Sound on' : 'Sound off'} aria-pressed={sound} onClick={() => (localStorage.setItem('plotter.proto.sound', sound ? 'off' : 'on'), setSound(!sound))}>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
                  {sound ? <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" /> : <path d="m16 9.5 5 5M21 9.5l-5 5" />}
                </svg>
              </button>
              {screen.elements.some((e) => e.kind === 'player') && (
                <span className="proto-keys">{screen.elements.find((e) => e.kind === 'player')?.controls === 'topdown' ? '← ↑ → ↓ walk' : '← → run · Space or ↑ jump'}</span>
              )}
            </div>
          )}
          {mode === 'edit' && selected && <Inspector el={selected} screen={screen} p={p} onChange={(patch, label) => change(label, [{ op: 'update', screen: screen.id, id: selected.id, ...patch }])} onDelete={() => (change('Delete', [{ op: 'remove', screen: screen.id, ids: [selected.id] }]), setSel(null))} onDone={() => setSel(null)} />}
          {mode === 'edit' && !selected && (
            <div className="proto-add">
              <button className={`kind-chip ${assetsOpen ? 'on' : ''}`} title="Search the asset library and drag what you want onto the screen" onClick={() => (setAssetsKind(undefined), setFinishOpen(false), setAssetsOpen(!assetsOpen))}>
                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" style={{ verticalAlign: '-2px', marginRight: 4 }}>
                  <circle cx="11" cy="11" r="6.5" />
                  <path d="m16 16 4.5 4.5" />
                </svg>
                Assets
              </button>
              <button className={`kind-chip ${finishOpen ? 'on' : ''}`} title="What still looks made by AI before it ships" onClick={() => (setAssetsOpen(false), setFinishOpen(!finishOpen))}>
                {finishLeft ? `Finish · ${finishLeft}` : 'Finish ✓'}
              </button>
              {(Object.keys(KIND_NAME) as ElementKind[]).map((k) => (
                <button key={k} className="kind-chip" onClick={() => addElement(k)}>
                  + {KIND_NAME[k]}
                </button>
              ))}
              {screen.mock && (
                <button className={`kind-chip ${screen.showMock !== false ? 'on' : ''}`} onClick={() => change('Mockup', [{ op: 'update_screen', screen: screen.id, showMock: screen.showMock === false }])} title="Show the painted mockup behind the outline">
                  Mockup
                </button>
              )}
              {waiting > 0 && (
                <button className="btn small primary proto-setup" disabled={settingUp} title={`Set up ${waitingPieces.map((e) => e.label.trim() || KIND_NAME[e.kind]).join(', ')} to do what you wrote`} onClick={() => void setUp()}>
                  {settingUp ? 'Setting up…' : `Set up · ${waiting}`}
                </button>
              )}
            </div>
          )}
          <div className="proto-stage-wrap" onPointerDown={() => mode === 'edit' && setSel(null)}>
            {setUpDone && (
              <div className="proto-setup-done" role="status" onPointerDown={(ev) => ev.stopPropagation()}>
                <div className="proto-setup-head">
                  <span>{setUpDone.done.length ? `Set up ${setUpDone.done.length} piece${setUpDone.done.length === 1 ? '' : 's'}` : 'Nothing to change'}</span>
                  {setUpDone.unchanged > 0 && <span className="proto-setup-same">{setUpDone.unchanged} already did that</span>}
                  <button className="icon-btn" aria-label="Close" onClick={() => setSetUpDone(null)}>
                    ×
                  </button>
                </div>
                {setUpDone.done.map((d) => (
                  <div key={d} className="proto-setup-line">
                    {d}
                  </div>
                ))}
                {setUpDone.said && <div className="proto-setup-left">{setUpDone.said}</div>}
              </div>
            )}
            {mode === 'play' ? (
              <PlayStage p={p} screenId={screen.id} ratio={ratio} onGo={setScreenId} sound={sound} />
            ) : (
              <div ref={stageRef} className={`proto-stage ${mock ? 'mocked' : ''}`} style={{ aspectRatio: String(ratio), width: `min(100cqw, calc(100cqh * ${ratio}))`, background: screen.background ?? p.palette[0], ...(mock ? { backgroundImage: `url(${mock})` } : {}) }} onPointerMove={moveP} onPointerUp={upP} onDragOver={(ev) => ev.dataTransfer.types.includes(ASSET_DRAG) && (ev.preventDefault(), (ev.dataTransfer.dropEffect = 'copy'))} onDrop={dropAsset}>
                {screen.elements.map((e) => {
                  const at = live?.id === e.id ? live : e
                  return (
                    <div
                      key={e.id}
                      data-id={e.id}
                      className={`proto-el ${sel === e.id ? 'sel' : ''} ${typing === e.id ? 'typing' : ''} ${e.note?.trim() && e.note !== e.setUp ? 'pending' : ''}`}
                      style={{ left: `${at.x}%`, top: `${at.y}%`, width: `${at.w}%`, height: `${at.h}%`, ...(at.rot ? { rotate: `${at.rot}deg` } : {}) }}
                      onPointerDown={(ev) => down(ev, e, 'move')}
                      onDoubleClick={() => setTyping(e.id)}
                      title={e.link ? `Goes to ${p.screens.find((s) => s.id === e.link)?.name ?? '?'}` : undefined}
                    >
                      {typing === e.id ? (
                        <input
                          className="proto-el-edit"
                          autoFocus
                          defaultValue={e.label}
                          style={{ fontSize: labelFont(e) }}
                          onPointerDown={(ev) => ev.stopPropagation()}
                          onBlur={(ev) => (ev.target.value !== e.label && change('Retype', [{ op: 'update', screen: screen.id, id: e.id, label: ev.target.value }]), setTyping(null))}
                          onKeyDown={(ev) => (ev.key === 'Enter' || ev.key === 'Escape') && (ev.target as HTMLInputElement).blur()}
                        />
                      ) : (
                        <Shape e={e} pal={p.palette} playing={false} of={pickupsOf(screen)} />
                      )}
                      {screen.kind === 'game' && e.job && (
                        <span className={`proto-job j-${e.job}`} title={JOB_NAME[e.job]}>
                          {JOB_MARK[e.job]}
                        </span>
                      )}
                      {e.link && <span className="proto-link-dot" />}
                    </div>
                  )
                })}
                {/* picking an element never brings it forward (a big panel would cover what sits on it): its outline
                    and resize handle are drawn over everything instead, and the order stays as it is */}
                {selAt && (
                  <div className="proto-sel" style={{ left: `${selAt.x}%`, top: `${selAt.y}%`, width: `${selAt.w}%`, height: `${selAt.h}%`, ...(selAt.rot ? { rotate: `${selAt.rot}deg` } : {}) }}>
                    {SIZE_HANDLES.map(([hx, hy]) => (
                      <span key={`${hx}${hy}`} className={`proto-size ${hx && hy ? 'corner' : hx ? 'side' : 'end'}`} style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, cursor: sizeCursor(hx, hy, selAt.rot) }} onPointerDown={(ev) => selected && down(ev, selected, { hx, hy })} />
                    ))}
                    <span className="proto-rot" title="Drag to turn (Shift: steps of 15°) · double-click to set upright" onPointerDown={(ev) => selected && down(ev, selected, 'rotate')} onDoubleClick={() => selected && change('Turn', [{ op: 'update', screen: screen.id, id: selected.id, rot: 0 }])}>
                      {live?.id === selAt.id && live.turning && <b>{selAt.rot}°</b>}
                    </span>
                  </div>
                )}
              </div>
            )}
          </div>
          <ScreenNav p={p} at={screen.id} onGo={(sid) => (setScreenId(sid), setSel(null))} />
        </div>
      </div>
    </div>
  )
}

/** The picked element's settings: what it is, says, links to and how it moves. */
const markSvg = (d: React.ReactNode): React.JSX.Element => (
  <svg className="proto-mark" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
)
/** The marks that name the element's fields on the bar (the colour field shows its swatch instead). */
const FIELD_MARK = {
  kind: markSvg(
    <>
      <rect x="3.5" y="3.5" width="8" height="8" rx="1.5" />
      <circle cx="16.5" cy="16.5" r="4" />
    </>
  ),
  role: null,
  link: markSvg(<path d="M4 12h15M14 6.5l5.5 5.5-5.5 5.5" />),
  motion: markSvg(<path d="M3 12c2.5-5 5.5-5 8 0s5.5 5 8 0" />),
  job: markSvg(
    <>
      <circle cx="12" cy="12" r="8" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
  controls: markSvg(
    <>
      <rect x="2.5" y="7" width="19" height="10" rx="5" />
      <path d="M7.5 10v4M5.5 12h4" />
      <circle cx="16" cy="11" r=".8" />
      <circle cx="18" cy="13" r=".8" />
    </>
  ),
  counts: markSvg(<path d="M5 9h14M5 15h14M10 4 8 20M16 4l-2 16" />),
  drain: markSvg(<path d="M12 20s-7-4.4-7-9.5A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.5C19 15.6 12 20 12 20Z" />)
}

/**
 * The picked element's settings, in the bar over the screen (in place of the + row) so nothing covers the screen
 * itself; Done or a click on empty space brings the + row back.
 */
function Inspector({ el, screen, p, onChange, onDelete, onDone }: { el: ProtoElement; screen: ProtoScreen; p: Prototype; onChange: (patch: Record<string, unknown>, label: string) => void; onDelete: () => void; onDone: () => void }): React.JSX.Element {
  const pick = (): void => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => {
      const f = input.files?.[0]
      if (!f || f.size > 1_500_000) return
      const r = new FileReader()
      r.onload = () => onChange({ image: String(r.result) }, 'Picture')
      r.readAsDataURL(f)
    }
    input.click()
  }
  const tone = look(el, p.palette)
  const game = screen.kind === 'game'
  // each field is named by a small mark (its name on hover), so all of them fit on the bar's one row
  const select = (name: string, value: string, label: string, key: keyof typeof FIELD_MARK, options: [string, string][], patch: (v: string) => Record<string, unknown> = (v) => ({ [key]: v })): React.JSX.Element => (
    <label className="proto-field" title={name}>
      {key === 'role' ? <i className="proto-swatch" style={{ background: String(tone.background ?? tone.color ?? 'transparent') }} /> : FIELD_MARK[key]}
      <select aria-label={name} value={value} onChange={(e) => onChange(patch(e.target.value), label)}>
        {options.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  )
  const number = (name: string, value: number, patch: (n: number) => Record<string, unknown>, label: string): React.JSX.Element => (
    <label className="proto-field">
      <span>{name}</span>
      <input type="number" value={value} onChange={(e) => onChange(patch(Number(e.target.value)), label)} />
    </label>
  )
  return (
    <div className="proto-insp" onPointerDown={(e) => e.stopPropagation()}>
      <div className="proto-insp-fields" onWheel={(e) => e.deltaX === 0 && (e.currentTarget.scrollLeft += e.deltaY)}>
      <label className="proto-field proto-note" title="What it does, in your words: Set up reads it and sets the piece to match">
        <span className="proto-mark" aria-hidden="true">
          ✎
        </span>
        <input value={el.note ?? ''} placeholder="What it does, in your words" aria-label="What it does" onChange={(e) => onChange({ note: e.target.value }, 'What it does')} />
      </label>
      {el.sounds?.map((s) => (
        <span key={s.on} className="proto-field" title={`Plays ${SOUND_WHEN[s.on]}`}>
          ♪ {s.on}
          <button className="row-btn" title="Take this sound off" onClick={() => onChange({ sounds: (el.sounds ?? []).filter((x) => x.on !== s.on) }, 'Sound')}>
            ×
          </button>
        </span>
      ))}
      <input className="proto-field proto-insp-label" value={el.label} placeholder="Label" aria-label="Label" onChange={(e) => onChange({ label: e.target.value }, 'Retype')} />
      {select('Kind', el.kind, 'Kind', 'kind', (Object.keys(KIND_NAME) as ElementKind[]).map((k) => [k, KIND_NAME[k]]))}
      {select('Colour', el.role ?? DEFAULT_ROLE[el.kind], 'Colour', 'role', (Object.keys(ROLE_NAME) as Role[]).map((r) => [r, ROLE_NAME[r]]))}
      {game && el.kind === 'player' && select('Controls', el.controls ?? 'platformer', 'Controls', 'controls', [['platformer', 'Run and jump'], ['topdown', 'Walk (from above)']])}
      {game && el.kind !== 'player' && el.kind !== 'counter' && el.kind !== 'bar' && select('In the game', el.job ?? '', 'Game job', 'job', [['', 'Scenery'], ...JOBS.map((j): [string, string] => [j, JOB_NAME[j].split(':')[0]!])], (v) => ({ job: v || null }))}
      {select(game && el.kind === 'player' ? 'When it loses, goes to' : 'Goes to', el.link ?? '', 'Link', 'link', [['', game && el.kind === 'player' ? 'Starts over' : 'Nowhere'], ...p.screens.filter((s) => s.id !== screen.id).map((s): [string, string] => [s.id, s.name])])}
      {select('Moves', el.motion ?? 'none', 'Motion', 'motion', (Object.keys(MOTION_NAME) as Motion[]).map((m) => [m, MOTION_NAME[m]]))}
      {el.kind === 'counter' && (
        <>
          {select('Counts', el.count?.on ?? 'time', 'Counter', 'counts', [['time', 'Over time'], ['pickup', 'Pickups']], (v) => ({ count: { ...el.count, on: v === 'pickup' ? 'pickup' : undefined } }))}
          {number('From', el.count?.from ?? 0, (n) => ({ count: { ...el.count, from: n } }), 'Counter')}
          {number('Step', el.count?.step ?? 1, (n) => ({ count: { ...el.count, step: n } }), 'Counter')}
          {el.count?.on !== 'pickup' && number('Every ms', el.count?.every ?? 1000, (n) => ({ count: { ...el.count, every: n } }), 'Counter')}
        </>
      )}
      {el.kind === 'bar' && (
        <>
          {number('Full %', el.fill ?? 100, (n) => ({ fill: Math.max(0, Math.min(100, n)) }), 'Bar')}
          {select('Empties', el.drain ?? '', 'Bar', 'drain', [['', 'Never'], ['time', 'Over time'], ['hit', 'When hit (health)']], (v) => ({ drain: v || null }))}
        </>
      )}
      </div>
      <span className="proto-insp-acts">
        <button className="proto-icon-btn" title={el.image ? 'Change picture' : 'Add a picture'} onClick={pick}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m20.5 16-4.5-4.5L7 19.5" /></svg>
        </button>
        {el.image && (
          <button className="proto-icon-btn" title="Remove picture" onClick={() => onChange({ image: '' }, 'Picture')}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="m4 20 16-16" /></svg>
          </button>
        )}
        <button className="proto-icon-btn danger" title="Delete" onClick={onDelete}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4.5 7h15M10 11v6M14 11v6M6.5 7l1 12.5h9l1-12.5M9.5 7V4.5h5V7" /></svg>
        </button>
        <button className="proto-done" onClick={onDone}>
          Done
        </button>
      </span>
    </div>
  )
}

/**
 * Play: the screen as if it worked. Buttons go to their screens; counters tick (or count pickups); bars drain (or are
 * health); motions loop. A game screen with a player is played for real (shared/protoGame.ts): run and jump, solids to
 * stand on, pickups, hazards and a goal. Its loop draws with transforms only and sleeps when nothing moves and no key
 * is held.
 */
/**
 * The screen on show and the ways to the one before and after it (in the prototype's order): its screens are made and
 * named on the flow, and a card opened there opens its screen here.
 */
function ScreenNav({ p, at, onGo }: { p: Prototype; at: string; onGo: (id: string) => void }): React.JSX.Element {
  const i = Math.max(0, p.screens.findIndex((s) => s.id === at))
  const prev = p.screens[i - 1]
  const next = p.screens[i + 1]
  return (
    <div className="proto-nav">
      <button className="icon-btn" disabled={!prev} title={prev ? `Back to ${prev.name}` : 'This is the first screen'} onClick={() => prev && onGo(prev.id)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6" /></svg>
      </button>
      <span className="proto-nav-name">
        {p.screens[i]?.id === p.start && <i title="Where it starts">Start</i>}
        <b>{p.screens[i]?.name}</b>
        <small>
          {i + 1} / {p.screens.length}
        </small>
      </span>
      <button className="icon-btn" disabled={!next} title={next ? `On to ${next.name}` : 'This is the last screen'} onClick={() => next && onGo(next.id)}>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6" /></svg>
      </button>
    </div>
  )
}

function PlayStage({ p, screenId, ratio, onGo, sound }: { p: Prototype; screenId: string; ratio: number; onGo: (id: string) => void; sound: boolean }): React.JSX.Element {
  const screen = p.screens.find((s) => s.id === screenId) ?? p.screens[0]!
  // a piece's own sound at a moment; else the prototype's sound for that moment; else, for the game's own moments, a built-in one
  const soundOf = (e: ProtoElement | undefined, on: SoundOn): void => {
    if (!sound) return
    const own = e?.sounds?.find((x) => x.on === on)
    if (own) return playAsset(own.asset)
    const its = p.sounds?.[on]
    if (its) return playAsset(its)
    const fallback = DEFAULT_SOUND[on]
    if (fallback && on !== 'click') playSynth(fallback)
  }
  const soundRef = useRef(soundOf)
  soundRef.current = soundOf
  // the screen's music while it is on; pieces that sound when they appear
  useEffect(() => {
    playMusic(sound ? (screen.music ?? null) : null)
    if (sound) for (const e of screen.elements) if (e.sounds?.some((x) => x.on === 'appear')) soundRef.current(e, 'appear')
  }, [screen, sound])
  useEffect(() => () => playMusic(null), [])
  const [values, setValues] = useState<Record<string, number>>({})
  const [run, setRun] = useState(0)
  const [ended, setEnded] = useState<null | 'won' | 'lost'>(null)
  const [gone, setGone] = useState<Set<string>>(() => new Set())
  const stageRef = useRef<HTMLDivElement>(null)
  const nodes = useRef<Record<string, HTMLDivElement | null>>({})
  const mock = screen.mock && screen.showMock !== false ? screen.mock.image : null
  const player = screen.elements.find((e) => e.kind === 'player')
  // patrols on a played screen are moved by the game (so they collide where they are seen), not by the CSS loop
  const played = !!player
  const pickups = pickupsOf(screen)

  // counters that tick with time, only while this screen shows; the rest start where they start
  useEffect(() => {
    setValues({})
    setGone(new Set())
    setEnded(null)
    const timers = screen.elements
      .filter((e) => e.kind === 'counter' && e.count && e.count.step && e.count.on !== 'pickup')
      .map((e) => setInterval(() => setValues((v) => ({ ...v, [e.id]: (v[e.id] ?? e.count!.from) + e.count!.step })), e.count!.every))
    return () => timers.forEach(clearInterval)
  }, [screen, run])

  // the game: keys in, one step a frame, drawn by moving the player and patrols with transforms
  useEffect(() => {
    const stage = stageRef.current
    if (!player || !stage) return
    let g: Game | null = null
    let frame = 0
    let last = 0
    const held = new Set<string>()
    let jumped = false
    const draw = (game: Game): void => {
      const pl = game.player
      const n = nodes.current[pl.id]
      if (n) {
        n.style.translate = `${pl.x - pl.home.x}px ${pl.y - pl.home.y}px`
        n.classList.toggle('facing-left', pl.facing < 0)
        n.classList.toggle('hurt', pl.hurtFor > 0)
      }
      for (const b of game.bodies) if (b.patrol) nodes.current[b.id]?.style.setProperty('translate', `${b.dx}px 0px`)
    }
    const tick = (now: number): void => {
      frame = 0
      if (!g) return
      const dt = last ? (now - last) / 1000 : 1 / 60
      last = now
      const input = { left: held.has('left'), right: held.has('right'), up: held.has('up'), down: held.has('down'), jump: held.has('jump') || (g.controls === 'platformer' && held.has('up')), jumped }
      jumped = false
      for (const ev of stepGame(g, input, dt)) {
        if (ev.type === 'jump') soundRef.current(player, 'jump')
        else if (ev.type === 'pickup') {
          soundRef.current(screen.elements.find((e) => e.id === ev.id), 'pickup')
          setGone((s) => new Set(s).add(ev.id))
          const game = g
          setValues((v) => {
            const next = { ...v }
            for (const c of screen.elements) if (c.kind === 'counter' && c.count?.on === 'pickup') next[c.id] = c.count.from + c.count.step * game.picked
            return next
          })
        } else if (ev.type === 'hurt' && g.health !== null) {
          // the hazard's own sound, else the player's, else the built-in one
          const by = screen.elements.find((e) => e.id === ev.id)
          soundRef.current(by?.sounds?.some((x) => x.on === 'hurt') ? by : player, 'hurt')
          const h = g.health
          setValues((v) => ({ ...v, ...Object.fromEntries(screen.elements.filter((e) => e.kind === 'bar' && e.drain === 'hit').map((e) => [e.id, h])) }))
        } else if (ev.type === 'won' || ev.type === 'lost') {
          soundRef.current(player, ev.type === 'won' ? 'win' : 'lose')
          draw(g)
          if (ev.link) onGo(ev.link)
          else if (ev.type === 'lost') setRun((r) => r + 1)
          else setEnded('won')
          return
        }
      }
      draw(g)
      if (!settled(g) || held.size) wake()
      else last = 0
    }
    const wake = (): void => {
      if (!frame) frame = requestAnimationFrame(tick)
    }
    const start = (): void => {
      const r = stage.getBoundingClientRect()
      if (!r.width || !r.height) return
      if (g) resizeGame(g, r.width, r.height)
      else g = makeGame(screen, r.width, r.height)
      if (g) draw(g)
      wake()
    }
    const ro = new ResizeObserver(start)
    ro.observe(stage)
    const KEY: Record<string, string> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', a: 'left', d: 'right', w: 'up', s: 'down', ' ': 'jump', z: 'jump', x: 'jump' }
    const onKey = (e: KeyboardEvent): void => {
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.ctrlKey || e.metaKey || e.altKey) return
      const k = KEY[e.key.length === 1 ? e.key.toLowerCase() : e.key]
      if (!k) return
      e.preventDefault()
      if (e.type === 'keydown') {
        if (!e.repeat && (k === 'jump' || k === 'up')) jumped = true
        held.add(k)
        wake()
      } else held.delete(k)
    }
    const blur = (): void => held.clear()
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onKey)
    window.addEventListener('blur', blur)
    return () => {
      ro.disconnect()
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', blur)
      if (frame) cancelAnimationFrame(frame)
      frame = 0
      for (const n of Object.values(nodes.current)) n?.style.removeProperty('translate')
    }
  }, [screen, player, run, onGo])

  return (
    <div ref={stageRef} key={`${screen.id}-${run}`} className={`proto-stage playing ${mock ? 'mocked' : ''}`} style={{ aspectRatio: String(ratio), width: `min(100cqw, calc(100cqh * ${ratio}))`, background: screen.background ?? p.palette[0], ...(mock ? { backgroundImage: `url(${mock})` } : {}) }}>
      {screen.elements.map((e) => {
        // on a played screen the player and what has a job act in the game, not as buttons
        const clicks = !!e.link && !(played && (e.kind === 'player' || e.job))
        const motion = e.motion && !(played && e.motion === 'patrol' && e.job) ? MOTION_CLASS[e.motion] : ''
        return (
          <div
            key={e.id}
            ref={(n) => void (nodes.current[e.id] = n)}
            className={`proto-el ${motion} ${clicks ? 'linked' : ''} ${e.kind === 'player' ? 'player' : ''} ${gone.has(e.id) ? 'got' : ''}`}
            style={{ left: `${e.x}%`, top: `${e.y}%`, width: `${e.w}%`, height: `${e.h}%`, ...(e.rot ? { rotate: `${e.rot}deg` } : {}) }}
            onClick={() => (soundOf(e, 'click'), clicks && onGo(e.link!))}
          >
            <Shape e={e} pal={p.palette} playing value={values[e.id]} of={pickups} />
          </div>
        )
      })}
      {ended === 'won' && (
        <div className="proto-clear">
          <b>Cleared!</b>
          <button className="proto-done" onClick={() => setRun((r) => r + 1)}>
            Play again
          </button>
        </div>
      )}
    </div>
  )
}
