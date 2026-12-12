import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useCamera, type Cam } from './diagram/camera'
import { trackDrag, useDiagramKeys } from './diagram/pointer'
import { focusAround, pickInBox } from './diagram/select'
import { ZoomRail } from './diagram/controls'
import { useRest } from './rest'
import { CellBar, Ring } from './viz'
import { RoleBot } from '@private/renderer/RoleBot'
import { RolesContext } from './roles'
import type { WorkflowTarget } from './sidePanes'
import { askerOf, MapperAvatar, PointGlyph, setPointed, usePointed } from './mapper'
import { canFollow, FollowButton, StepFaces } from './Follow'
import { useFollowRun, useProofRules } from './followRun'
import {
  applyOps,
  crossedOut,
  liveCopy,
  backEdges,
  copyOf,
  costLabel,
  edgePath,
  edgeTone,
  IDEA_KINDS,
  layoutCopy,
  nextMove,
  YOU,
  minutesLabel,
  NODE_H,
  NODE_KINDS,
  NODE_W,
  toCsv,
  toDrawio,
  toMarkdown,
  toMermaid,
  totals,
  type Placed,
  type Workflow,
  type WorkflowCopy,
  type WorkflowEdge,
  type WorkflowEdit,
  type WorkflowIdea,
  type WorkflowIdeaKind,
  type WorkflowMeasures,
  type WorkflowNode,
  type WorkflowNodeKind,
  type WorkflowOp,
  kindName,
  moveStepEdits,
  applyIdeaEdits,
  ideaAffects,
  ideaNet,
  fromOf,
  type MeasureField,
  previewMove,
  stepSlots,
  type StepSlot,
  type WorkflowSummary,
  type WorkflowStage,
  workflowStages,
  runStepId,
  liveRoutes,
  routeSpan,
  type StepCheck,
  PROOF_KINDS,
  SIGN_OFF_LABEL,
  proofKindOf,
  ruleFor,
  type ProofKind,
  type ProofRule,
  WAY_ACTS,
  WAY_PIECE_NAMES,
  type WayActs,
  type WayPiece,
  type WorkflowCheck
} from '../../shared/workflow'

/**
 * The workflow panel beside the chat: the diagram the Workflow mapper draws (and you edit), played live. New lines
 * grow out of their step and a step forms at the tip; the view follows what is changing, and zooms out to keep two
 * things in view when they appear together. You can rename, move, link, measure and add ideas by hand; every change
 * is saved as one numbered op, and the mapper is told only those changes with your next message.
 */

const api = window.plotter

/** A link's label as a pill (green for a yes-way, orange for a no-way), so it reads at a glance. */
const tagW = (t: string): number => Math.round(t.length * 6.7 + 18)

// ---------------------------------------------------------------- motion

/** how close a dragged step's middle must come to a line for it to light, and how long it rests there before the steps make room */
const MOVE_REACH = 90
const MOVE_REST_MS = 320
/** One step of a batch: its line grows, then the step forms at the tip. */
const WAVE_MS = 620
const GROW_MS = 420
const FORM_MS = 380

type Fresh = { nodes: Map<string, number>; edges: Map<string, number>; pulse: Map<string, number>; ghosts: { node: WorkflowNode; at: Placed; until: number }[] }
type Box = { x1: number; y1: number; x2: number; y2: number }

const boxOf = (pts: Placed[]): Box | null =>
  pts.length ? { x1: Math.min(...pts.map((p) => p.x)), y1: Math.min(...pts.map((p) => p.y)), x2: Math.max(...pts.map((p) => p.x + NODE_W)), y2: Math.max(...pts.map((p) => p.y + NODE_H)) } : null

/** The step card's width (plotter.css .wf-inspector): a step shown beside it is kept clear of it. */
const CARD_W = 272
/** How far the zoom bar (and a pinch) can go. */
const ZOOM_MIN = 0.3
const ZOOM_MAX = 2
/** Steps are read at this size or larger unless the user zooms out (or asks for Fit all). */
const READABLE = 0.8
function fitCam(b: Box, vw: number, vh: number, pad = 70, max = 1.1, min = 0.28): Cam {
  const fit = Math.min(max, (vw - pad * 2) / Math.max(1, b.x2 - b.x1), (vh - pad * 2) / Math.max(1, b.y2 - b.y1))
  const k = Math.max(min, fit)
  // too big to show whole at a readable size: its top, where it starts (the rest is a scroll away)
  const y = fit < min && (b.y2 - b.y1) * k > vh - pad * 2 ? pad - b.y1 * k : vh / 2 - ((b.y1 + b.y2) / 2) * k
  return { k, x: vw / 2 - ((b.x1 + b.x2) / 2) * k, y }
}

const fid = (): string => `u${Math.random().toString(36).slice(2, 7)}`

// ---------------------------------------------------------------- files

function save(name: string, blob: Blob): void {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name.replace(/[\\/:*?"<>|]/g, '_')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1500)
}

const xml = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

function wrap(s: string, max: number): string[] {
  const words = s.split(/\s+/)
  const lines: string[] = []
  let line = ''
  for (const w of words) {
    if ((line + ' ' + w).trim().length > max && line) {
      lines.push(line)
      line = w
    } else line = (line + ' ' + w).trim()
  }
  if (line) lines.push(line)
  return lines.slice(0, 2).map((l, i, a) => (i === 1 && a.length === 2 && lines.length > 2 ? `${l}…` : l))
}

const KIND_FILL: Record<WorkflowNodeKind, [string, string]> = {
  start: ['#ebfbee', '#2f9e44'],
  end: ['#fff6db', '#f59f00'],
  step: ['#ffffff', '#adb5bd'],
  manual: ['#fff9db', '#f08c00'],
  decision: ['#fff4e6', '#e8590c'],
  wait: ['#f1f3f5', '#868e96']
}

/** The step marks' colours in the picture (as in the panel). */
const MARK_FILL: Record<WorkflowNodeKind, string> = { start: '#2f9e44', end: '#ffc61a', step: '#5c636c', manual: '#f08c00', decision: '#e8590c', wait: '#ffffff' }

function badgeText(m?: WorkflowMeasures): string {
  if (!m) return ''
  return [m.minutes !== undefined ? `⏱ ${minutesLabel(m.minutes)}` : '', m.cost !== undefined ? costLabel(m.cost) : '', m.quality ? `★${m.quality}` : '', m.repeats && m.repeats > 1 ? `×${m.repeats}` : ''].filter(Boolean).join('  ')
}

/** The copy as a picture (SVG), drawn like the panel shows it, light. */
export function workflowSvg(wf: Workflow, c: WorkflowCopy): string {
  const at = layoutCopy(c)
  const b = boxOf([...at.values()]) ?? { x1: 0, y1: 0, x2: NODE_W, y2: NODE_H }
  const pad = 40
  const head = 56
  const back = backEdges(c)
  const x0 = b.x1 - pad
  const y0 = b.y1 - pad - 60 - head
  // room on the right for back-and-forth arcs and their labels, and for the title
  const title = `${wf.title} — ${c.name}`
  const w = Math.max(b.x2 - b.x1 + pad * 2 + (back.size ? 110 : 0), title.length * 10 + pad * 2)
  const h = b.y2 - b.y1 + pad * 2 + 60 + head
  const edges = c.edges
    .map((e) => {
      const a = at.get(e.from)
      const z = at.get(e.to)
      if (!a || !z) return ''
      const isBack = back.has(e.id) || z.y <= a.y
      const p = edgePath(a, z, isBack)
      return `<path d="${p.d}" fill="none" stroke="${isBack ? '#f08c00' : '#868e96'}" stroke-width="1.8" ${isBack ? 'stroke-dasharray="6 5"' : ''}/><polygon points="${p.tip}" fill="${isBack ? '#f08c00' : '#868e96'}"/>${e.label ? (() => {
        const tone = edgeTone(e.label) || (isBack ? 'no' : '')
        const [fill, line, ink] = tone === 'yes' ? ['#ebfbee', '#2f9e44', '#2b8a3e'] : tone === 'no' ? ['#fff4e6', '#f08c00', '#d9480f'] : ['#ffffff', '#ced4da', '#343a40']
        const w = tagW(e.label)
        const x = p.mid.x + (isBack ? 6 : 8)
        return `<rect x="${x}" y="${p.mid.y - 10}" width="${w}" height="20" rx="10" fill="${fill}" stroke="${line}" stroke-width="1.2"/><text x="${x + w / 2}" y="${p.mid.y + 4}" text-anchor="middle" font-size="12" font-weight="600" fill="${ink}">${xml(e.label)}</text>`
      })() : ''}`
    })
    .join('')
  const nums = stepNumbers(at, c)
  const t = totals(c)
  const nodes = c.nodes
    .map((n) => {
      const p = at.get(n.id)!
      const [fill, stroke] = KIND_FILL[n.kind] ?? KIND_FILL.step
      const goal = n.kind === 'end'
      const round = n.kind === 'start' || goal
      const cy = NODE_H / 2
      // the step's mark, as in the panel
      const markFill = MARK_FILL[n.kind] ?? MARK_FILL.step
      const mark =
        n.kind === 'decision'
          ? `<rect x="14" y="${cy - 11}" width="22" height="22" rx="6" fill="${markFill}" transform="rotate(45 25 ${cy})"/>`
          : n.kind === 'wait'
            ? `<circle cx="25" cy="${cy}" r="12" fill="#ffffff" stroke="#868e96" stroke-width="2" stroke-dasharray="3 2.5"/>`
            : `<circle cx="25" cy="${cy}" r="13" fill="${markFill}"/>`
      const glyph =
        n.kind === 'start'
          ? `<path d="M21.5 ${cy - 6} v12 l9.5 -6 Z" fill="#ffffff"/>`
          : goal
            ? `<g transform="translate(18 ${cy - 7}) scale(0.58)" fill="none" stroke="#5c3d00" stroke-width="2.4" stroke-linecap="round"><path d="M7.5 4.5h9v4a4.5 4.5 0 0 1-9 0Z"/><path d="M7.5 6H5a2.5 2.5 0 0 0 3 3.2M16.5 6H19a2.5 2.5 0 0 1-3 3.2M12 13v3.5M8.5 20h7"/></g>`
            : `<text x="25" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${n.kind === 'wait' ? '#868e96' : '#ffffff'}">${nums.get(n.id) ?? ''}</text>`
      const over = stepOverline(n).toUpperCase()
      const lines = wrap(n.label, 20).slice(0, 2)
      const m: WorkflowMeasures | undefined = goal ? (t.measured ? { minutes: t.minutes, cost: t.cost, ...(t.quality ? { quality: t.quality } : {}) } : undefined) : n.measures
      const badge = badgeText(m && { ...m, quality: undefined })
      const q = m?.quality ? Math.round(m.quality) : 0
      const hasBadge = !!badge || q > 0
      const tall = (over ? 13 : 0) + lines.length * 16 + (hasBadge ? 16 : 0)
      let y = cy - tall / 2 + 11
      const parts: string[] = []
      if (over) {
        parts.push(`<text x="46" y="${y - 1}" font-size="9.5" font-weight="600" letter-spacing=".4" fill="${goal ? '#a86b00' : '#868e96'}">${xml(over.slice(0, 26))}</text>`)
        y += 13
      }
      for (const l of lines) {
        parts.push(`<text x="46" y="${y}" font-size="13" font-weight="${goal ? 700 : 600}" fill="#212529">${xml(l)}</text>`)
        y += 16
      }
      if (hasBadge)
        parts.push(
          `<text x="46" y="${y}" font-size="10.5" fill="#495057">${xml(badge)}${q ? `<tspan dx="${badge ? 6 : 0}" fill="${q <= 2 ? '#d9302c' : '#f59f00'}">★</tspan><tspan>${m?.quality}</tspan>` : ''}</text>`
        )
      const ring = goal ? `<rect x="-4" y="-4" width="${NODE_W + 8}" height="${NODE_H + 8}" rx="${NODE_H / 2 + 4}" fill="none" stroke="#f59f00" stroke-opacity=".22" stroke-width="4"/>` : ''
      return `<g transform="translate(${p.x},${p.y})">${ring}<rect width="${NODE_W}" height="${NODE_H}" rx="${round ? NODE_H / 2 : 14}" fill="${fill}" stroke="${stroke}" stroke-width="${goal ? 2 : 1.6}" ${n.kind === 'wait' ? 'stroke-dasharray="6 4"' : ''}/>${mark}${glyph}${parts.join('')}</g>`
    })
    .join('')
  const sum = `${t.steps} steps · ${minutesLabel(t.minutes)} · ${costLabel(t.cost)}${t.quality ? ` · quality ${t.quality}` : ''}`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0} ${y0} ${w} ${h}" width="${w}" height="${h}" font-family="Segoe UI, Malgun Gothic, system-ui, sans-serif"><rect x="${x0}" y="${y0}" width="${w}" height="${h}" fill="#ffffff"/><text x="${x0 + pad}" y="${y0 + 34}" font-size="18" font-weight="600" fill="#212529">${xml(title)}</text><text x="${x0 + pad}" y="${y0 + 56}" font-size="12" fill="#868e96">${xml(sum)}</text>${edges}${nodes}</svg>`
}

async function savePng(name: string, svg: string): Promise<void> {
  const img = new Image()
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  const canvas = document.createElement('canvas')
  canvas.width = img.width * 2
  canvas.height = img.height * 2
  const g = canvas.getContext('2d')!
  g.scale(2, 2)
  g.drawImage(img, 0, 0)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'))
  if (blob) save(name, blob)
}

export type WorkflowFormat = 'png' | 'svg' | 'json' | 'csv' | 'md' | 'mmd' | 'drawio'
export const WORKFLOW_FORMATS: { format: WorkflowFormat; label: string; desc: string }[] = [
  { format: 'png', label: 'Picture (PNG)', desc: 'For slides and documents' },
  { format: 'svg', label: 'Picture (SVG)', desc: 'Sharp at any size' },
  { format: 'json', label: 'Plotter file (.json)', desc: 'Everything, to open in Plotter again' },
  { format: 'csv', label: 'Steps table (.csv)', desc: 'For Excel and Sheets' },
  { format: 'md', label: 'Steps table (.md)', desc: 'For notes and docs' },
  { format: 'mmd', label: 'Mermaid (.mmd)', desc: 'For diagram tools that read Mermaid' },
  { format: 'drawio', label: 'draw.io (.drawio)', desc: 'To edit in diagrams.net' }
]

export async function downloadWorkflow(wf: Workflow, c: WorkflowCopy, format: WorkflowFormat): Promise<void> {
  const base = wf.copies.length > 1 ? `${wf.title} - ${c.name}` : wf.title
  const text = (t: string, type = 'text/plain'): Blob => new Blob([t], { type: `${type};charset=utf-8` })
  if (format === 'svg') return save(`${base}.svg`, text(workflowSvg(wf, c), 'image/svg+xml'))
  if (format === 'png') return savePng(`${base}.png`, workflowSvg(wf, c))
  if (format === 'json') {
    const { log: _log, chatId: _c, ...rest } = wf
    return save(`${wf.title}.plotter-workflow.json`, text(JSON.stringify({ plotterWorkflow: 1, ...rest }, null, 2), 'application/json'))
  }
  if (format === 'csv') return save(`${base}.csv`, new Blob(['﻿', toCsv(c)], { type: 'text/csv;charset=utf-8' }))
  if (format === 'md') return save(`${base}.md`, text(toMarkdown(wf, c), 'text/markdown'))
  if (format === 'mmd') return save(`${base}.mmd`, text(toMermaid(c)))
  return save(`${base}.drawio`, text(toDrawio(wf, c), 'application/xml'))
}

// ---------------------------------------------------------------- the steps' look

/** The word over a step's name: its kind (plain steps need none), then who and with what. */
export function stepOverline(n: WorkflowNode): string {
  const kind = n.kind === 'start' ? 'Start' : n.kind === 'end' ? 'Goal' : n.kind === 'step' ? '' : kindName(n.kind)
  return [kind, n.who, n.tool].filter(Boolean).join(' · ')
}

/** The middle steps numbered in the order they are done (top to bottom, then left to right). */
function stepNumbers(layout: Map<string, Placed>, c: WorkflowCopy): Map<string, number> {
  const mid = c.nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end' && layout.has(n.id))
  mid.sort((a, b) => layout.get(a.id)!.rank - layout.get(b.id)!.rank || layout.get(a.id)!.x - layout.get(b.id)!.x)
  return new Map(mid.map((n, i) => [n.id, i + 1]))
}

/** A step's round mark: its number, a play sign at the start, a trophy at the goal. */
function StepMark({ n, num }: { n: WorkflowNode; num?: number }): React.JSX.Element {
  const p = { viewBox: '0 0 24 24', width: 14, height: 14, fill: 'none', stroke: 'currentColor', strokeWidth: 1.9, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true }
  if (n.kind === 'start')
    return (
      <span className="wf-mark">
        <svg {...p}>
          <path d="M8.5 6v12l9.5-6Z" fill="currentColor" />
        </svg>
      </span>
    )
  if (n.kind === 'end')
    return (
      <span className="wf-mark">
        <svg {...p}>
          <path d="M7.5 4.5h9v4a4.5 4.5 0 0 1-9 0Z" fill="currentColor" fillOpacity=".25" />
          <path d="M7.5 6H5a2.5 2.5 0 0 0 3 3.2M16.5 6H19a2.5 2.5 0 0 1-3 3.2M12 13v3.5M8.5 20h7M10 16.5h4" />
        </svg>
      </span>
    )
  return (
    <span className="wf-mark">
      <b>{num ?? ''}</b>
    </span>
  )
}

/** Where a step's number came from, in words (its tooltip). */
function originWords(m: WorkflowMeasures, f: MeasureField): string {
  const from = fromOf(m, f)
  if (from === 'yours') return 'yours'
  if (from === 'web') return `from the web (${m.sources?.find((x) => x.field === f)?.title ?? 'a web page'})`
  return 'an estimate'
}

/** A small globe after a number found on the web. */
function OriginMark({ m, f }: { m: WorkflowMeasures; f: MeasureField }): React.JSX.Element | null {
  if (fromOf(m, f) !== 'web') return null
  return (
    <svg className="wf-o-web" viewBox="0 0 24 24" width="10" height="10" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M3 12h18M12 3c2.6 2.5 3.8 5.5 3.8 9s-1.2 6.5-3.8 9M12 3C9.4 5.5 8.2 8.5 8.2 12s1.2 6.5 3.8 9" />
    </svg>
  )
}

/** On the step card, beside a number: where it came from (a web source is a link to the page). */
function OriginTag({ m, f }: { m: WorkflowMeasures; f: MeasureField }): React.JSX.Element | null {
  if (m[f] === undefined) return null
  const from = fromOf(m, f)
  const src = from === 'web' ? m.sources?.find((x) => x.field === f) : undefined
  if (src)
    return (
      <a className="wf-o-tag web" href={src.url} target="_blank" rel="noreferrer" title={`From ${src.title}`}>
        web ↗
      </a>
    )
  return <span className={`wf-o-tag ${from}`}>{from === 'yours' ? 'yours' : 'estimate'}</span>
}

/** What an idea would change, in a few words (→ 40m → $15 → ★4). */
function ideaEffect(i: WorkflowIdea): string {
  const e = i.effect
  if (!e) return ''
  return [e.minutes !== undefined ? `→ ${minutesLabel(e.minutes)}` : '', e.cost !== undefined ? `→ ${costLabel(e.cost)}` : '', e.quality ? `→ ★${e.quality}` : ''].filter(Boolean).join(' ')
}

/**
 * What an idea would gain or cost, as small chips: time and cost over one whole run (its knock-on steps and repeats
 * counted; green when it saves, amber when it adds) and the quality of its step, before and after.
 */
function IdeaGains({ copy, nodeId, idea }: { copy: WorkflowCopy; nodeId: string; idea: WorkflowIdea }): React.JSX.Element | null {
  const net = ideaNet(copy, nodeId, idea)
  const before = copy.nodes.find((n) => n.id === nodeId)?.measures?.quality
  const after = idea.effect?.quality
  const chips: React.JSX.Element[] = []
  const round = (n: number): number => Math.round(n * 100) / 100
  if (round(net.minutes))
    chips.push(
      <span key="t" className={`wf-gain ${net.minutes < 0 ? 'save' : 'add'}`} title={`${net.minutes < 0 ? 'Saves' : 'Adds'} ${minutesLabel(Math.abs(net.minutes))} of work per run`}>
        ⏱ {net.minutes < 0 ? '−' : '+'}
        {minutesLabel(Math.abs(net.minutes))}
      </span>
    )
  if (round(net.cost))
    chips.push(
      <span key="c" className={`wf-gain ${net.cost < 0 ? 'save' : 'add'}`} title={`${net.cost < 0 ? 'Saves' : 'Adds'} ${costLabel(Math.abs(net.cost))} per run`}>
        {net.cost < 0 ? '−' : '+'}
        {costLabel(Math.abs(net.cost))}
      </span>
    )
  if (after && after !== before)
    chips.push(
      <span key="q" className={`wf-gain ${after > (before ?? 0) ? 'save' : 'add'}`} title={`Quality (how good the result is, 1 to 5): ${before ?? '–'} → ${after}`}>
        ★ {before ?? '–'}→{after}
      </span>
    )
  return chips.length ? <span className="wf-gains">{chips}</span> : null
}

/** A small speech bubble: asked in the chat. */
function ChatGlyph(): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12Z" />
    </svg>
  )
}

