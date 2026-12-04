import { useEffect, useRef, useState } from 'react'
import { OVERSEER_IDENTITY, type RoleEntity } from '../../shared/api'
import { copyOf, crossedOut, firstStep, lastCheck, liveCopy, placeChecked, ruleFor, runPlace, waysOut, wayLabel, YOU, type FollowRun, type MapOffer, type RouteSummary, type ProofRules, type StepCheck, type Workflow, type WorkflowCopy, type WorkflowNode } from '../../shared/workflow'
import { RoleBot } from '@private/renderer/RoleBot'
import { SproutBot } from './SproutBot'

const api = window.plotter

/**
 * Following a workflow while doing the work: the run's state for a chat (or a diagram), the Next step card under the
 * chat, and the faces of who works a step. The run lives beside the map in main (followWorkflow); this keeps a copy
 * that answers at once and is corrected by every 'workflow:run' event.
 */

/** Asks the chat beside a diagram to follow it (the Follow buttons). The chat the workflow belongs to answers first. */
export const FOLLOW_EVENT = 'plotter-follow'
export type FollowAsk = { workflowId: string; copyId?: string; chatId?: string; routeId?: string; claimed: boolean }
let pending: FollowAsk | null = null
export function askFollow(d: Omit<FollowAsk, 'claimed'>): void {
  const ask: FollowAsk = { ...d, claimed: false }
  window.dispatchEvent(new CustomEvent<FollowAsk>(FOLLOW_EVENT, { detail: ask }))
  if (!ask.chatId) return
  // its chat may still be opening: it takes the ask when it loads, or any chat on screen does after a moment
  pending = ask
  window.setTimeout(() => {
    if (pending !== ask) return
    pending = null
    if (!ask.claimed) askFollow({ workflowId: ask.workflowId, ...(ask.copyId ? { copyId: ask.copyId } : {}), ...(ask.routeId ? { routeId: ask.routeId } : {}) })
  }, 1500)
}
/**
 * A Follow button: on a tree with more than one route, it first asks which (the most followed first, or Let Plotter
 * ask, where the AI asks at each fork); otherwise it follows at once.
 */
export function FollowButton({ ask, routes, className, title, label, onGo, children }: { ask: Omit<FollowAsk, 'claimed' | 'routeId'>; routes: RouteSummary[]; className: string; title: string; label?: string; onGo?: () => void; children: React.ReactNode }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLSpanElement>(null)
  const mine = routes.filter((r) => !ask.copyId || r.copyId === ask.copyId)
  const go = (routeId?: string): void => {
    setOpen(false)
    onGo?.()
    askFollow({ ...ask, ...(routeId ? { routeId } : {}) })
  }
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent): void => void (ref.current?.contains(e.target as Node) || setOpen(false))
    const esc = (e: KeyboardEvent): void => void (e.key === 'Escape' && setOpen(false))
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', esc)
    return () => (document.removeEventListener('pointerdown', away), document.removeEventListener('keydown', esc))
  }, [open])
  return (
    <span ref={ref} className="pop-anchor follow-pick">
      <button className={className} title={title} aria-label={label} aria-haspopup={mine.length > 1 ? 'menu' : undefined} aria-expanded={mine.length > 1 ? open : undefined} onClick={(e) => (e.stopPropagation(), mine.length > 1 ? setOpen(!open) : go())}>
        {children}
      </button>
      {open && (
        <div className="pop follow-routes" role="menu" onClick={(e) => e.stopPropagation()}>
          <div className="pop-title">Which route?</div>
          {mine.map((r) => (
            <button key={r.id} className="pop-item" role="menuitem" onClick={() => go(r.id)}>
              <b>{r.name}</b>
              <span title={`Followed ${r.followed} ${r.followed === 1 ? 'time' : 'times'}`}>×{r.followed}</span>
            </button>
          ))}
          <button className="pop-item quiet" role="menuitem" onClick={() => go()}>
            Let Plotter ask
          </button>
        </div>
      )}
    </span>
  )
}

/** A chat that just opened takes a Follow meant for it. */
export function takePendingFollow(chatId: string | undefined): FollowAsk | null {
  const a = pending
  if (!a || !chatId || a.chatId !== chatId || a.claimed) return null
  a.claimed = true
  pending = null
  return a
}