/** A small lightbulb: ideas to improve a step. */
function Bulb({ size = 13 }: { size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18h6M10 21h4" />
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3Z" fill="currentColor" fillOpacity=".25" />
    </svg>
  )
}

/**
 * Beside the diagram: the steps that have ideas to improve them, in the order they are done, each with its ideas'
 * names (no more: the step's card has the rest). A click moves the diagram to that step and marks it. It folds
 * away to a thin strip (the lightbulb and the count) to give the diagram room, and stays folded until opened again.
 */
/** Which version a copy is: the first is the Original (what the user does now), the rest Plan 1, Plan 2… in order. */
function PlanTag({ wf, id }: { wf: Workflow; id: string }): React.JSX.Element {
  const i = wf.copies.findIndex((x) => x.id === id)
  return <span className={`wf-plan-tag ${i > 0 ? 'plan' : ''}`}>{i > 0 ? `Plan ${i}` : 'Original'}</span>
}

/**
 * The versions of a workflow, opened from the picker above the diagram: the Original, then each plan, each with its
 * whole name, what it is about, its totals over one run and (a plan) what it changes against the Original, so two
 * plans with like names still read apart. Then: a new plan from the one on show, and Compare.
 */
function PlanMenu({ wf, current, onPick, onRename, onNew, onCompare, onDownload, fromName }: { wf: Workflow; current: string; onPick: (id: string) => void; onRename: (c: WorkflowCopy) => void; onNew: () => void; onCompare: () => void; onDownload: () => void; fromName: string }): React.JSX.Element {
  const base = totals(wf.copies[0]!)
  const delta = (d: number, label: (n: number) => string, unit: string): React.JSX.Element | null =>
    Math.abs(d) < (unit === 'm' ? 0.5 : 0.005) ? null : <span className={`wf-gain ${d < 0 ? 'save' : 'add'}`}>{`${d < 0 ? '−' : '+'}${label(Math.abs(d))}`}</span>
  return (
    <div className="pop wf-plan-menu" role="menu" onClick={(e) => e.stopPropagation()}>
      <div className="pop-title">Your workflow and its plans</div>
      {wf.copies.map((x, i) => {
        const t = totals(x)
        return (
          <div key={x.id} className={`wf-plan-row ${x.id === current ? 'on' : ''}`}>
            <button className="wf-plan-pick" role="menuitemradio" aria-checked={x.id === current} onClick={() => onPick(x.id)}>
              <span className="wf-plan-top">
                <PlanTag wf={wf} id={x.id} />
                <b>{x.name}</b>
              </span>
              {(x.about || i === 0) && <span className="wf-plan-about">{x.about ?? 'How it is done now'}</span>}
              <span className="wf-plan-nums">
                {t.steps} steps{t.measured ? ` · ${minutesLabel(t.minutes)} · ${costLabel(t.cost)}${t.quality ? ` · ★${t.quality}` : ''}` : ''}
                {i > 0 && t.measured > 0 && (
                  <>
                    {delta(t.minutes - base.minutes, minutesLabel, 'm')}
                    {delta(t.cost - base.cost, costLabel, '$')}
                  </>
                )}
              </span>
            </button>
            <button className="wf-plan-rename" title="Rename" aria-label={`Rename ${x.name}`} onClick={() => onRename(x)}>
              <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 20h4L19 9l-4-4L4 16v4Z" />
                <path d="m13.5 6.5 4 4" />
              </svg>
            </button>
          </div>
        )
      })}
      {wf.copies.length < 2 && <div className="wf-plan-none">No plans yet. A plan is a copy of this to try changes on, measured beside it.</div>}
      <div className="wf-plan-foot">
        <button className="pop-item wf-plan-new" onClick={onNew}>
          + New plan from “{fromName}”
        </button>
        {wf.copies.length > 1 && (
          <button className="pop-item" onClick={onCompare}>
            Compare them all
          </button>
        )}
        <button className="pop-item" onClick={onDownload}>
          Download “{wf.copies.find((c) => c.id === current)?.name ?? fromName}”…
        </button>
      </div>
    </div>
  )
}

const RAIL_FOLDED = 'plotter.ideasRail.folded'
function FoldGlyph({ open }: { open: boolean }): React.JSX.Element {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={open ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  )
}
function IdeasRail({ copy, nums, current, currentIdea, onPick, onPickIdea, onAsk }: { copy: WorkflowCopy; nums: Map<string, number>; current?: string; currentIdea?: string; onPick: (id: string) => void; onPickIdea: (id: string, ideaId: string) => void; onAsk?: (() => void) | undefined }): React.JSX.Element | null {
  const steps = copy.nodes.filter((n) => (n.ideas ?? []).length > 0).sort((a, b) => (nums.get(a.id) ?? 0) - (nums.get(b.id) ?? 0))
  const [folded, setFolded] = useState(() => localStorage.getItem(RAIL_FOLDED) === '1')
  const fold = (f: boolean): void => {
    setFolded(f)
    localStorage.setItem(RAIL_FOLDED, f ? '1' : '0')
  }
  if (!steps.length) return null
  const count = steps.reduce((t, n) => t + n.ideas!.length, 0)
  if (folded)
    return (
      <aside className="wf-ideas-rail folded" aria-label="Ideas">
        <button className="wf-ir-open" title="Show ideas" aria-expanded={false} onClick={() => fold(false)}>
          <FoldGlyph open />
          <Bulb size={15} />
          <span className="wf-ir-count">{count}</span>
          <span className="wf-ir-vert">Ideas</span>
        </button>
      </aside>
    )
  return (
    <aside className="wf-ideas-rail" aria-label="Ideas">
      <div className="wf-ir-head">
        <Bulb size={15} />
        Ideas
        <span className="wf-ir-count">{count}</span>
        <button className="wf-ir-fold" title="Hide ideas" aria-expanded onClick={() => fold(true)}>
          <FoldGlyph open={false} />
        </button>
      </div>
      <ul className="wf-ir-list">
        {steps.map((n) => (
          <li key={n.id} className={`wf-ir-item ${current === n.id ? 'on' : ''}`}>
            <button className="wf-ir-step" onClick={() => onPick(n.id)} title="Show this step">
              {nums.get(n.id) !== undefined && <b>{nums.get(n.id)}</b>}
              {n.label}
            </button>
            {/* each idea's name and what it would gain (time, cost, quality); its kind is in the tooltip; one opens in the step's card */}
            {n.ideas!.map((i) => (
              <button key={i.id} className={`wf-ir-idea ${currentIdea === i.id ? 'on' : ''}`} title={IDEA_KINDS[i.kind]} onClick={() => onPickIdea(n.id, i.id)}>
                {i.name}
                <IdeaGains copy={copy} nodeId={n.id} idea={i} />
              </button>
            ))}
          </li>
        ))}
      </ul>
      {onAsk && (
        <button className="wf-ask-ideas wf-ir-ask" title="Start a message to the mapper asking for more ideas" onClick={onAsk}>
          <ChatGlyph />
          Ask for more ideas
        </button>
      )}
    </aside>
  )
}

/**
 * Under an idea on a step's card: what it would do over a whole run (its own step and the ones it changes), which other
 * steps it changes, and Try it (a plan copy with it in) or Add to this plan; a warning first if another idea already
 * in this plan changes the same steps.
 */
function IdeaTry({ node, idea, copy, isPlan, onTry }: { node: WorkflowNode; idea: WorkflowIdea; copy: WorkflowCopy; isPlan: boolean; onTry?: ((idea: WorkflowIdea) => void) | undefined }): React.JSX.Element {
  const label = (id: string): string => copy.nodes.find((n) => n.id === id)?.label ?? id
  const steps = ideaAffects(copy, node.id, idea).map((a) => a.step)
  const inPlan = copy.applied?.some((a) => a.idea === idea.id)
  const clash = (copy.applied ?? []).filter((a) => a.idea !== idea.id && a.steps.some((st) => steps.includes(st)))
  return (
    <div className="wf-idea-try">
      <IdeaGains copy={copy} nodeId={node.id} idea={idea} />
      {(idea.affects ?? []).length > 0 && (
        <ul className="wf-idea-affects">
          {idea.affects!.map((a) => (
            <li key={a.step} title={a.note}>
              {a.change === 'remove' ? `No more “${label(a.step)}”` : a.change === 'merge' ? `“${label(a.step)}” folded in` : `“${label(a.step)}”: ${ideaEffect({ id: '', kind: 'process', name: '', why: '', ...(a.effect ? { effect: a.effect } : {}) }) || 'changes'}`}
            </li>
          ))}
        </ul>
      )}
      {inPlan ? (
        <span className="wf-idea-in">✓ In this plan</span>
      ) : (
        onTry && (
          <>
            {clash.length > 0 && <span className="wf-idea-warn">Changes the same steps as “{clash.map((c) => c.name).join('”, “')}” in this plan.</span>}
            <button className="btn small wf-idea-go" onClick={() => onTry(idea)}>
              {isPlan ? (clash.length ? 'Add anyway' : 'Add to this plan') : 'Try it'}
            </button>
          </>
        )
      )}
    </div>
  )
}

/** A name cut to fit, at a word (with … when cut). */
function shortName(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max - 1)
  return `${cut.slice(0, cut.lastIndexOf(' ') > max / 2 ? cut.lastIndexOf(' ') : cut.length)}…`
}

/** Quality as five small stars. */
function Stars({ q, why, yours = false }: { q: number; why?: string; yours?: boolean }): React.JSX.Element {
  // on a step: one gold star and the number, a chip like time and cost (five stars do not fit beside them)
  return (
    <span className={`wf-q q${Math.round(q)} ${yours ? 'o-yours' : ''}`} title={`Quality (how good the result is): ${q} of 5${why ? ` (${why})` : ''}`}>
      <i>★</i>
      {q}
    </span>
  )
}

/** What pressing a stage asks the mapper (sent in its chat, as if typed). */
const STAGE_ASK: Record<WorkflowStage['key'], string> = {
  map: "Let's map it: draw the steps as they are done now.",
  measure: "Let's measure: estimate the time, cost, quality and repeats of each step.",
  improve: "Let's improve it. Where does most of the time and money go, and what could make the whole thing better?",
  plan: "Let's plan: make a copy with the best ideas applied.",
  compare: "Let's compare: how do the plans differ from the original in time, cost and quality?"
}

/**
 * Where the workflow stands: Map, Measure, Improve, Plan, Compare; a stage just finished pops its tick. A stage not
 * done yet can be pressed to start it (the mapper is asked in its chat).
 */
function StageTrack({ stages, just, onPick }: { stages: WorkflowStage[]; just: Set<string>; onPick?: (s: WorkflowStage) => void }): React.JSX.Element {
  return (
    <ol className="wf-stages">
      {stages.map((x) => {
        const inner = (
          <>
            <span className="wf-stg-dot">
              {x.state === 'done' && (
                <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="m5 12.5 4.5 4.5L19 7.5" />
                </svg>
              )}
            </span>
            {x.label}
          </>
        )
        return (
          <li key={x.key} className={`wf-stg ${x.state} ${just.has(x.key) ? 'just' : ''}`} title={`${x.label}: ${x.about}`}>
            {onPick && x.state !== 'done' ? (
              <button className="wf-stg-go" title={`Start ${x.label}: ${x.about.charAt(0).toLowerCase()}${x.about.slice(1)}`} onClick={() => onPick(x)}>
                {inner}
              </button>
            ) : (
              inner
            )}
          </li>
        )
      })}
    </ol>
  )
}

// ---------------------------------------------------------------- the panel