/** A run and its workflow, kept current. Pass a run id to follow that run, or a copy id for the latest unfinished run on it. */
export function useFollowRun(workflowId: string | undefined, pick: { runId?: string; copyId?: string }): {
  wf: Workflow | null
  run: FollowRun | null
  setRun: (r: FollowRun) => void
  runRef: React.MutableRefObject<FollowRun | null>
  wfRef: React.MutableRefObject<Workflow | null>
} {
  const [wf, setWf] = useState<Workflow | null>(null)
  const [run, setRunState] = useState<FollowRun | null>(null)
  const runRef = useRef<FollowRun | null>(null)
  const wfRef = useRef<Workflow | null>(null)
  const setRun = (r: FollowRun | null): void => {
    runRef.current = r
    setRunState(r)
  }
  const { runId, copyId } = pick
  useEffect(() => {
    if (!workflowId) {
      wfRef.current = null
      setWf(null)
      setRun(null)
      return undefined
    }
    const matches = (r: FollowRun): boolean => (runId ? r.id === runId : r.copyId === copyId && !r.endedAt)
    let live = true
    const load = (): void =>
      void api.workflow.get(workflowId).then((w) => {
        if (!live) return
        wfRef.current = w
        setWf(w)
        setRun([...(w?.runs ?? [])].reverse().find(matches) ?? null)
      })
    load()
    const offRun = api.workflow.onRun((e) => {
      if (e.workflowId !== workflowId) return
      if (matches(e.run) || runRef.current?.id === e.run.id) setRun(e.run.endedAt && !runId ? null : e.run)
    })
    const offOps = api.workflow.onOps((e) => e.workflowId === workflowId && load())
    return () => {
      live = false
      offRun()
      offOps()
    }
  }, [workflowId, runId, copyId])
  return { wf, run, setRun, runRef, wfRef }
}

/** How each type of proof is checked (Settings): read on first use and whenever the window comes back. */
export function useProofRules(): ProofRules {
  const [rules, setRules] = useState<ProofRules>({})
  useEffect(() => {
    const load = (): void => void api.proofRules.get().then(setRules).catch(() => undefined)
    load()
    window.addEventListener('focus', load)
    return () => window.removeEventListener('focus', load)
  }, [])
  return rules
}

/** Who works a step, as faces: the user's roles, You for a step done by hand, Plotter when nobody is set. */
export function StepFaces({ n, roles, size = 18, plotter = true }: { n: WorkflowNode; roles: RoleEntity[]; size?: number; plotter?: boolean }): React.JSX.Element | null {
  const ids = n.roles ?? []
  if (!ids.length && !plotter) return null
  return (
    <span className="step-faces">
      {ids.map((id) => {
        if (id === YOU)
          return (
            <span key={id} className="step-face you" title="You, by hand" style={{ width: size, height: size }}>
              You
            </span>
          )
        const r = roles.find((x) => x.id === id)
        return r ? (
          <span key={id} className="step-face" title={r.name}>
            <RoleBot identity={r.identity} replies={r.replies} size={size} />
          </span>
        ) : null
      })}
      {!ids.length && (
        <span className="step-face" title="Plotter">
          <SproutBot size={size} />
        </span>
      )}
    </span>
  )
}

/** The AI roles that work a step (not the user): who answers while it is the step being followed. */
export const stepAiRoles = (n: WorkflowNode | undefined): string[] => (n?.roles ?? []).filter((r) => r !== YOU)

export type FollowAction =
  | { kind: 'way'; edgeId: string }
  | { kind: 'claim' }
  | { kind: 'check' }
  | { kind: 'skip' }
  | { kind: 'do' }
  | { kind: 'off' }
  | { kind: 'note'; text: string }
  | { kind: 'stop' }
  | { kind: 'again' }
  | { kind: 'offer'; offerId: string; take: boolean }
  | { kind: 'good' }
  | { kind: 'notGood'; text: string }
  | { kind: 'retry' }
  /** Cross out the way the step was done (you confirmed it), with why and when it is worth trying again. */
  | { kind: 'cross'; why: string; unless?: string }
  /** A fork with no way left on: ask for another way to be drawn. */
  | { kind: 'another' }

/**
 * The step being followed, under the chat: who does it, the Overseer's latest verdict on it (what is missing, or why the
 * run changed), what to sort out first, its tips, and the choices at this point as chips. Done is never a click: "I
 * think it's done" asks the Overseer, who judges it.
 */