export function WorkflowPanel({ target, full = false, onFull, onCopy, onClose }: { target: WorkflowTarget; full?: boolean; onFull?: (on: boolean) => void; onCopy: (copyId: string) => void; onClose: () => void }): React.JSX.Element {
  // Esc leaves full screen (not while typing in a field)
  useEffect(() => {
    if (!full) return
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return
      e.stopPropagation()
      onFull?.(false)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [full, onFull])
  const [wf, setWf] = useState<Workflow | null>(null)
  const [missing, setMissing] = useState(false)
  const wfRef = useRef<Workflow | null>(null)
  wfRef.current = wf
  const whole = wf ? (copyOf(wf, target.copyId) ?? wf.copies[0]) : undefined
  // ways crossed out (and the steps reached only through them) are hidden until you ask to see them on the map
  const [reveal, setReveal] = useState(false)
  const copy = useMemo(() => (whole && !reveal ? liveCopy(whole) : whole), [whole, reveal])
  const liveIds = useMemo(() => (reveal && whole ? new Set(liveCopy(whole).nodes.map((n) => n.id)) : null), [whole, reveal])
  // being followed in a chat: done steps ticked, the one you are on ringed, the ways on lit
  const { run } = useFollowRun(target.id, { ...(copy ? { copyId: copy.id } : {}) })
  const following = run && run.copyId === copy?.id && !run.endedAt ? run : null
  // the map step the run is on (a fix step rings the step it came from)
  const runAt = following ? runStepId(following) : null
  const roles = useContext(RolesContext)
  // while a step is dragged to a new place: the copy as it will be, so the others make room (null: as it is)
  const [preview, setPreview] = useState<WorkflowCopy | null>(null)
  // the line a dragged step is over: lit at once (with a dot where it would land); the steps make room only once it rests
  const [moveTarget, setMoveTarget] = useState<StepSlot | null>(null)
  // the step picked in the ideas list (outlined until something else is picked or the diagram is clicked)
  const [picked, setPicked] = useState<string | null>(null)
  const shown = preview ?? copy
  const copyRef = useRef(copy?.id)
  copyRef.current = copy?.id
  const [view, setView] = useState<'diagram' | 'compare'>('diagram')
  const [follow, setFollow] = useState(true)
  const followRef = useRef(follow)
  followRef.current = follow
  const [sel, setSel] = useState<{ node?: string; edge?: string; tab?: 'ideas'; idea?: string } | null>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const [copyName, setCopyName] = useState<{ id: string; name: string } | null>(null)
  const [plans, setPlans] = useState(false)
  // a route through the tree on show: its steps and ways lit, the rest faded (none: the whole live tree)
  const [routeId, setRouteId] = useState<string | null>(null)
  const [routeMenu, setRouteMenu] = useState(false)
  const routes = useMemo(() => (wf && whole ? liveRoutes(wf, whole.id) : []), [wf, whole])
  const route = following ? undefined : routes.find((r) => r.id === routeId)
  const span = useMemo(() => (route && copy ? routeSpan(copy, route.picks) : null), [route, copy])
  const viewRef = useRef<HTMLDivElement>(null)
  // Point: clicking steps (or dragging a box around them) picks them for the next message to the mapper
  const [pointing, setPointing] = useState(false)
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  // a click answers, as in a game: sparks and a ring burst from where a step was clicked, a ring on empty space
  const [bursts, setBursts] = useState<{ id: number; x: number; y: number; on: boolean }[]>([])
  const burstN = useRef(0)
  const onViewDownCapture = (e: React.PointerEvent): void => {
    const el = e.target as HTMLElement
    if (e.button !== 0 || el.closest('.wf-float, input, textarea') || !viewRef.current) return
    const r = viewRef.current.getBoundingClientRect()
    const x0 = e.clientX
    const y0 = e.clientY
    const on = !!el.closest('.wf-node')
    const up = (ev: PointerEvent): void => {
      window.removeEventListener('pointerup', up, true)
      // a drag (pan, move, box) is not a click
      if (Math.hypot(ev.clientX - x0, ev.clientY - y0) > 5) return
      const id = ++burstN.current
      setBursts((b) => [...b.slice(-5), { id, x: x0 - r.left, y: y0 - r.top, on }])
      window.setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 700)
    }
    window.addEventListener('pointerup', up, true)
  }
  const pointedNow = usePointed(target.id)

  // motion state (refs: changed every frame without re-rendering React until a frame is drawn)
  const fresh = useRef<Fresh>({ nodes: new Map(), edges: new Map(), pulse: new Map(), ghosts: [] })
  const disp = useRef(new Map<string, { x: number; y: number }>())
  const camGoal = useRef<Cam | null>(null)
  // starts the frame loop if it is asleep (it sleeps once every step and the view have settled)
  const wake = useRef<() => void>(() => {})
  const busyUntil = useRef(0)
  const dragPos = useRef(new Map<string, { x: number; y: number }>())
  const [, setFrame] = useState(0)
  const stageRef = useRef<HTMLDivElement>(null)
  // the zoom the last render drew (the zoom bar shows it): a pan or scroll writes the stage's style and re-renders nothing
  const drawnK = useRef(1)
  const paintCam = (c: Cam): void => {
    if (stageRef.current) stageRef.current.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.k})`
  }
  // the camera (a tall diagram: the wheel scrolls it, a drag moves it up and down only, zoom is on its bar or a pinch);
  // its style is written directly, and it is eased toward camGoal by the frame loop when the view follows the mapper
  const camera = useCamera(
    viewRef,
    {
      wheel: 'scroll',
      axis: 'y',
      keepMiddle: 'both',
      min: ZOOM_MIN,
      max: ZOOM_MAX,
      ownWheel: '.wf-float',
      clamp: (cv) => clampY(cv),
      draw: (c) => (paintCam(c), c.k !== drawnK.current && setFrame((x) => x + 1)),
      onUser: () => stopFollow(),
      onShift: (dx, dy) => void (camGoal.current && (camGoal.current = { ...camGoal.current, x: camGoal.current.x + dx, y: camGoal.current.y + dy }))
    },
    `${view}:${wf === null}`
  )
  const cam = camera.cam
  const timers = useRef<number[]>([])
  // the goal's glow, the current stage's ring and the next move's ping rest once nobody is about (and wake with any change)
  const panelRef = useRef<HTMLElement>(null)
  const wakeRest = useRest(panelRef)
  useEffect(() => wakeRest())

  const layout = useMemo(() => (shown ? layoutCopy(shown) : new Map<string, Placed>()), [shown])
  const layoutRef = useRef(layout)
  layoutRef.current = layout
  const back = useMemo(() => (shown ? backEdges(shown) : new Set<string>()), [shown])
  // what the frame loop needs to move the lines between renders
  const linesRef = useRef<{ edges: WorkflowEdge[]; back: Set<string> }>({ edges: [], back })
  linesRef.current = { edges: shown?.edges ?? [], back }
  const nums = useMemo(() => (shown ? stepNumbers(layout, shown) : new Map<string, number>()), [layout, shown])
  const pointedIds = useMemo(() => new Set(pointedNow && pointedNow.copyId === copy?.id ? pointedNow.steps.map((x) => x.id) : []), [pointedNow, copy?.id])
  /** Points at these steps (in the order the work is done), or at nothing. */
  const pointAt = (ids: Iterable<string>): void => {
    if (!copy) return
    const want = new Set(ids)
    const steps = copy.nodes
      .filter((n) => want.has(n.id))
      .sort((a, b) => (nums.get(a.id) ?? 999) - (nums.get(b.id) ?? 999))
      .map((n) => ({ id: n.id, label: n.label, ...(nums.get(n.id) !== undefined ? { num: nums.get(n.id)! } : {}) }))
    setPointed(target.id, steps.length ? { workflowId: target.id, copyId: copy.id, copyName: copy.name, steps } : null)
  }
  useEffect(() => {
    if (!pointing) return
    const key = (e: KeyboardEvent): void => {
      if (e.key !== 'Escape' || (e.target as HTMLElement).closest?.('input, textarea, [contenteditable]')) return
      e.stopPropagation()
      setPointing(false)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [pointing])
  // the step under the pointer: its lines light up, marked on them directly (data-hov), so pointing redraws nothing
  const hoverLines = (id: string, on: boolean): void => {
    const sel = `.wf-edge[data-from="${CSS.escape(id)}"], .wf-edge[data-to="${CSS.escape(id)}"]`
    for (const g of stageRef.current?.querySelectorAll(sel) ?? []) g.toggleAttribute('data-hov', on)
  }
  // Plotter's way is a guide Plotter follows, not work to measure and improve: no stages, no next move, no Follow
  const isWay = wf?.kind === 'way'
  // stages finished since the panel opened pop their tick once
  const stages = useMemo(() => (wf && copy && !isWay ? workflowStages(wf, copy) : []), [wf, copy, isWay])
  // the next move: a card naming it, and the steps it is about pulsing with a ring (game-like: you always see what to do)
  const move = useMemo(() => (wf && copy && !isWay ? nextMove(wf, copy) : null), [wf, copy, isWay])
  const [moveAt, setMoveAt] = useState(0)
  const moveKey = move ? `${move.stage}:${move.title}` : ''
  const showMove = !!move
  // a step that stops being part of the move (measured, given ideas) pops a check once
  const [cleared, setCleared] = useState<Set<string>>(new Set())
  const lastMove = useRef<{ stage: string; ids: Set<string> }>({ stage: '', ids: new Set() })
  useEffect(() => {
    const ids = new Set((move?.steps ?? []).map((x) => x.id))
    const was = lastMove.current
    if (move && was.stage === move.stage && copy) {
      const gone = [...was.ids].filter((id) => !ids.has(id) && copy.nodes.some((n) => n.id === id))
      if (gone.length) {
        setCleared(new Set(gone))
        const t = window.setTimeout(() => setCleared(new Set()), 1100)
        lastMove.current = { stage: move.stage, ids }
        return () => window.clearTimeout(t)
      }
    }
    lastMove.current = { stage: move?.stage ?? '', ids }
    return undefined
  }, [moveKey, move, copy])
  useEffect(() => setMoveAt(0), [moveKey])
  const doneBefore = useRef<Set<string> | null>(null)
  const [just, setJust] = useState<Set<string>>(new Set())
  useEffect(() => {
    const done = new Set(stages.filter((x) => x.state === 'done').map((x) => x.key))
    const was = doneBefore.current
    doneBefore.current = done
    if (!was) return
    const fresh = [...done].filter((k) => !was.has(k))
    if (!fresh.length) return
    setJust(new Set(fresh))
    const t = setTimeout(() => setJust(new Set()), 1200)
    return () => clearTimeout(t)
  }, [stages])

  const size = (): { w: number; h: number } => ({ w: viewRef.current?.clientWidth ?? 600, h: viewRef.current?.clientHeight ?? 500 })
  /** Fit all (asked for): the whole workflow, however small. */
  const fitAll = useCallback((jump = false) => {
    const b = boxOf([...layoutRef.current.values()])
    if (!b) return
    const s = size()
    const goal = fitCam(b, s.w, s.h, 60, 1)
    if (jump) cam.current = goal
    camGoal.current = goal
    wake.current()
  }, [])
  /** Opening it: readable, from where it starts (all of it only when that fits at a readable size). */
  const startView = useCallback(() => {
    const b = boxOf([...layoutRef.current.values()])
    if (!b) return
    const s = size()
    // a little under full size, so the widest row fits with room around it (never so small it stops reading well)
    const k = Math.max(0.6, Math.min(0.85, (s.w - 80) / Math.max(1, b.x2 - b.x1)))
    cam.current = fitCam(b, s.w, s.h, 40, k, k)
    camGoal.current = null
  }, [])

  // load
  useEffect(() => {
    let live = true
    setMissing(false)
    disp.current.clear()
    void api.workflow.get(target.id).then((w) => {
      if (!live) return
      if (!w) return setMissing(true)
      setWf(w)
      requestAnimationFrame(() => startView())
    })
    return () => {
      live = false
    }
  }, [target.id, startView])

  // a run that ended may have added a route: the Route picker counts it at once
  useEffect(
    () =>
      api.workflow.onRun((e) => {
        if (e.workflowId !== target.id || !e.routes || !wfRef.current) return
        wfRef.current = { ...wfRef.current, routes: e.routes }
        setWf(wfRef.current)
      }),
    [target.id]
  )

  // a new copy opened: show all of it
  useEffect(() => {
    disp.current.clear()
    requestAnimationFrame(() => startView())
    setSel(null)
  }, [copy?.id, startView])

  // changes as they come: play them
  useEffect(() => {
    const later = (ms: number, fn: () => void): void => void timers.current.push(window.setTimeout(fn, Math.max(0, ms)))
    const off = api.workflow.onOps((e) => {
      if (e.workflowId !== target.id) return
      const prev = wfRef.current
      if (!prev) return
      const ops = e.ops.filter((o) => o.n > prev.version)
      if (!ops.length) return
      void refreshUndo()
      // an undo or redo puts a whole saved state back: load it (the steps glide to where they were)
      if (ops.some((o) => o.op === 'restore')) {
        void api.workflow.get(target.id).then((w) => {
          if (!w) return
          wfRef.current = w
          setWf(w)
        })
        return
      }
      const next = applyOps(prev, ops)
      // the mapper made a copy: open it
      const made = [...ops].reverse().find((o): o is Extract<WorkflowOp, { op: 'copy' }> => o.op === 'copy' && o.by === 'role')
      const cid = made ? made.copyId : (copyRef.current ?? next.copies[0]?.id)
      if (made) onCopy(made.copyId)
      const after = copyOf(next, cid)
      const before = copyOf(prev, cid)
      wfRef.current = next
      setWf(next)
      if (!after) return
      const at = layoutCopy(after)
      const mine = ops.filter((o) => 'copyId' in o && o.copyId === cid)
      const added = new Set(mine.filter((o) => o.op === 'add').map((o) => (o as Extract<WorkflowOp, { op: 'add' }>).node.id).filter((id) => at.has(id)))
      const links = mine.filter((o) => o.op === 'connect').map((o) => (o as Extract<WorkflowOp, { op: 'connect' }>).edge).filter((ed) => after.edges.some((x) => x.id === ed.id))
      // waves: a step forms one wave after the new step it follows (two branches from one step form together)
      const wave = new Map<string, number>()
      const order = [...added].sort((a, b) => at.get(a)!.rank - at.get(b)!.rank)
      for (const id of order) {
        const into = after.edges.filter((x) => x.to === id && added.has(x.from) && at.get(x.from)!.rank < at.get(id)!.rank)
        wave.set(id, 1 + Math.max(0, ...into.map((x) => wave.get(x.from) ?? 1)))
      }
      const now = performance.now()
      const base = Math.max(0, busyUntil.current - now)
      const hasLine = (id: string): boolean => links.some((l) => l.to === id)
      const f = fresh.current
      const maxWave = Math.max(0, ...wave.values(), links.length ? 1 : 0)
      for (const id of added) f.nodes.set(id, base + ((wave.get(id) ?? 1) - 1) * WAVE_MS + (hasLine(id) ? GROW_MS * 0.8 : 0))
      for (const l of links) {
        const w = added.has(l.to) ? (wave.get(l.to) ?? 1) : added.has(l.from) ? (wave.get(l.from) ?? 1) + 0.6 : 1
        f.edges.set(l.id, base + (w - 1) * WAVE_MS)
      }
      for (const o of mine) if (o.op === 'update') f.pulse.set(o.nodeId, base)
      for (const o of mine)
        if (o.op === 'remove' && before) {
          const n = before.nodes.find((x) => x.id === o.nodeId)
          const p = disp.current.get(o.nodeId) ?? layoutRef.current.get(o.nodeId)
          if (n && p) f.ghosts.push({ node: n, at: { x: p.x, y: p.y, rank: 0 }, until: now + base + 360 })
        }
      busyUntil.current = now + base + maxWave * WAVE_MS + (added.size ? FORM_MS : 200)
      // the view follows: each wave's new steps and the steps their lines grow from
      // (not for your own edits: the view stays where you are working)
      // the mapper drawing: the view follows it again (the user's own pan or zoom only paused it)
      if (ops.some((o) => o.by === 'role') && !followRef.current) (followRef.current = true), setFollow(true)
      if (followRef.current && copyRef.current === cid && ops.some((o) => o.by === 'role')) {
        const s = size()
        for (let w = 1; w <= maxWave; w++) {
          const ids = [...added].filter((id) => (wave.get(id) ?? 1) === w)
          const from = links.filter((l) => ids.includes(l.to)).map((l) => l.from)
          const pts = [...ids, ...from].map((id) => at.get(id)).filter((p): p is Placed => !!p)
          if (!pts.length && w === 1) pts.push(...links.flatMap((l) => [at.get(l.from), at.get(l.to)]).filter((p): p is Placed => !!p))
          const b = boxOf(pts)
          if (b) later(base + (w - 1) * WAVE_MS, () => ((camGoal.current = fitCam(b, s.w, s.h, 90, 1.05, READABLE)), wake.current()))
        }
        if (!added.size) {
          const changed = mine.filter((o) => o.op === 'update').map((o) => at.get((o as Extract<WorkflowOp, { op: 'update' }>).nodeId)).filter((p): p is Placed => !!p)
          const b = boxOf(changed)
          if (b && changed.length < after.nodes.length) later(base, () => ((camGoal.current = fitCam(b, s.w, s.h, 90, 1.05, READABLE)), wake.current()))
        }
      }
      // forget what has finished playing (so a re-render does not play it again)
      later(base + maxWave * WAVE_MS + FORM_MS + 400, () => {
        const t = performance.now()
        for (const [id, d] of f.nodes) if (now + d + FORM_MS < t) f.nodes.delete(id)
        for (const [id, d] of f.edges) if (now + d + GROW_MS < t) f.edges.delete(id)
        for (const [id, d] of f.pulse) if (now + d + 700 < t) f.pulse.delete(id)
        f.ghosts = f.ghosts.filter((g) => g.until > t)
        setFrame((x) => x + 1)
      })
    })
    return () => {
      off()
      timers.current.forEach((t) => clearTimeout(t))
      timers.current = []
    }
  }, [target.id, onCopy])

  // the frame loop: steps glide to where the layout puts them, the view eases to where it is going; once all have
  // settled it sleeps (nothing runs while nothing moves) until something wakes it: a render, the camera aimed, a drag.
  // Each frame writes the moving steps', lines' and view's styles directly; the diagram renders once, when it settles.
  useEffect(() => {
    let raf = 0
    let moving = false
    /** Moves these steps (and the lines touching them) where they are shown now; false when a line changes its kind. */
    const paintSteps = (ids: Set<string>): boolean => {
      const stage = stageRef.current
      if (!stage || !ids.size) return true
      const at = (id: string): Placed | undefined => {
        const d = disp.current.get(id)
        const l = layoutRef.current.get(id)
        return d && l ? { ...l, x: d.x, y: d.y } : l
      }
      for (const el of stage.querySelectorAll<HTMLElement>('.wf-node[data-node]')) {
        const id = el.dataset['node']!
        if (!ids.has(id)) continue
        const p = at(id)
        if (p) el.style.transform = `translate(${p.x}px, ${p.y}px)`
      }
      const { edges, back: backs } = linesRef.current
      for (const ed of edges) {
        if (!ids.has(ed.from) && !ids.has(ed.to)) continue
        const a = at(ed.from)
        const z = at(ed.to)
        const g = stage.querySelector<SVGGElement>(`.wf-edge[data-edge="${CSS.escape(ed.id)}"]`)
        if (!a || !z || !g) continue
        const isBack = backs.has(ed.id) || z.y <= a.y
        if (isBack !== g.classList.contains('back')) return false
        const p = edgePath(a, z, isBack)
        for (const path of g.querySelectorAll(':scope > path')) path.setAttribute('d', p.d)
        g.querySelector(':scope > polygon')?.setAttribute('points', p.tip)
        g.querySelector(':scope > .wf-edge-tag')?.setAttribute('transform', `translate(${p.mid.x + (isBack ? 6 : 8)} ${p.mid.y - 10})`)
      }
      return true
    }
    const tick = (): void => {
      raf = 0
      const movedIds = new Set<string>()
      let camMoved = false
      const lay = layoutRef.current
      for (const [id, p] of lay) {
        const goal = dragPos.current.get(id) ?? p
        const d = disp.current.get(id)
        if (!d) {
          disp.current.set(id, { x: goal.x, y: goal.y })
        } else if (Math.abs(d.x - goal.x) > 0.3 || Math.abs(d.y - goal.y) > 0.3) {
          const s = dragPos.current.has(id) ? 1 : 0.2
          d.x += (goal.x - d.x) * s
          d.y += (goal.y - d.y) * s
          movedIds.add(id)
        }
      }
      for (const id of [...disp.current.keys()]) if (!lay.has(id)) disp.current.delete(id)
      const g = camGoal.current
      if (g) {
        const c = cam.current
        const e = 0.09
        c.x += (g.x - c.x) * e
        c.y += (g.y - c.y) * e
        c.k += (g.k - c.k) * e
        if (Math.abs(g.x - c.x) < 0.4 && Math.abs(g.y - c.y) < 0.4 && Math.abs(g.k - c.k) < 0.001) {
          cam.current = { ...g }
          camGoal.current = null
        }
        camMoved = true
      }
      const moved = camMoved || movedIds.size > 0
      if (camMoved) paintCam(cam.current)
      // a line that turns into a way back (or out of one) is drawn differently: that frame is a render
      if (!paintSteps(movedIds)) setFrame((x) => (x + 1) % 1e9)
      if (moved || dragPos.current.size) {
        moving = true
        raf = requestAnimationFrame(tick)
      } else if (moving) {
        // settled: one render, so everything drawn from positions (the zoom bar, a line's + button) catches up
        moving = false
        setFrame((x) => (x + 1) % 1e9)
      }
    }
    wake.current = () => {
      if (!raf) raf = requestAnimationFrame(tick)
    }
    wake.current()
    return () => {
      cancelAnimationFrame(raf)
      raf = 0
      wake.current = () => {}
    }
  }, [])
  // any render may have moved something (a new layout, a step dropped, the view aimed): the loop runs until it settles
  useEffect(() => wake.current())

  const apply = useCallback(
    (edits: WorkflowEdit[]): Promise<WorkflowOp[]> => api.workflow.apply(target.id, edits).catch(() => []),
    [target.id]
  )
  // Undo and Redo: yours and the mapper's changes alike, one change (one edit, one batch of the mapper's) at a time
  const [undoable, setUndoable] = useState<{ undo?: string; redo?: string }>({})
  const refreshUndo = useCallback(async (): Promise<void> => setUndoable(await api.workflow.undoInfo(target.id).catch(() => ({}))), [target.id])
  useEffect(() => void refreshUndo(), [refreshUndo])
  const undo = useCallback((redo = false) => void api.workflow.undo(target.id, redo).then(() => refreshUndo()), [target.id, refreshUndo])

  // keys: Delete removes what is selected; Escape lets go
  useDiagramKeys(viewRef, {
    undo: () => undo(),
    redo: () => undo(true),
    escape: () => (setSel(null), setPicked(null)),
    remove: () => {
      if (!sel || !copy) return false
      if (sel.node) void apply([{ op: 'remove', copyId: copy.id, nodeId: sel.node }])
      if (sel.edge) void apply([{ op: 'disconnect', copyId: copy.id, edgeId: sel.edge }])
      setSel(null)
      return true
    }
  })

  // ---- pointer: pan, zoom, drag a step, draw a link from a step's +
  const toWorld = camera.toMap
  const [linking, setLinking] = useState<{ from: string; x: number; y: number } | null>(null)
  // a step can be added anywhere: resting on empty space shows a + there; pointing at a line shows a + on it (insert)
  const [addSpot, setAddSpot] = useState<{ x: number; y: number; sx: number; sy: number } | null>(null)
  const [plusEdge, setPlusEdge] = useState<string | null>(null)
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const edgeLeave = useRef<ReturnType<typeof setTimeout> | null>(null)
  const onViewMove = (e: React.PointerEvent): void => {
    if (restTimer.current) clearTimeout(restTimer.current)
    if (e.buttons || pointing || linking || view !== 'diagram') return setAddSpot(null)
    const t = e.target as HTMLElement
    const empty = !t.closest('[data-node], .wf-edge, .wf-float, button, input, .wf-add-here, .wf-edge-plus')
    // moved well away from the + that is showing: it goes
    if (addSpot && Math.hypot(e.clientX - addSpot.sx, e.clientY - addSpot.sy) > 36) setAddSpot(null)
    if (!empty) return
    const sx = e.clientX
    const sy = e.clientY
    restTimer.current = setTimeout(() => setAddSpot({ ...toWorld(sx, sy), sx, sy }), 450)
  }
  /** A new step where the + was (pinned there, not linked yet: drag its + to link it). */
  const addHere = (): void => {
    if (!copy || !addSpot) return
    const id = fid()
    const at = { x: Math.round(addSpot.x - NODE_W / 2), y: Math.round(addSpot.y - NODE_H / 2) }
    setAddSpot(null)
    void apply([{ op: 'add', copyId: copy.id, node: { id, label: 'New step', kind: 'step', pos: at } }]).then(() => {
      setSel({ node: id })
      setRenaming(id)
    })
  }
  /** A new step on a line: the line now runs through it (its label stays on the first half). */
  const insertOn = (edgeId: string): void => {
    const ed = copy?.edges.find((x) => x.id === edgeId)
    if (!copy || !ed) return
    const id = fid()
    setPlusEdge(null)
    void apply([
      { op: 'disconnect', copyId: copy.id, edgeId: ed.id },
      { op: 'add', copyId: copy.id, node: { id, label: 'New step', kind: 'step' } },
      { op: 'connect', copyId: copy.id, edge: { id: '', from: ed.from, to: id, ...(ed.label ? { label: ed.label } : {}) } },
      { op: 'connect', copyId: copy.id, edge: { id: '', from: id, to: ed.to } }
    ]).then(() => {
      setSel({ node: id })
      setRenaming(id)
    })
  }
  /** Up and down only as far as the diagram goes: a little empty room above its top and below its bottom, no more. */
  const clampY = (cv: Cam): Cam => {
    const el = viewRef.current
    const b = boxOf([...layoutRef.current.values()])
    if (!el || !b) return cv
    const pad = 80
    const hi = pad - b.y1 * cv.k
    const lo = el.clientHeight - pad - b.y2 * cv.k
    // taller than the view: its top and bottom bound the scroll; shorter: it stays wholly in view
    const y = lo <= hi ? Math.min(hi, Math.max(lo, cv.y)) : Math.min(lo, Math.max(hi, cv.y))
    return y === cv.y ? cv : { ...cv, y }
  }
  const stopFollow = (): void => {
    camGoal.current = null
    setFollow(false)
  }
  const onBackgroundDown = (e: React.PointerEvent): void => {
    if ((e.target as HTMLElement).closest('.wf-node, .wf-inspector, .wf-float')) return
    // a click away puts the crossed-out ways out of sight again
    setReveal(false)
    if (pointing) return pointBox(e)
    if ((e.target as HTMLElement).closest('.wf-edge-hit')) return
    // a drag pans the diagram: it never starts a text selection (on the page or the buttons over it)
    e.preventDefault()
    window.getSelection()?.removeAllRanges()
    setSel(null)
    setPicked(null)
    // up and down only: the diagram never slides sideways under the hand
    const pan = camera.panner()
    trackDrag(e, { slop: 3, move: (ev) => pan(0, ev.clientY - e.clientY) })
  }
  /**
   * Point: a drag on the diagram draws a box and points at every step it touches (with Shift, adds to them), live as it
   * grows; a click on empty space points at nothing.
   */
  const pointBox = (e: React.PointerEvent): void => {
    e.preventDefault()
    window.getSelection()?.removeAllRanges()
    const r = viewRef.current!.getBoundingClientRect()
    const start = { x: e.clientX - r.left, y: e.clientY - r.top }
    const keep = e.shiftKey ? new Set(pointedIds) : new Set<string>()
    const from = toWorld(e.clientX, e.clientY)
    const shownAt = (): [string, { x: number; y: number }][] => [...layoutRef.current].map(([id, at]) => [id, disp.current.get(id) ?? at])
    trackDrag(e, {
      move: (ev) => {
        const x = ev.clientX - r.left
        const y = ev.clientY - r.top
        setBox({ x: Math.min(x, start.x), y: Math.min(y, start.y), w: Math.abs(x - start.x), h: Math.abs(y - start.y) })
        pointAt([...keep, ...pickInBox(shownAt(), NODE_W, NODE_H, from, toWorld(ev.clientX, ev.clientY))])
      },
      end: (_, moved) => {
        setBox(null)
        if (!moved && !keep.size) pointAt([])
      }
    })
  }
  /** From the ideas list: the view eases to the step (at a readable size), it pulses once and stays in a spotlight, a blue
   * ring with the rest faded (its card stays closed, so nothing covers it; a click on the step opens it). */
  const goTo = (id: string, ideaId?: string, card?: 'details' | 'ideas'): void => {
    const p = layoutRef.current.get(id)
    if (!p) return
    stopFollow()
    const s = size()
    // with its card open (an idea picked), the step sits in the room left of the card, not under it: zoomed just
    // enough to fit there (the card is CARD_W wide, 12px from the edge)
    const room = ideaId || card ? s.w - CARD_W - 24 : s.w
    const k = Math.max(0.55, Math.min(Math.max(cam.current.k, 0.8), (room - 16) / NODE_W))
    camGoal.current = { k, x: room / 2 - (p.x + NODE_W / 2) * k, y: s.h / 2 - (p.y + NODE_H / 2) * k }
    wake.current()
    setSel(ideaId ? { node: id, tab: 'ideas', idea: ideaId } : card ? { node: id, ...(card === 'ideas' ? { tab: 'ideas' as const } : {}) } : null)
    setPicked(id)
    fresh.current.pulse.set(id, 450)
    window.setTimeout(() => (fresh.current.pulse.delete(id), setFrame((x) => x + 1)), 1300)
    setFrame((x) => x + 1)
  }
  /**
   * Dragging a step moves it to a new place in the order: the line nearest to it (once it is close) lights at once, and
   * only once the step rests there a moment does that line open a gap and the steps below make room (a preview), so
   * passing over lines never shakes the diagram; dropped, it is linked in there and the steps around its old place
   * close up, as one change.
   * Without moving a few pixels it is a click: the step's card opens.
   */
  const onNodeDown = (e: React.PointerEvent, n: WorkflowNode): void => {
    if ((e.target as HTMLElement).closest('.wf-plus, input')) return
    e.stopPropagation()
    e.preventDefault()
    if (pointing) {
      const next = new Set(pointedIds)
      if (next.has(n.id)) next.delete(n.id)
      else next.add(n.id)
      return pointAt(next)
    }
    setPicked(null)
    if (!copy) return
    const start = toWorld(e.clientX, e.clientY)
    // where it was when picked up: a copy (the shown position changes while it is dragged)
    const at = disp.current.get(n.id) ?? layout.get(n.id)!
    const p = { x: at.x, y: at.y }
    // the places it can go (one per forward link once it is taken out), measured where the steps are shown now:
    // a drop goes where the user sees the line (with a gap already open there, across that gap)
    const { slots } = stepSlots(copy, n.id)
    const seg = (sl: StepSlot): [number, number, number, number] | null => {
      const a = layoutRef.current.get(sl.from)
      const b = layoutRef.current.get(sl.to)
      return a && b ? [a.x + NODE_W / 2, a.y + NODE_H, b.x + NODE_W / 2, b.y] : null
    }
    const distTo = (sl: StepSlot, x: number, y: number): number => {
      const s4 = seg(sl)
      if (!s4) return Infinity
      const [x1, y1, x2, y2] = s4
      const dx = x2 - x1
      const dy = y2 - y1
      const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)))
      return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
    }
    let slot: StepSlot | null = null
    let rest: ReturnType<typeof setTimeout> | null = null
    // it stays under the pointer, also while the diagram scrolls at the view's edge
    const move = (ev: PointerEvent): void => {
      const cx = ev.clientX
      const cy = ev.clientY
      place(cx, cy)
      camera.edge.follow(cx, cy, () => place(cx, cy))
    }
    const place = (px: number, py: number): void => {
      const w = toWorld(px, py)
      const pos = { x: p.x + w.x - start.x, y: p.y + w.y - start.y }
      dragPos.current.set(n.id, pos)
      wake.current()
      // the nearest line to the step's middle (the current one is kept unless another is clearly nearer)
      const cx = pos.x + NODE_W / 2
      const cy = pos.y + NODE_H / 2
      let best: StepSlot | null = null
      let bestD = MOVE_REACH
      for (const sl of slots) {
        const d = distTo(sl, cx, cy) - (slot && sl.from === slot.from && sl.to === slot.to ? 30 : 0)
        if (d < bestD) (best = sl), (bestD = d)
      }
      if (best?.from === slot?.from && best?.to === slot?.to) return
      slot = best
      const to = best && !best.home ? best : null
      setMoveTarget(to)
      if (rest) clearTimeout(rest)
      rest = setTimeout(() => setPreview(to ? previewMove(copy, n.id, to) : null), MOVE_REST_MS)
    }
    const up = (_: PointerEvent, dragging: boolean): void => {
      camera.edge.stop()
      if (rest) clearTimeout(rest)
      setMoveTarget(null)
      if (!dragging) return setSel({ node: n.id })
      const edits = slot ? moveStepEdits(copy, n.id, slot) : null
      const done = (): void => {
        setPreview(null)
        dragPos.current.delete(n.id)
      }
      // dropped nowhere new: it glides back to its place
      if (!edits) return done()
      void apply(edits).then(done)
    }
    trackDrag(e, { move, end: up })
  }

  /** The step's +: a click adds the next step; a drag to another step links them (to empty space: a new step there). */
  const onPlusDown = (e: React.PointerEvent, n: WorkflowNode): void => {
    e.stopPropagation()
    e.preventDefault()
    if (!copy) return
    // the line being drawn reaches to the pointer, also while the diagram scrolls at the view's edge
    const move = (ev: PointerEvent): void => {
      const cx = ev.clientX
      const cy = ev.clientY
      const aim = (): void => setLinking({ from: n.id, ...toWorld(cx, cy) })
      aim()
      camera.edge.follow(cx, cy, aim)
    }
    const up = (ev: PointerEvent, moved: boolean): void => {
      camera.edge.stop()
      setLinking(null)
      const over = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>('[data-node]')?.dataset['node']
      if (moved && over && over !== n.id) {
        const p = layout.get(n.id)
        const q = layout.get(over)
        void apply([{ op: 'connect', copyId: copy.id, edge: { id: '', from: n.id, to: over, ...(p && q && q.y <= p.y ? { loop: true } : {}) } }])
        return
      }
      const id = fid()
      const w = toWorld(ev.clientX, ev.clientY)
      void apply([
        { op: 'add', copyId: copy.id, node: { id, label: 'New step', kind: 'step', ...(moved ? { pos: { x: w.x - NODE_W / 2, y: w.y - NODE_H / 2 } } : {}) } },
        { op: 'connect', copyId: copy.id, edge: { id: '', from: n.id, to: id } }
      ]).then(() => {
        setSel({ node: id })
        setRenaming(id)
      })
    }
    trackDrag(e, { slop: 5, move, end: up })
  }

  const addFirst = (): void => {
    if (!copy) return
    const id = fid()
    void apply([{ op: 'add', copyId: copy.id, node: { id, label: 'Start', kind: 'start' } }]).then(() => {
      setSel({ node: id })
      setRenaming(id)
    })
  }

  if (missing)
    return (
      <aside className="canvas-panel wf-panel">
        <header className="canvas-head">
          <span className="canvas-title">Workflow</span>
          <button className="canvas-btn close" title="Close" onClick={onClose}>
            ×
          </button>
        </header>
        <div className="wf-empty">This workflow was deleted.</div>
      </aside>
    )
  if (!wf || !copy)
    return (
      <aside className="canvas-panel wf-panel">
        <div className="wf-empty">Opening the workflow…</div>
      </aside>
    )

  const c = cam.current
  drawnK.current = c.k
  const t = totals(copy)
  const now = performance.now()
  const f = fresh.current
  const pos = (id: string): Placed | undefined => {
    const d = disp.current.get(id)
    const l = layout.get(id)
    return d && l ? { ...l, x: d.x, y: d.y } : l
  }
  const selNode = sel?.node ? copy.nodes.find((n) => n.id === sel.node) : undefined
  // the idea open in the step's card: the steps it would change light up, each with what would happen to it
  const openIdea = selNode && sel?.idea ? selNode.ideas?.find((i) => i.id === sel.idea) : undefined
  const affected = new Map((openIdea && selNode ? ideaAffects(copy, selNode.id, openIdea) : []).map((a) => [a.step, a]))
  const isPlan = wf.copies[0]?.id !== copy.id
  /** Try it (on the first copy: a new plan copy with the idea in) or Add to this plan (on a plan copy), as one change. */
  // ask the mapper for ideas in the chat: the start of a message goes in its box for you to finish (out of full screen, so the box shows)
  const canAsk = !!askerOf(target.id)
  const askIdeas = (text: string): void => {
    if (full) onFull?.(false)
    askerOf(target.id)?.fill(text)
  }
  const tryIdea = (nodeId: string, idea: WorkflowIdea): void => {
    const target = isPlan ? copy.id : `c${Date.now().toString(36)}`
    const edits: WorkflowEdit[] = [...(isPlan ? [] : [{ op: 'copy' as const, copyId: target, from: copy.id, name: shortName(`Try: ${idea.name}`, 40), about: idea.why.slice(0, 300) }]), ...applyIdeaEdits(copy, nodeId, idea, target)]
    void apply(edits).then(() => {
      setSel(null)
      setPicked(null)
      if (!isPlan) onCopy(target)
    })
  }
  const selEdge = sel?.edge ? copy.edges.find((x) => x.id === sel.edge) : undefined
  // the step open in its card is in focus: its lines light (the one pointed at lights its own: hoverLines)
  const focusId = sel?.node
  const lights = focusAround(focusId ? [focusId] : [], [])
  const questOf = new Map(
    showMove && !following && !pointing && view === 'diagram'
      ? move!.steps
          .filter((x) => x.id !== sel?.node && x.id !== picked && !affected.has(x.id))
          .sort((a, b) => (nums.get(a.id) ?? 999) - (nums.get(b.id) ?? 999))
          .map((x) => [x.id, { tag: x.tag, now: false }] as [string, { tag: string; now: boolean }])
      : []
  )
  const moveSteps = move ? [...move.steps].sort((a, b) => (nums.get(a.id) ?? 999) - (nums.get(b.id) ?? 999)) : []
  // only one step rings: the one Show me goes to next (the others keep a quiet tag), so the eye knows where to go
  if (questOf.size) {
    const order = moveSteps.map((x) => x.id)
    const from = moveSteps.length ? moveAt % moveSteps.length : 0
    const nowId = [...order.slice(from), ...order.slice(0, from)].find((id) => questOf.has(id))
    if (nowId) questOf.get(nowId)!.now = true
  }
  const delay = (m: Map<string, number>, id: string): number | undefined => {
    const d = m.get(id)
    return d === undefined ? undefined : d
  }

  return (
    <aside className="canvas-panel wf-panel" ref={panelRef} onClick={() => (setMenu(false), setPlans(false), setRouteMenu(false))} onKeyDown={(e) => e.key === 'Escape' && (plans || routeMenu) && (e.stopPropagation(), setPlans(false), setRouteMenu(false))}>
      <header className="canvas-head wf-head">
        <MapperAvatar size={22} />
        <span className="canvas-title" title={wf.goal || wf.title}>
          {wf.title}
        </span>
        {!following && !isWay && canFollow(copy) && (
          <FollowButton className="canvas-btn wf-follow" title="Follow it while you work: one step at a time in the chat" label="Follow" ask={{ workflowId: wf.id, copyId: copy.id, ...(wf.chatId ? { chatId: wf.chatId } : {}) }} routes={liveRoutes(wf, copy.id)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
              <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
            </svg>
          </FollowButton>
        )}
        <button className="canvas-btn wf-undo" title={undoable.undo ? `Undo: ${undoable.undo} (Ctrl+Z)` : 'Nothing to undo'} aria-label="Undo" disabled={!undoable.undo} onClick={() => undo()}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M9 14 4 9l5-5" />
            <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
          </svg>
        </button>
        <button className="canvas-btn wf-undo" title={undoable.redo ? `Redo: ${undoable.redo} (Ctrl+Shift+Z)` : 'Nothing to redo'} aria-label="Redo" disabled={!undoable.redo} onClick={() => undo(true)}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m15 14 5-5-5-5" />
            <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
          </svg>
        </button>
        {onFull && (
          <button className={`canvas-btn wf-full ${full ? 'on' : ''}`} title={full ? 'Exit full screen (Esc)' : 'Full screen'} aria-label={full ? 'Exit full screen' : 'Full screen'} onClick={() => onFull(!full)}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {full ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
            </svg>
          </button>
        )}
      </header>
      <div className="wf-bar">
        {/* which version is on show: one picker naming it (Original, or Plan N with its name); its list has every version with its totals */}
        {copyName !== null ? (
          <input
            className="wf-copy-name"
            autoFocus
            aria-label="Name of this version"
            value={copyName.name}
            onChange={(e) => setCopyName({ ...copyName, name: e.target.value })}
            onBlur={() => {
              const was = wf.copies.find((x) => x.id === copyName.id)
              if (was && copyName.name.trim() && copyName.name.trim() !== was.name) void apply([{ op: 'copyMeta', copyId: was.id, name: copyName.name.trim() }])
              setCopyName(null)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
              if (e.key === 'Escape') setCopyName(null)
            }}
          />
        ) : (
          <div className="pop-anchor wf-plans">
            <button
              className={`wf-plan-btn ${plans ? 'open' : ''}`}
              aria-haspopup="menu"
              aria-expanded={plans}
              title="Your workflow and its plans: pick which one to see (double-click to rename)"
              onClick={(e) => {
                e.stopPropagation()
                setMenu(false)
                setPlans(!plans)
              }}
              onDoubleClick={() => (setPlans(false), setCopyName({ id: copy.id, name: copy.name }))}
            >
              <PlanTag wf={wf} id={copy.id} />
              <span className="wf-plan-name">{copy.name}</span>
              {!isPlan && <span className="wf-plan-more">{wf.copies.length < 2 ? 'No plans yet' : wf.copies.length - 1 === 1 ? '1 plan' : `${wf.copies.length - 1} plans`}</span>}
              <svg className="wf-plan-caret" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {plans && (
              <PlanMenu
                wf={wf}
                current={copy.id}
                onPick={(id) => (setPlans(false), setView('diagram'), onCopy(id))}
                onRename={(x) => (setPlans(false), onCopy(x.id), setCopyName({ id: x.id, name: x.name }))}
                onNew={() => (setPlans(false), void apply([{ op: 'copy', copyId: '', from: copy.id, name: `Plan ${wf.copies.length}` }]).then((ops) => ops[0]?.op === 'copy' && onCopy(ops[0].copyId)))}
                onCompare={() => (setPlans(false), setView('compare'))}
                onDownload={() => (setPlans(false), setMenu(true))}
                fromName={copy.name}
              />
            )}
          </div>
        )}
        {!following && routes.length > 0 && (
          <div className="pop-anchor wf-routes">
            <button
              className={`wf-plan-btn ${routeMenu ? 'open' : ''} ${route ? 'on' : ''}`}
              aria-haspopup="menu"
              aria-expanded={routeMenu}
              title="Light one route through the tree"
              onClick={(e) => (e.stopPropagation(), setPlans(false), setMenu(false), setRouteMenu(!routeMenu))}
            >
              <svg className="wf-route-icon" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="6" cy="5" r="2" />
                <circle cx="18" cy="19" r="2" />
                <path d="M6 7v3a4 4 0 0 0 4 4h4a4 4 0 0 1 4 4v-1" />
              </svg>
              <span className="wf-plan-name">{route ? route.name : 'All routes'}</span>
              <svg className="wf-plan-caret" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m6 9 6 6 6-6" />
              </svg>
            </button>
            {routeMenu && (
              <div className="pop wf-route-menu" role="menu" onClick={(e) => e.stopPropagation()}>
                <button className={`pop-item ${route ? '' : 'on'}`} role="menuitemradio" aria-checked={!route} onClick={() => (setRouteMenu(false), setRouteId(null))}>
                  <b>All routes</b>
                </button>
                {routes.map((r) => (
                  <button key={r.id} className={`pop-item ${route?.id === r.id ? 'on' : ''}`} role="menuitemradio" aria-checked={route?.id === r.id} onClick={() => (setRouteMenu(false), setRouteId(r.id))}>
                    <b>{r.name}</b>
                    <span title={`Followed ${r.followed} ${r.followed === 1 ? 'time' : 'times'}, finished ${r.finished}`}>
                      ×{r.followed}
                      {r.finished ? ` · ${r.finished} done` : ''}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        {menu && (
          <div className="pop wf-download" onClick={(e) => e.stopPropagation()}>
            {WORKFLOW_FORMATS.map((x) => (
              <button
                key={x.format}
                className="pop-item"
                onClick={() => {
                  setMenu(false)
                  void downloadWorkflow(wf, copy, x.format)
                }}
              >
                <b>{x.label}</b>
                <span>{x.desc}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {!isWay && <StageTrack stages={stages} just={just} {...(!!askerOf(target.id) ? { onPick: (st: WorkflowStage) => askerOf(target.id)?.ask(STAGE_ASK[st.key]) } : {})} />}
      {/* the next move shows on the diagram itself (a ring on the step to act on, tags on the rest), not as a strip above it */}
      {view === 'compare' ? (
        <Compare wf={wf} onOpen={(id) => (setView('diagram'), onCopy(id))} onRemove={(id) => void apply([{ op: 'removeCopy', copyId: id }]).then(() => id === copy.id && onCopy(wf.copies.find((x) => x.id !== id)!.id))} />
      ) : (
        <div className="wf-body">
          {/* the zoom bar in a strip of its own: the diagram starts beside it, never under it */}
          <ZoomRail k={c.k} min={ZOOM_MIN} max={ZOOM_MAX} onZoom={camera.zoomMiddle} />
        <div className={`wf-view ${picked ? 'spot' : ''} ${pointing ? 'pointing' : ''}`} ref={viewRef} data-dg-view="" onPointerDown={onBackgroundDown} onPointerDownCapture={onViewDownCapture} onPointerMove={onViewMove} onPointerLeave={() => (restTimer.current && clearTimeout(restTimer.current), setAddSpot(null))}>
          <div className="wf-stage" ref={stageRef} style={{ transform: `translate(${c.x}px, ${c.y}px) scale(${c.k})` }}>
            <svg className="wf-lines" width="1" height="1" aria-hidden="true">
              {shown!.edges.map((ed) => {
                const a = pos(ed.from)
                const z = pos(ed.to)
                if (!a || !z) return null
                const isBack = back.has(ed.id) || z.y <= a.y
                const p = edgePath(a, z, isBack)
                const d = delay(f.edges, ed.id)
                const reps = copy.nodes.find((n) => n.id === ed.from)?.measures?.repeats
                const tip = p.tip
                const lit = lights.touches(ed)
                const runEdge = !following ? (span ? (span.edges.has(ed.id) ? 'run-way' : 'run-fade') : '') : following.steps[ed.from]?.way === ed.id || (following.steps[ed.from]?.state && following.steps[ed.from]?.state !== 'doing' && !following.steps[ed.from]?.way && following.steps[ed.to]) ? 'run-way' : runAt === ed.from ? 'run-next' : 'run-fade'
                return (
                  <g key={ed.id} data-edge={ed.id} data-from={ed.from} data-to={ed.to} className={`wf-edge ${ed.crossed || (liveIds && (!liveIds.has(ed.from) || !liveIds.has(ed.to))) ? 'crossed' : ''} ${isBack ? 'back' : ''} ${d !== undefined ? 'enter' : ''} ${sel?.edge === ed.id ? 'sel' : ''} ${lit ? 'lit' : ''} ${runEdge}`} style={d !== undefined ? { ['--d' as string]: `${d}ms` } : undefined}>
                    <path className="wf-edge-line" d={p.d} {...(d !== undefined ? { pathLength: 1 } : {})} />
                    <path className="wf-edge-flow" d={p.d} />
                    <polygon className="wf-edge-tip" points={tip} />
                    <path
                      className="wf-edge-hit"
                      d={p.d}
                      onPointerEnter={() => {
                        if (edgeLeave.current) clearTimeout(edgeLeave.current)
                        if (!isBack && !pointing) setPlusEdge(ed.id)
                      }}
                      onPointerLeave={() => (edgeLeave.current = setTimeout(() => setPlusEdge((x) => (x === ed.id ? null : x)), 350))}
                      onPointerDown={(e) => {
                        e.stopPropagation()
                        setSel({ edge: ed.id })
                      }}
                    />
                    {(ed.label || (isBack && reps && reps > 1)) &&
                      (() => {
                        const text = [ed.label, isBack && reps && reps > 1 ? `×${reps}` : ''].filter(Boolean).join(' ')
                        const w = tagW(text)
                        return (
                          <g className={`wf-edge-tag ${edgeTone(ed.label) || (isBack ? 'no' : '')}`} transform={`translate(${p.mid.x + (isBack ? 6 : 8)} ${p.mid.y - 10})`}>
                            <rect width={w} height={20} rx={10} />
                            <text x={w / 2} y={14}>
                              {text}
                            </text>
                          </g>
                        )
                      })()}
                  </g>
                )
              })}
              {linking &&
                (() => {
                  const a = pos(linking.from)
                  return a ? <path className="wf-edge-draft" d={`M ${a.x + NODE_W / 2} ${a.y + NODE_H} L ${linking.x} ${linking.y}`} /> : null
                })()}
              {moveTarget &&
                (() => {
                  const a = pos(moveTarget.from)
                  const z = pos(moveTarget.to)
                  if (!a || !z) return null
                  const x1 = a.x + NODE_W / 2
                  const y1 = a.y + NODE_H
                  const x2 = z.x + NODE_W / 2
                  const y2 = z.y
                  return (
                    <g className="wf-move-target">
                      <path d={`M ${x1} ${y1} L ${x2} ${y2}`} />
                      <circle cx={(x1 + x2) / 2} cy={(y1 + y2) / 2} r="7" />
                    </g>
                  )
                })()}
            </svg>
            {plusEdge &&
              !pointing &&
              (() => {
                const ed = shown!.edges.find((x) => x.id === plusEdge)
                const a = ed ? pos(ed.from) : undefined
                const z = ed ? pos(ed.to) : undefined
                if (!ed || !a || !z) return null
                const mid = edgePath(a, z, false).mid
                return (
                  <button
                    className="wf-edge-plus"
                    style={{ left: mid.x, top: mid.y }}
                    title="Add a step on this line"
                    aria-label="Add a step on this line"
                    onPointerEnter={() => edgeLeave.current && clearTimeout(edgeLeave.current)}
                    onPointerLeave={() => setPlusEdge(null)}
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={() => insertOn(ed.id)}
                  >
                    +
                  </button>
                )
              })()}
            {addSpot && (
              <button className="wf-add-here" style={{ left: addSpot.x, top: addSpot.y }} title="Add a step here" aria-label="Add a step here" onPointerDown={(e) => e.stopPropagation()} onClick={addHere}>
                +
              </button>
            )}
            {f.ghosts
              .filter((g) => g.until > now)
              .map((g) => (
                <div key={`ghost-${g.node.id}`} className={`wf-node kind-${g.node.kind} leave`} style={{ transform: `translate(${g.at.x}px, ${g.at.y}px)` }}>
                  <div className="wf-node-label">{g.node.label}</div>
                </div>
              ))}
            {shown!.nodes.map((n) => {
              const p = pos(n.id)
              if (!p) return null
              const d = delay(f.nodes, n.id)
              const pulse = delay(f.pulse, n.id)
              const over = stepOverline(n)
              // on Plotter's way, how Plotter acts on each step leads its line (unset: it offers)
              const acts = wf.kind === 'way' && n.kind !== 'start' && n.kind !== 'end' ? WAY_ACTS.find((a) => a.acts === (n.acts ?? 'offer')) : undefined
              const goal = n.kind === 'end'
              // the goal shows what the whole path takes, once it is measured
              const m: WorkflowMeasures | undefined = goal ? (t.measured ? { minutes: t.minutes, cost: t.cost, ...(t.quality ? { quality: t.quality } : {}) } : undefined) : n.measures
              return (
                <div
                  key={n.id}
                  data-node={n.id}
                  className={`wf-node kind-${n.kind} ${liveIds && !liveIds.has(n.id) ? 'crossed' : ''} ${d !== undefined ? 'enter' : ''} ${pulse !== undefined && d === undefined ? 'pulse' : ''} ${sel?.node === n.id ? 'sel' : ''} ${picked === n.id ? 'picked' : ''} ${affected.has(n.id) ? `affected ${affected.get(n.id)!.gone ? 'gone' : ''}` : ''} ${n.pos ? 'pinned' : ''} ${pointedIds.has(n.id) ? 'pointed' : ''} ${questOf.has(n.id) ? `quest ${questOf.get(n.id)!.now ? 'quest-now' : ''}` : ''} ${cleared.has(n.id) ? 'quest-done' : ''} ${span && !span.nodes.has(n.id) ? 'run-fade' : ''} ${following ? (runAt === n.id ? `run-now ${following.steps[n.id]?.wait === 'stuck' ? 'run-stuck' : following.steps[n.id]?.checks?.at(-1)?.verdict === 'not_yet' ? 'run-notyet' : ''}` : following.steps[n.id]?.state === 'done' ? 'run-done' : following.steps[n.id]?.state === 'skipped' ? 'run-skip' : 'run-fade') : ''}`}
                  style={{ transform: `translate(${p.x}px, ${p.y}px)`, ...(d !== undefined ? { ['--d' as string]: `${d}ms` } : pulse !== undefined ? { ['--d' as string]: `${pulse}ms` } : {}) }}
                  onPointerDown={(e) => onNodeDown(e, n)}
                  onPointerEnter={() => hoverLines(n.id, true)}
                  onPointerLeave={() => hoverLines(n.id, false)}
                  onDoubleClick={() => !pointing && setRenaming(n.id)}
                >
                  {affected.has(n.id) && <span className="wf-affect-tag">{affected.get(n.id)!.tag}</span>}
                  {questOf.has(n.id) && (
                    <>
                      {questOf.get(n.id)!.now && <span className="wf-quest-ring" aria-hidden="true" />}
                      <span className="wf-quest-tag">{questOf.get(n.id)!.tag}</span>
                    </>
                  )}
                  {cleared.has(n.id) && (
                    <span className="wf-quest-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                  {following && runAt === n.id && <span className="wf-quest-ring" aria-hidden="true" />}
                  {following && runAt === n.id && following.steps[n.id]?.wait === 'you' ? (
                    <span className="wf-run-mark you" title="Waiting for your word">
                      You
                    </span>
                  ) : following && runAt === n.id && (following.steps[n.id]?.wait === 'stuck' || following.steps[n.id]?.checks?.at(-1)?.verdict === 'not_yet') ? (
                    <span className={`wf-run-mark ${following.steps[n.id]?.wait === 'stuck' ? 'stuck' : ''}`} title={`${following.steps[n.id]?.wait === 'stuck' ? 'Needs you: still not right' : 'Not yet'}: ${following.steps[n.id]!.checks?.at(-1)?.why ?? ''}`}>
                      !
                    </span>
                  ) : null}
                  {following?.detours?.some((x) => x.from === n.id) && (
                    <span className="wf-run-fixes">
                      {following.detours
                        .filter((x) => x.from === n.id)
                        .slice(-2)
                        .map((x) => (
                          <span key={x.id} className={`wf-run-fix ${following.at === x.id ? 'now' : following.steps[x.id]?.state === 'done' ? 'done' : ''}`} title="A fix step for this run only">
                            + Fix: {x.label}
                          </span>
                        ))}
                    </span>
                  )}
                  {following && runAt !== n.id && following.steps[n.id]?.state === 'done' && (
                    <span className="wf-run-check" aria-hidden="true">
                      ✓
                    </span>
                  )}
                  {n.roles && n.roles.length > 0 && (
                    <span className="wf-node-faces">
                      <StepFaces n={n} roles={roles} size={18} plotter={false} />
                    </span>
                  )}
                  {whole && crossedOut(whole, n.id).length > 0 && (
                    <button className="wf-tried" title="Ways tried here and crossed out" onPointerDown={(e) => e.stopPropagation()} onClick={() => setSel({ node: n.id })}>
                      {crossedOut(whole, n.id).length} tried
                    </button>
                  )}
                  <StepMark n={n} num={nums.get(n.id)} />
                  <div className="wf-node-body">
                    {(over || acts) && (
                      <div className="wf-node-over">
                        {acts && (
                          <span className={`wf-acts ${acts.acts}`} title={acts.tip}>
                            {acts.name}
                          </span>
                        )}
                        {acts && over ? ' · ' : ''}
                        {over}
                      </div>
                    )}
                    {renaming === n.id ? (
                      <input
                        className="wf-node-input"
                        autoFocus
                        defaultValue={n.label === 'New step' ? '' : n.label}
                        placeholder="Name this step"
                        onFocus={(e) => e.target.select()}
                        onBlur={(e) => {
                          const v = e.target.value.trim()
                          if (v && v !== n.label) void apply([{ op: 'update', copyId: copy.id, nodeId: n.id, patch: { label: v } }])
                          setRenaming(null)
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') (e.target as HTMLInputElement).blur()
                          if (e.key === 'Escape') setRenaming(null)
                        }}
                      />
                    ) : (
                      <div className="wf-node-label">{n.label}</div>
                    )}
                    {m && (m.minutes !== undefined || m.cost !== undefined || m.quality || (m.repeats ?? 1) > 1) && (
                      <div className="wf-badges">
                        {m.minutes !== undefined && (
                          <span className={goal ? '' : `o-${fromOf(m, 'minutes')}`} title={goal ? 'Time for the whole path' : `Time, hands-on, each time it is done: ${originWords(m, 'minutes')}`}>
                            ⏱ {minutesLabel(m.minutes)}
                            {!goal && <OriginMark m={m} f="minutes" />}
                          </span>
                        )}
                        {m.cost !== undefined && (
                          <span className={goal ? '' : `o-${fromOf(m, 'cost')}`} title={goal ? 'Cost of the whole path' : `Cost each time it is done: ${originWords(m, 'cost')}`}>
                            {costLabel(m.cost)}
                            {!goal && <OriginMark m={m} f="cost" />}
                          </span>
                        )}
                        {m.quality ? <Stars q={m.quality} why={goal ? 'average of the steps' : [m.qualityWhy, originWords(m, 'quality')].filter(Boolean).join('; ')} yours={!goal && fromOf(m, 'quality') === 'yours'} /> : null}
                        {(m.repeats ?? 1) > 1 && (
                          <span className={`wf-reps ${goal ? '' : `o-${fromOf(m, 'repeats')}`}`} title={`Done ${m.repeats} times in one run (back-and-forth): ${originWords(m, 'repeats')}`}>
                            ×{m.repeats}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {goal && d !== undefined && (
                    <span className="wf-sparks" aria-hidden="true">
                      {Array.from({ length: 8 }, (_, i) => (
                        <i key={i} style={{ ['--a' as string]: `${i * 45 + 22}deg` }} />
                      ))}
                    </span>
                  )}
                  {n.ideas && n.ideas.length > 0 && (
                    <button
                      className="wf-ideas-badge"
                      title={`Ideas: ${n.ideas.map((i) => i.name).join(', ')}`}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => (e.stopPropagation(), setSel({ node: n.id, tab: 'ideas' }))}
                    >
                      <Bulb size={11} />
                      {n.ideas.length}
                    </button>
                  )}
                  <button className="wf-plus" title="Add the next step (or drag to another step to link them)" onPointerDown={(e) => onPlusDown(e, n)}>
                    +
                  </button>
                </div>
              )
            })}
          </div>
          {!copy.nodes.length && (
            <div className="wf-empty-diagram">
              <p>No steps yet. Ask the Workflow mapper in the chat, or start drawing.</p>
              <button className="btn small" onClick={addFirst}>
                Add the first step
              </button>
            </div>
          )}
          {box && <div className="wf-marquee" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />}
          {bursts.map((b) => (
            <span key={b.id} className={`wf-burst ${b.on ? 'on' : ''}`} style={{ left: b.x, top: b.y }} aria-hidden="true">
              {b.on && Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45 + (b.id % 2) * 22}deg` }} />)}
            </span>
          ))}
          {pointing && (
            <div className="wf-float wf-pointbar" role="status">
              <PointGlyph size={14} />
              <span>{pointedIds.size ? `${pointedIds.size} step${pointedIds.size > 1 ? 's' : ''} picked` : 'Click steps, or drag a box around them'}</span>
              {pointedIds.size > 0 && (
                <button className="link muted" onClick={() => pointAt([])}>
                  Clear
                </button>
              )}
              <button
                className="btn small primary"
                onClick={() => {
                  setPointing(false)
                  if (full) onFull?.(false)
                  askerOf(target.id)?.fill('')
                }}
              >
                Done
              </button>
            </div>
          )}
          <div className="wf-float wf-viewbtns">
            {canAsk && (
              <button
                className={`canvas-btn wf-point-btn ${pointing ? 'on' : ''}`}
                title={pointing ? 'Stop pointing (Esc)' : 'Point at steps to ask the mapper about them: click steps, or drag a box around them'}
                aria-pressed={pointing}
                onClick={() => {
                  setSel(null)
                  setPicked(null)
                  setPointing(!pointing)
                }}
              >
                <PointGlyph size={14} />
                Point
              </button>
            )}
            <button className="canvas-btn" title="Show the whole workflow" onClick={() => fitAll()}>
              Fit all
            </button>
          </div>
          {selNode && <Inspector key={`${selNode.id}-${sel?.tab ?? ''}-${selNode.label}`} node={selNode} copy={copy} way={wf.kind === 'way'} tried={whole ? { list: crossedOut(whole, selNode.id), shown: reveal, onShow: () => setReveal(!reveal), onBack: (edgeId) => void apply([{ op: 'edge', copyId: copy.id, edgeId, patch: { crossed: null } }]) } : undefined} isPlan={isPlan} onAskIdeas={canAsk ? () => askIdeas(`Ideas for "${selNode.label}": `) : undefined} onTry={(idea) => tryIdea(selNode.id, idea)} onFocusIdea={(ideaId) => setSel({ node: selNode.id, tab: 'ideas', idea: ideaId })} {...(sel?.tab ? { startTab: sel.tab } : {})} {...(sel?.idea ? { focusIdea: sel.idea } : {})} onApply={(patch) => void apply([{ op: 'update', copyId: copy.id, nodeId: selNode.id, patch }])} onRemove={() => (void apply([{ op: 'remove', copyId: copy.id, nodeId: selNode.id }]), setSel(null))} onUnpin={() => void apply([{ op: 'move', copyId: copy.id, nodeId: selNode.id, pos: null }])} onClose={() => setSel(null)} {...(following ? { run: { notes: following.steps[selNode.id]?.notes ?? [], checks: following.steps[selNode.id]?.checks ?? [], here: runAt === selNode.id, go: () => void api.workflow.follow(wf.id, { kind: 'move', runId: following.id, to: selNode.id }) } } : {})} />}
          {selEdge && (
            <div className="wf-float wf-edgebar">
              <input
                key={selEdge.id}
                defaultValue={selEdge.label ?? ''}
                placeholder="Label (e.g. yes, fix needed)"
                onBlur={(e) => e.target.value.trim() !== (selEdge.label ?? '') && void apply([{ op: 'edge', copyId: copy.id, edgeId: selEdge.id, patch: { label: e.target.value } }])}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
              <label>
                <input type="checkbox" checked={!!selEdge.loop} onChange={(e) => void apply([{ op: 'edge', copyId: copy.id, edgeId: selEdge.id, patch: { loop: e.target.checked } }])} /> Back-and-forth
              </label>
              <button className="link danger" onClick={() => (void apply([{ op: 'disconnect', copyId: copy.id, edgeId: selEdge.id }]), setSel(null))}>
                Remove link
              </button>
            </div>
          )}
        </div>
          <IdeasRail copy={shown!} nums={nums} onAsk={canAsk ? () => askIdeas('More ideas for this workflow: ') : undefined} {...((picked ?? sel?.node) ? { current: (picked ?? sel?.node)! } : {})} {...(sel?.idea ? { currentIdea: sel.idea } : {})} onPick={goTo} onPickIdea={(id, ideaId) => goTo(id, ideaId)} />
        </div>
      )}
    </aside>
  )
}

/** One step in full: what it is, about how long, how much and how good, and the ideas for it. */
/**
 * What proves a step worked and how it is checked: its type of proof (from its kind unless set), and your word and
 * tries for this step only (blank: as set for that type of proof in Settings, shown as the choice's name).
 */
function ProofPicks({ node, onApply }: { node: WorkflowNode; onApply: (patch: Partial<WorkflowNode>) => void }): React.JSX.Element {
  const rules = useProofRules()
  const kind = proofKindOf(node)
  const set = ruleFor({ ...node, rule: undefined }, rules)
  const own = (patch: Partial<ProofRule>): void => {
    const next = { ...(node.rule ?? {}), ...patch }
    for (const k of Object.keys(next) as (keyof ProofRule)[]) if (next[k] === undefined) delete next[k]
    // null clears it (an update drops null and empty fields; undefined would not reach main at all)
    onApply({ rule: Object.keys(next).length ? next : (null as unknown as undefined) })
  }
  const fixed = kind === 'decision' || kind === 'user'
  return (
    <div className="wf-ins-grid wf-ins-proof">
      <label>
        Proof
        <select value={node.proof ?? ''} onChange={(e) => onApply({ proof: e.target.value as ProofKind })}>
          <option value="">{PROOF_KINDS.find((k) => k.kind === proofKindOf({ ...node, proof: undefined }))!.label} (by its kind)</option>
          {PROOF_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
      </label>
      {!fixed && (
        <label>
          Your word
          <select value={node.rule?.signOff ?? ''} onChange={(e) => own({ signOff: (e.target.value || undefined) as ProofRule['signOff'] | undefined })}>
            <option value="">{SIGN_OFF_LABEL[set.signOff]} (as set)</option>
            {(['none', 'after', 'only'] as const).map((v) => (
              <option key={v} value={v}>
                {SIGN_OFF_LABEL[v]}
              </option>
            ))}
          </select>
        </label>
      )}
      {!fixed && (
        <label title="How many times the roles fix it themselves before you are told">
          Tries
          <select value={node.rule?.tries ?? ''} onChange={(e) => own({ tries: e.target.value === '' ? undefined : Number(e.target.value) })}>
            <option value="">{set.tries} (as set)</option>
            {[0, 1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
      )}
    </div>
  )
}

function Inspector({ node, copy, way = false, tried, isPlan = false, startTab = 'details', focusIdea, onApply, onRemove, onUnpin, onClose, onTry, onFocusIdea, onAskIdeas, run }: { node: WorkflowNode; copy?: WorkflowCopy; way?: boolean; tried?: { list: { edge: WorkflowEdge; to?: WorkflowNode }[]; shown: boolean; onShow: () => void; onBack: (edgeId: string) => void } | undefined; isPlan?: boolean; startTab?: 'details' | 'ideas'; focusIdea?: string; onApply: (patch: Partial<WorkflowNode>) => void; onRemove: () => void; onUnpin?: () => void; onClose: () => void; onTry?: (idea: WorkflowIdea) => void; onFocusIdea?: (ideaId: string) => void; onAskIdeas?: (() => void) | undefined; run?: { notes: { text: string; at: number; by: string }[]; checks: StepCheck[]; here: boolean; go: () => void } }): React.JSX.Element {
  const roles = useContext(RolesContext).filter((r) => !r.builtin && !r.retired)
  // the step's details, and its ideas on a tab of their own
  const [tab, setTab] = useState<'details' | 'ideas'>(startTab)
  // the idea picked (in the list, or here) is brought into view once, when it changes (the card can be scrolled freely)
  const cardRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (focusIdea) cardRef.current?.querySelector(`[data-idea="${focusIdea}"]`)?.scrollIntoView({ block: 'nearest' })
  }, [focusIdea])
  const m = node.measures ?? {}
  const text = (k: 'label' | 'who' | 'tool' | 'note' | 'doneWhen' | 'ask', v: string): void => {
    if ((node[k] ?? '') !== v.trim()) onApply({ [k]: v.trim() } as Partial<WorkflowNode>)
  }
  const measure = (patch: Partial<WorkflowMeasures>): void => {
    const next = { ...m, ...patch }
    for (const k of Object.keys(next) as (keyof WorkflowMeasures)[]) if (next[k] === undefined || next[k] === '' || (typeof next[k] === 'number' && isNaN(next[k] as number))) delete next[k]
    onApply({ measures: next })
  }
  const numIn = (v: string): number | undefined => (v.trim() === '' ? undefined : Number(v))
  const [idea, setIdea] = useState<{ name: string; kind: WorkflowIdeaKind; why: string; link: string } | null>(null)
  return (
    <div className="wf-float wf-inspector" ref={cardRef} onPointerDown={(e) => e.stopPropagation()}>
      <div className="wf-ins-head">
        <input className="wf-ins-name" defaultValue={node.label} onBlur={(e) => e.target.value.trim() && text('label', e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        <select value={node.kind} onChange={(e) => onApply({ kind: e.target.value as WorkflowNodeKind })}>
          {NODE_KINDS.map((k) => (
            <option key={k.kind} value={k.kind}>
              {k.label}
            </option>
          ))}
        </select>
        <button className="canvas-btn close" title="Close" onClick={onClose}>
          ×
        </button>
      </div>
      <div className="wf-ins-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'details'} className={tab === 'details' ? 'on' : ''} onClick={() => setTab('details')}>
          Details
        </button>
        <button role="tab" aria-selected={tab === 'ideas'} className={tab === 'ideas' ? 'on' : ''} onClick={() => setTab('ideas')}>
          <Bulb size={12} />
          Ideas
          {(node.ideas ?? []).length > 0 && <span className="wf-ins-count">{node.ideas!.length}</span>}
        </button>
      </div>
      {tab === 'details' && (
      <>
      {tried && tried.list.length > 0 && (
        <div className="wf-ins-wide wf-tried-list">
          <span className="wf-ins-lab">
            Tried here
            <button className="link" onClick={tried.onShow}>
              {tried.shown ? 'Hide on the map' : 'Show on the map'}
            </button>
          </span>
          {tried.list.map((t) => (
            <div key={t.edge.id} className="wf-tried-row">
              <span>
                <s>{t.edge.label || t.to?.label || 'A way'}</s>
                <span className="wf-tried-why">
                  {t.edge.crossed!.why}
                  {t.edge.crossed!.unless ? ` · worth trying again if ${t.edge.crossed!.unless}` : ''}
                </span>
              </span>
              <button className="btn small" onClick={() => tried.onBack(t.edge.id)}>
                Try it again
              </button>
            </div>
          ))}
        </div>
      )}
      {way && node.kind !== 'start' && node.kind !== 'end' && (
        <div className="wf-ins-wide wf-ins-way">
          <span className="wf-ins-lab">Plotter</span>
          <div className="segmented" role="radiogroup" aria-label="How Plotter acts on it">
            {WAY_ACTS.map((a) => (
              <button key={a.acts} role="radio" aria-checked={(node.acts ?? 'offer') === a.acts} className={(node.acts ?? 'offer') === a.acts ? 'on' : ''} title={a.tip} onClick={() => (node.acts ?? 'offer') !== a.acts && onApply({ acts: a.acts as WayActs })}>
                {a.name}
              </button>
            ))}
          </div>
          <label>
            Ticked by
            <select value={node.piece ?? ''} onChange={(e) => onApply({ piece: (e.target.value || null) as WayPiece })}>
              <option value="">Only your mark</option>
              {(Object.keys(WAY_PIECE_NAMES) as WayPiece[]).map((p) => (
                <option key={p} value={p}>
                  {WAY_PIECE_NAMES[p]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Do it sends
            <textarea rows={2} defaultValue={node.ask ?? ''} onBlur={(e) => text('ask', e.target.value)} />
          </label>
        </div>
      )}
      <div className="wf-ins-grid">
        <label>
          Who
          <input defaultValue={node.who ?? ''} placeholder="e.g. you, a designer" onBlur={(e) => text('who', e.target.value)} />
        </label>
        <label>
          Tool
          <input defaultValue={node.tool ?? ''} placeholder="e.g. pencil, Aseprite" onBlur={(e) => text('tool', e.target.value)} />
        </label>
        {!way && (
          <>
        <label>
          <span className="wf-ins-lab">
            Minutes <OriginTag m={m} f="minutes" />
          </span>
          <input type="number" min={0} step="any" defaultValue={m.minutes ?? ''} onBlur={(e) => numIn(e.target.value) !== m.minutes && measure({ minutes: numIn(e.target.value) })} />
        </label>
        <label>
          <span className="wf-ins-lab">
            Cost ($) <OriginTag m={m} f="cost" />
          </span>
          <input type="number" min={0} step="any" defaultValue={m.cost ?? ''} onBlur={(e) => numIn(e.target.value) !== m.cost && measure({ cost: numIn(e.target.value) })} />
        </label>
        <label>
          <span className="wf-ins-lab">
            Quality <OriginTag m={m} f="quality" />
          </span>
          <select value={m.quality ?? ''} onChange={(e) => measure({ quality: numIn(e.target.value) })}>
            <option value="">–</option>
            {[1, 2, 3, 4, 5].map((q) => (
              <option key={q} value={q}>
                {'★'.repeat(q)}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="wf-ins-lab">
            Repeats <OriginTag m={m} f="repeats" />
          </span>
          <input type="number" min={1} defaultValue={m.repeats ?? ''} placeholder="1" onBlur={(e) => numIn(e.target.value) !== m.repeats && measure({ repeats: numIn(e.target.value) })} />
        </label>
          </>
        )}
      </div>
      {!way && (
        <label className="wf-ins-wide">
          Why this quality
          <input defaultValue={m.qualityWhy ?? ''} onBlur={(e) => e.target.value.trim() !== (m.qualityWhy ?? '') && measure({ qualityWhy: e.target.value.trim() || undefined })} />
        </label>
      )}
      <div className="wf-ins-wide wf-ins-roles">
        <span className="wf-ins-lab">Works it</span>
        <span className="wf-role-picks">
          {[{ id: YOU, name: 'You' }, ...roles].map((r) => {
            const on = (node.roles ?? []).includes(r.id)
            return (
              <button key={r.id} className={`wf-role-pick ${on ? 'on' : ''}`} aria-pressed={on} title={on ? `${r.name} works it` : `Give it to ${r.name}`} onClick={() => onApply({ roles: on ? (node.roles ?? []).filter((x) => x !== r.id) : [...(node.roles ?? []), r.id] })}>
                {'identity' in r ? <RoleBot identity={r.identity} replies={r.replies} size={18} /> : null}
                {r.name}
              </button>
            )
          })}
        </span>
      </div>
      {node.tips && node.tips.length > 0 && (
        <div className="wf-ins-wide wf-ins-tips">
          <span className="wf-ins-lab">Tips</span>
          {node.tips.map((t, i) => (
            <p key={i}>
              {t.text}
              {t.when && <span className="muted"> · when {t.when}</span>}
              {t.source && (
                <a href={t.source.url} target="_blank" rel="noreferrer">
                  {t.source.title}
                </a>
              )}
            </p>
          ))}
        </div>
      )}
      {node.kind !== 'start' && node.kind !== 'end' && (
        <label className="wf-ins-wide">
          Done when
          <input defaultValue={node.doneWhen ?? ''} placeholder="e.g. post drafted, under 100 words" onBlur={(e) => text('doneWhen', e.target.value)} />
        </label>
      )}
      {!way && node.kind !== 'start' && node.kind !== 'end' && <ProofPicks node={node} onApply={onApply} />}
      <label className="wf-ins-wide">
        Note
        <textarea rows={2} defaultValue={node.note ?? ''} onBlur={(e) => text('note', e.target.value)} />
      </label>
      {run && (
        <div className="wf-ins-wide wf-ins-run">
          {run.notes.length + run.checks.length > 0 && <span className="wf-ins-lab">While doing it</span>}
          {[...run.notes.map((x) => ({ at: x.at, text: x.text })), ...run.checks.map((k) => ({ at: k.at, verdict: k.verdict, text: [k.why, ...(k.missing ?? [])].join(' · ') }))]
            .sort((a, b) => a.at - b.at)
            .map((x) => (
              <p key={x.at}>
                {'verdict' in x && <b className={`wf-ins-verdict ${x.verdict}`}>{x.verdict === 'done' ? 'Done' : x.verdict === 'not_yet' ? 'Not yet' : 'Changed'}</b>}
                {x.text}
              </p>
            ))}
          {!run.here && (
            <button className="btn small" onClick={run.go}>
              Go here
            </button>
          )}
        </div>
      )}
      <div className="wf-ins-foot">
        {node.pos && onUnpin && (
          <button className="link" title="It was dragged out of place: back to where the layout puts it" onClick={onUnpin}>
            Put back in line
          </button>
        )}
        <button className="link danger wf-ins-remove" onClick={onRemove}>
          Remove step
        </button>
      </div>
      </>
      )}
      {tab === 'ideas' && (
      <div className="wf-ideas">
        {!(node.ideas ?? []).length && !idea && <p className="wf-ideas-none">No ideas yet.</p>}
        {(node.ideas ?? []).map((i) => (
          <div key={i.id} data-idea={i.id} className={`wf-idea ${focusIdea === i.id ? 'on' : ''}`} onClick={(e) => !(e.target as HTMLElement).closest('a, button') && focusIdea !== i.id && onFocusIdea?.(i.id)}>
            <span className="wf-idea-kind">{IDEA_KINDS[i.kind]}</span>
            <b>{i.link ? <a href={i.link} target="_blank" rel="noreferrer">{i.name}</a> : i.name}</b>
            <span className="wf-idea-why">{i.why}</span>
            {copy && <IdeaTry node={node} idea={i} copy={copy} isPlan={isPlan} onTry={onTry} />}
            <button className="wf-idea-x" title="Remove this idea" onClick={() => onApply({ ideas: (node.ideas ?? []).filter((x) => x.id !== i.id) })}>
              ×
            </button>
          </div>
        ))}
        {idea && (
          <div className="wf-idea-new">
            <input autoFocus placeholder="Name (an app, a tool, a change)" value={idea.name} onChange={(e) => setIdea({ ...idea, name: e.target.value })} />
            <select value={idea.kind} onChange={(e) => setIdea({ ...idea, kind: e.target.value as WorkflowIdeaKind })}>
              {(Object.keys(IDEA_KINDS) as WorkflowIdeaKind[]).map((k) => (
                <option key={k} value={k}>
                  {IDEA_KINDS[k]}
                </option>
              ))}
            </select>
            <input placeholder="What it would do here" value={idea.why} onChange={(e) => setIdea({ ...idea, why: e.target.value })} />
            <input placeholder="Link (optional)" value={idea.link} onChange={(e) => setIdea({ ...idea, link: e.target.value })} />
            <div className="wf-idea-acts">
              <button className="link muted" onClick={() => setIdea(null)}>
                Cancel
              </button>
              <button
                className="btn small"
                disabled={!idea.name.trim()}
                onClick={() => {
                  const add: WorkflowIdea = { id: '', kind: idea.kind, name: idea.name.trim(), why: idea.why.trim(), ...(/^https?:\/\//.test(idea.link.trim()) ? { link: idea.link.trim() } : {}) }
                  onApply({ ideas: [...(node.ideas ?? []), add] })
                  setIdea(null)
                }}
              >
                Add idea
              </button>
            </div>
          </div>
        )}
        {!idea && onAskIdeas && (
          <div className="wf-ideas-asks">
            <button className="wf-ask-ideas" title="Start a message to the mapper about this step: say what you are after and send" onClick={onAskIdeas}>
              <ChatGlyph />
              Ask for ideas
            </button>
            <button className="link muted wf-ideas-add" onClick={() => setIdea({ name: '', kind: 'app', why: '', link: '' })}>
              or add one yourself
            </button>
          </div>
        )}
        {!idea && !onAskIdeas && (
          <button className="link wf-ideas-add" onClick={() => setIdea({ name: '', kind: 'app', why: '', link: '' })}>
            + Add an idea
          </button>
        )}
      </div>
      )}
    </div>
  )
}

/** The copies side by side: total time (with repeats), cost, quality, steps, and how each differs from the first. */
function Compare({ wf, onOpen, onRemove }: { wf: Workflow; onOpen: (id: string) => void; onRemove: (id: string) => void }): React.JSX.Element {
  const rows = wf.copies.map((c) => ({ c, t: totals(c) }))
  const first = rows[0]!.t
  const diff = (a: number, b: number, fmt: (n: number) => string, lowerIsBetter = true): React.ReactNode => {
    if (!a || a === b) return null
    // nothing to compare with (the first copy is free, or not measured): say how much it adds
    if (!b) return <span className={`wf-diff ${lowerIsBetter ? 'bad' : 'good'}`}>+{fmt(a)}</span>
    const better = lowerIsBetter ? a < b : a > b
    const pct = Math.round(((a - b) / b) * 100)
    return (
      <span className={`wf-diff ${better ? 'good' : 'bad'}`}>
        {pct > 0 ? '+' : ''}
        {pct}% ({fmt(Math.abs(a - b))})
      </span>
    )
  }
  const top = { steps: Math.max(1, ...rows.map((r) => r.t.steps)), minutes: Math.max(1, ...rows.map((r) => r.t.minutes)), cost: Math.max(0.0001, ...rows.map((r) => r.t.cost)) }
  const least = (k: 'steps' | 'minutes' | 'cost', v: number): boolean => rows.length > 1 && v > 0 && v === Math.min(...rows.map((r) => r.t[k]).filter((x) => x > 0))
  return (
    <div className="wf-compare">
      <table title="Estimates until a plan is tried">
        <thead>
          <tr>
            <th />
            {rows.map(({ c }) => (
              <th key={c.id}>
                <button className="link" onClick={() => onOpen(c.id)}>
                  {c.name}
                </button>
                {c.about && <small>{c.about}</small>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Steps</td>
            {rows.map(({ c, t }, i) => (
              <td key={c.id}>
                <CellBar value={t.steps} top={top.steps} best={least('steps', t.steps)} />
                {t.steps} {i > 0 && diff(t.steps, first.steps, String)}
              </td>
            ))}
          </tr>
          <tr>
            <td>Time</td>
            {rows.map(({ c, t }, i) => (
              <td key={c.id}>
                {t.measured > 0 && <CellBar value={t.minutes} top={top.minutes} best={least('minutes', t.minutes)} />}
                {t.measured ? minutesLabel(t.minutes) : '–'} {i > 0 && diff(t.minutes, first.minutes, minutesLabel)}
                {c.tried?.minutes !== undefined && <small className="wf-tried">tried: {minutesLabel(c.tried.minutes)}</small>}
              </td>
            ))}
          </tr>
          <tr>
            <td>Cost</td>
            {rows.map(({ c, t }, i) => (
              <td key={c.id}>
                {t.measured > 0 && <CellBar value={t.cost} top={top.cost} best={least('cost', t.cost)} />}
                {t.measured ? costLabel(t.cost) : '–'} {i > 0 && diff(t.cost, first.cost, costLabel)}
                {c.tried?.cost !== undefined && <small className="wf-tried">tried: {costLabel(c.tried.cost)}</small>}
              </td>
            ))}
          </tr>
          <tr>
            <td>Quality</td>
            {rows.map(({ c, t }, i) => (
              <td key={c.id}>
                {t.quality ? `★${t.quality} (weakest ★${t.weakest})` : '–'} {i > 0 && diff(t.quality, first.quality, (n) => n.toFixed(1), false)}
                {c.tried?.quality !== undefined && <small className="wf-tried">tried: ★{c.tried.quality}</small>}
              </td>
            ))}
          </tr>
          <tr>
            <td>Measured</td>
            {rows.map(({ c, t }) => (
              <td key={c.id} title={`${t.measured} of ${t.steps} steps measured`}>
                <span className="wf-measured">
                  <Ring part={t.measured} whole={t.steps} size={22} />
                  {t.measured}/{t.steps}
                </span>
              </td>
            ))}
          </tr>
          <tr>
            <td />
            {rows.map(({ c }, i) => (
              <td key={c.id}>
                {i > 0 && (
                  <button className="link muted" onClick={() => onRemove(c.id)}>
                    Remove copy
                  </button>
                )}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  )
}

/** A project's or company's workflows, as cards: each opens beside its chat. And a way to open a saved file. */
/** The workflow check: one press checks every workflow for steps to merge or split; each change waits for Apply or Dismiss. */
function WorkflowCheckPanel(): React.JSX.Element {
  const [check, setCheck] = useState<WorkflowCheck | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => {
    const load = (): void => void api.workflow.check().then(setCheck).catch(() => undefined)
    load()
    return api.workflow.onOps(load)
  }, [])
  const clean = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
  const run = async (): Promise<void> => {
    setBusy(true)
    setError('')
    try {
      setCheck(await api.workflow.runCheck())
    } catch (e) {
      setError(clean(e))
    } finally {
      setBusy(false)
    }
  }
  // the card goes at once; the change is made (or dropped) after, and comes back if that fails
  const act = async (id: string, yes: boolean): Promise<void> => {
    setError('')
    setCheck((c) => c && { ...c, changes: c.changes.filter((x) => x.id !== id) })
    try {
      setCheck(await (yes ? api.workflow.applyChange(id) : api.workflow.dismissChange(id)))
    } catch (e) {
      setError(clean(e))
      void api.workflow.check().then(setCheck).catch(() => undefined)
    }
  }
  const changes = check?.changes ?? []
  return (
    <div className="wf-check">
      <div className="wf-check-head">
        <button className="btn small" onClick={() => void run()} disabled={busy}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 7h6M4 17h6M14 7h6M14 17h6M10 7c2 0 2 10 4 10M10 17c2 0 2-10 4-10" />
          </svg>
          {busy ? 'Checking…' : 'Check steps'}
        </button>
        {check && !busy && !changes.length && <span className="wf-check-none">Nothing to merge or split</span>}
      </div>
      {error && <p className="wf-check-error">{error}</p>}
      {changes.length > 0 && (
        <div className="wf-check-list">
          {changes.map((ch) => (
            <div key={ch.id} className="wf-change" data-kind={ch.kind}>
              <span className="wf-change-kind">{ch.kind === 'merge' ? 'Merge' : 'Split'}</span>
              <div className="wf-change-main">
                <span className="wf-change-steps">
                  {ch.steps.map((x) => (
                    <span key={x.id} className="wf-change-step was">
                      {x.label}
                    </span>
                  ))}
                  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14M13 6l6 6-6 6" />
                  </svg>
                  {ch.into.map((x, i) => (
                    <span key={i} className="wf-change-step" title={x.doneWhen ? `Done when: ${x.doneWhen}` : undefined}>
                      {x.label}
                      {x.tips.length > 0 && <small>{x.tips.length} {x.tips.length === 1 ? 'tip' : 'tips'}</small>}
                    </span>
                  ))}
                </span>
                <span className="wf-change-why">
                  <b>{ch.workflowTitle}</b> · {ch.why}
                </span>
              </div>
              <div className="wf-change-acts">
                <button className="btn small primary" onClick={() => void act(ch.id, true)}>
                  Apply
                </button>
                <button className="btn small ghost" onClick={() => void act(ch.id, false)}>
                  Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export function WorkflowList({ filter, projectId, onOpen, empty, check }: { filter: { projectId?: string; companyId?: string }; projectId?: string; onOpen: (w: WorkflowSummary) => void; empty?: string; check?: boolean }): React.JSX.Element {
  const [list, setList] = useState<WorkflowSummary[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const key = JSON.stringify(filter)
  const load = useCallback(() => void api.workflow.list(JSON.parse(key) as typeof filter).then(setList).catch(() => setList([])), [key])
  useEffect(() => {
    load()
    return api.workflow.onOps(() => load())
  }, [load])
  const openFile = async (file: File): Promise<void> => {
    try {
      const wf = await api.workflow.importFile(await file.text(), projectId)
      load()
      onOpen({ id: wf.id, title: wf.title, goal: wf.goal, copies: [], routes: [], updatedAt: wf.updatedAt })
    } catch (e) {
      alert(e instanceof Error ? e.message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '') : String(e))
    }
  }
  return (
    <>
    {check && !!list?.length && <WorkflowCheckPanel />}
    <div className="wf-list">
      {list && !list.length && <p className="muted">{empty ?? 'No workflows yet'}</p>}
      {(list ?? []).map((w) => {
        const main = w.copies[0]?.totals
        return (
          <div key={w.id} className="wf-card-wrap">
          <button className="wf-card" onClick={() => onOpen(w)}>
            <span className="wf-card-head">
              <MapperAvatar size={22} />
              <b>{w.title}</b>
            </span>
            {w.goal && (
              <span className="wf-card-goal" title={w.goal}>
                {w.goal}
              </span>
            )}
            <span className="wf-card-meta" title={w.chatTitle ? `In “${w.chatTitle}”` : undefined}>
              {main && main.steps > 0 && (
                <span className="wf-card-steps" title={`${main.steps} steps, ${main.measured} measured`}>
                  {Array.from({ length: Math.min(main.steps, 12) }, (_, i) => (
                    <i key={i} className={i < main.measured ? 'measured' : ''} />
                  ))}
                  {main.steps > 12 && <small>+{main.steps - 12}</small>}
                </span>
              )}
              {main?.measured ? (
                <>
                  <span className="wf-card-chip" title="Time">
                    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM12 7.5V12l3 2" /></svg>
                    {minutesLabel(main.minutes)}
                  </span>
                  <span className="wf-card-chip" title="Cost">
                    {costLabel(main.cost)}
                  </span>
                </>
              ) : null}
              {w.copies.length > 1 && (
                <span className="wf-card-chip" title={`${w.copies.length} copies to compare`}>
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true"><path d="M8.5 8.5h11v11h-11zM15.5 8.5v-4h-11v11h4" /></svg>
                  {w.copies.length}
                </span>
              )}
            </span>
          </button>
          {main && main.steps > 0 && (
            <FollowButton className="canvas-btn wf-follow wf-card-follow" title="Follow it while you work" label={`Follow ${w.title}`} onGo={() => onOpen(w)} ask={{ workflowId: w.id, ...(w.copies[0] ? { copyId: w.copies[0].id } : {}), ...(w.chatId ? { chatId: w.chatId } : {}) }} routes={w.routes}>
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" />
              </svg>
            </FollowButton>
          )}
          </div>
        )
      })}
      <input
        ref={fileRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void openFile(file)
        }}
      />
      <button className="link wf-open-file" onClick={() => fileRef.current?.click()}>
        Open a workflow file…
      </button>
    </div>
    </>
  )
}