export function NextStep({ wf, run, roles, rules, busy, onAct }: { wf: Workflow; run: FollowRun; roles: RoleEntity[]; rules: ProofRules; busy: boolean; onAct: (a: FollowAction) => void }): React.JSX.Element | null {
  const [noting, setNoting] = useState(false)
  const [note, setNote] = useState('')
  // "Not yet…" at your call: what is wrong, typed in the same field as a note
  const [why, setWhy] = useState(false)
  // crossing out the way this step was done: proposed (filled in from what was recorded), confirmed by you
  const [crossing, setCrossing] = useState<{ why: string; unless: string; skip: boolean } | null>(null)
  const c: WorkflowCopy | undefined = copyOf(wf, run.copyId)
  if (!c) return null
  const { node, detour } = runPlace(run, c)
  // crossed-out ways are not steps of this route
  const counted = liveCopy(c).nodes.filter((n) => n.kind !== 'start' && n.kind !== 'end')
  const doneCount = counted.filter((n) => n.id !== run.at && (run.steps[n.id]?.state === 'done' || run.steps[n.id]?.state === 'skipped')).length
  // a fix step works like a step of its own (its label, who works it), for this run only
  const step = detour ? { id: detour.id, label: detour.label, roles: detour.roles, kind: 'step' as const } : node
  const ai = stepAiRoles(step as WorkflowNode | undefined)
  const lead = ai.length ? roles.find((r) => r.id === ai[0]) : undefined
  const byHand = !!step && (step.roles?.includes(YOU) || step.kind === 'manual') && !ai.length
  if (!step)
    return (
      <div className="follow-card done">
        <span className="follow-check" aria-hidden="true">
          ✓
        </span>
        <span className="follow-step">
          <b>{wf.title}</b>
          <span className="follow-count">Finished · {doneCount} {doneCount === 1 ? 'step' : 'steps'}</span>
        </span>
        <button className="btn small" disabled={busy} onClick={() => onAct({ kind: 'again' })}>
          Go again
        </button>
        <button className="link muted" onClick={() => onAct({ kind: 'stop' })}>
          Close
        </button>
      </div>
    )
  // only the ways not crossed out are offered (a crossed-out way is never a chip)
  const ways = node ? waysOut(liveCopy(c), node.id) : []
  // judged done at a decision (or back at its fork after a cross-out), with the way left to the user
  const pickWay = !!node && run.steps[node.id]?.state === 'done' && (ways.length > 1 || node.kind === 'decision')
  const tried = node && pickWay ? crossedOut(c, node.id) : []
  const routePick = node && ways.some((w) => w.edge.id === run.route?.picks[node.id]) ? run.route!.picks[node.id] : undefined
  const tips = node?.tips ?? []
  // on a fix step not checked yet, why the Overseer put it there (its verdict on the step it came from)
  const judged = lastCheck(run) ?? (detour ? run.steps[detour.from]?.checks?.at(-1) : undefined)
  // a change already dealt with (its fix step done since) is not news any more
  const check = judged?.verdict === 'change' && node && run.detours?.some((d) => d.from === node.id && (run.steps[d.id]?.doneAt ?? 0) >= judged.at) ? undefined : judged
  const before = !detour && !check ? Object.values(run.steps).filter((s) => s.state === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))[0]?.checks?.at(-1)?.beforeNext : undefined
  const checked = placeChecked(run, c)
  const rule = checked ? ruleFor(checked, rules) : undefined
  const wait = run.at ? run.steps[run.at]?.wait : undefined
  const tries = run.at ? (run.steps[run.at]?.tries ?? 0) : 0
  // only your word passes it: no Overseer to ask
  const yoursOnly = rule?.signOff === 'only'
  const typing = noting || why
  // what the cross-out card starts with: the last check's why, and what a Blocked report said it needs
  const proposeCross = (skip: boolean): void => {
    const k = check ?? lastCheck(run)
    setCrossing({ why: k?.why ?? '', unless: k?.blocked ? (k.missing?.[0] ?? '') : '', skip })
    setNoting(false)
    setWhy(false)
  }
  return (
    <div className="follow-card" style={lead ? { ['--role' as string]: lead.identity.color } : undefined}>
      <div className="follow-head">
        <StepFaces n={step as WorkflowNode} roles={roles} size={24} />
        <span className="follow-step">
          {detour ? (
            <span className="follow-count follow-fix">Fix step · this run only</span>
          ) : (
            <span className="follow-count" title={wf.title}>
              Step {Math.min(doneCount + 1, counted.length)} of {counted.length}
            </span>
          )}
          <b>{step.label}</b>
        </span>
        <button className="canvas-btn close" title="Stop following" aria-label="Stop following" onClick={() => onAct({ kind: 'stop' })}>
          ×
        </button>
      </div>
      {wait === 'stuck' ? (
        <div className="follow-needs">
          <b>Needs you</b>
          <span>
            Still not right after {tries} {tries === 1 ? 'try' : 'tries'}
          </span>
        </div>
      ) : null}
      {check && (check.verdict !== 'done' || wait === 'you') && <Verdict check={check} />}
      {before?.length ? <Verdict check={{ verdict: 'done', why: '', beforeNext: before, at: 0 }} /> : null}
      {tips.length > 0 && (
        <details className="follow-tips">
          <summary>{tips.length === 1 ? '1 tip' : `${tips.length} tips`}</summary>
          <ul>
            {tips.map((t, i) => (
              <li key={i}>
                {t.text}
                {t.when && <span className="follow-tip-when"> · when {t.when}</span>}
                {t.source && (
                  <a className="follow-tip-src" href={t.source.url} target="_blank" rel="noreferrer">
                    {t.source.title}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
      <div className="follow-chips">
        {wait === 'you' ? (
          <>
            <button className="follow-chip main" disabled={busy} onClick={() => onAct({ kind: 'good' })}>
              It’s good
            </button>
            <button className="follow-chip" disabled={busy} onClick={() => (setWhy(!why), setNoting(false))}>
              Not yet…
            </button>
          </>
        ) : wait === 'stuck' ? (
          <>
            <button className="follow-chip main" disabled={busy} title={`${lead?.name ?? 'Plotter'} tries again`} onClick={() => onAct({ kind: 'retry' })}>
              Try again
            </button>
            <button className="follow-chip" disabled={busy} onClick={() => onAct({ kind: 'good' })}>
              It’s fine as it is
            </button>
          </>
        ) : pickWay && !ways.length ? (
          <button className="follow-chip main" disabled={busy} title="Ask for another way to be drawn here" onClick={() => onAct({ kind: 'another' })}>
            Find another way
          </button>
        ) : pickWay ? (
          // on a route, its way here goes first and is the main one; the others stay a click away
          [...ways].sort((a, b) => Number(b.edge.id === routePick) - Number(a.edge.id === routePick)).map((w) => (
            <button key={w.edge.id} className={`follow-chip ${!routePick || w.edge.id === routePick ? 'main' : ''}`} disabled={busy} title={[w.edge.id === routePick ? `Your route “${run.route!.name}”` : '', w.edge.tradeoff ? `Gives up: ${w.edge.tradeoff}` : `On to "${w.to.label}"`].filter(Boolean).join(' · ')} onClick={() => onAct({ kind: 'way', edgeId: w.edge.id })}>
              {wayLabel(w)}
            </button>
          ))
        ) : (
          <>
            {!byHand && (
              <button className="btn small primary" disabled={busy} title={`${lead?.name ?? 'Plotter'} does this step`} onClick={() => onAct({ kind: 'do' })}>
                Do it
              </button>
            )}
            <button className={`follow-chip ${byHand ? 'main' : ''}`} disabled={busy} title={yoursOnly ? 'Your word passes it' : 'The Overseer checks it'} onClick={() => onAct({ kind: 'claim' })}>
              I think it’s done
            </button>
            {!yoursOnly && (
              <button className="follow-chip quiet" disabled={busy} title="Ask the Overseer how it is going" onClick={() => onAct({ kind: 'check' })}>
                Check
              </button>
            )}
          </>
        )}
        {check?.verdict === 'change' && !wait && (
          <button className="follow-chip quiet" disabled={busy} onClick={() => proposeCross(false)}>
            Cross out this way…
          </button>
        )}
        <button className="follow-chip quiet" disabled={busy} onClick={() => (wait === 'stuck' ? proposeCross(true) : onAct({ kind: 'skip' }))}>
          Skip
        </button>
        <button className="follow-chip quiet" disabled={busy} onClick={() => onAct({ kind: 'off' })}>
          Something else
        </button>
        <button className="follow-chip quiet" onClick={() => (setNoting(!noting), setWhy(false))}>
          Add a note
        </button>
      </div>
      {tried.length > 0 && (
        <details className="follow-tips follow-tried">
          <summary>{tried.length} tried here</summary>
          <ul>
            {tried.map((t) => (
              <li key={t.edge.id}>
                <s>{t.edge.label || t.to?.label}</s> {t.edge.crossed!.why}
                {t.edge.crossed!.unless && <span className="follow-tip-when"> · worth trying again if {t.edge.crossed!.unless}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {crossing && (
        <CrossCard
          label={step.label}
          start={crossing}
          busy={busy}
          onCross={(v) => (setCrossing(null), onAct({ kind: 'cross', why: v.why, ...(v.unless ? { unless: v.unless } : {}) }))}
          onSkip={crossing.skip ? () => (setCrossing(null), onAct({ kind: 'skip' })) : undefined}
          onClose={() => setCrossing(null)}
        />
      )}
      {typing && (
        <input
          className="follow-note-in"
          autoFocus
          placeholder={why ? 'What is not right yet?' : `A note on "${step.label}"`}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') (setNoting(false), setWhy(false))
            if (e.key !== 'Enter' || !note.trim()) return
            onAct(why ? { kind: 'notGood', text: note.trim() } : { kind: 'note', text: note.trim() })
            setNote('')
            setNoting(false)
            setWhy(false)
          }}
        />
      )}
    </div>
  )
}

/**
 * Crossing out the way a step was done: Plotter proposes it with why (and when it is worth trying again) filled in from
 * what was recorded; you confirm or reword it. Crossed out, it is hidden from you and never suggested again.
 */
function CrossCard({ label, start, busy, onCross, onSkip, onClose }: { label: string; start: { why: string; unless: string }; busy: boolean; onCross: (v: { why: string; unless: string }) => void; onSkip?: (() => void) | undefined; onClose: () => void }): React.JSX.Element {
  const [why, setWhy] = useState(start.why)
  const [unless, setUnless] = useState(start.unless)
  const ok = !!why.trim()
  return (
    <div
      className="follow-cross"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
        if (e.key === 'Enter' && ok && !busy) onCross({ why: why.trim(), unless: unless.trim() })
      }}
    >
      <b>Cross out “{label}”?</b>
      <label>
        <span>Why</span>
        <input autoFocus value={why} placeholder="What went wrong" onChange={(e) => setWhy(e.target.value)} />
      </label>
      <label>
        <span>Worth trying again if</span>
        <input value={unless} placeholder="Never" onChange={(e) => setUnless(e.target.value)} />
      </label>
      <div className="follow-cross-actions">
        <button className="follow-chip main" disabled={busy || !ok} onClick={() => onCross({ why: why.trim(), unless: unless.trim() })}>
          Cross out
        </button>
        {onSkip && (
          <button className="follow-chip" disabled={busy} onClick={onSkip}>
            Just skip
          </button>
        )}
        <button className="follow-chip quiet" onClick={onClose}>
          Not now
        </button>
      </div>
    </div>
  )
}

/** The Overseer's word on a step: Not yet with what is missing, Changed with why, or what to sort out before this step. */
function Verdict({ check }: { check: StepCheck }): React.JSX.Element {
  const items = check.verdict === 'not_yet' ? (check.missing ?? []) : check.verdict === 'done' ? (check.beforeNext ?? []) : []
  return (
    <div className={`follow-verdict ${check.verdict}`}>
      <span className="follow-verdict-who">
        <RoleBot identity={OVERSEER_IDENTITY} size={18} />
        <b>{check.verdict === 'not_yet' ? (check.by === 'you' ? 'You: not yet' : check.blocked ? 'Blocked' : 'Not yet') : check.verdict === 'change' ? 'Changed' : check.why ? 'Passed · your call' : 'Before this'}</b>
      </span>
      {check.why && <span className="follow-verdict-why">{check.why}</span>}
      {items.length > 0 && (
        <ul>
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Changes to the workflow itself the Overseer offered from what really happened: made only when the user says so. */
export function FollowOffers({ run, busy, onAct }: { run: FollowRun; busy: boolean; onAct: (a: FollowAction) => void }): React.JSX.Element | null {
  const open = (run.offers ?? []).filter((o) => o.state === 'open')
  if (!open.length) return null
  return (
    <div className="follow-offers">
      <b className="follow-offers-title">Change the workflow?</b>
      {open.slice(-3).map((o) => (
        <div key={o.id} className="follow-offer">
          <span className={`follow-offer-kind ${o.kind}`}>{OFFER_KIND[o.kind]}</span>
          <span className="follow-offer-text">{o.text}</span>
          <button className="btn small" disabled={busy} onClick={() => onAct({ kind: 'offer', offerId: o.id, take: true })}>
            {o.kind === 'tip' ? 'Add' : 'Change'}
          </button>
          <button className="link muted" onClick={() => onAct({ kind: 'offer', offerId: o.id, take: false })}>
            Not now
          </button>
        </div>
      ))}
    </div>
  )
}
const OFFER_KIND: Record<MapOffer['kind'], string> = { tip: 'Tip', step: 'Step', way: 'Way', skip: 'Drop' }

/** Where a new run starts, for a copy (nothing to follow when it has no steps). */
export const canFollow = (c: WorkflowCopy | undefined): boolean => !!c && !!firstStep(c) && c.nodes.some((n) => n.kind !== 'start' && n.kind !== 'end')
