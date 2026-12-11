import { useEffect, useRef, useState } from 'react'
import { OVERSEER_IDENTITY, type RoleEntity } from '../../shared/api'
import { copyOf, crossedOut, firstStep, lastCheck, liveCopy, placeChecked, ruleFor, runPlace, waysOut, wayLabel, CODER, YOU, type FollowRun, type MapOffer, type RouteSummary, type ProofRules, type StepCheck, type Workflow, type WorkflowCopy, type WorkflowNode } from '../../shared/workflow'
import { RoleBot } from '@private/renderer/RoleBot'
import { SproutBot } from './SproutBot'
import { ClaudeBuddy } from './ClaudeBuddy'
import { askFollow, stepAiRoles, type FollowAction, type FollowAsk } from './followRun'

/**
 * Following a workflow, what is drawn: the Follow button, the Next step card under the chat and the faces of who works
 * a step. The run's state and the asks are in followRun.ts, so a chat keeps them without loading these.
 */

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
        if (id === CODER)
          return (
            <span key={id} className="step-face" title="Claude Code">
              <ClaudeBuddy size={size} tile={false} />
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
  // a box opened on one step closes when the run moves on (Not yet… on step 5 never stays open on step 6)
  useEffect(() => {
    setNoting(false)
    setWhy(false)
    setNote('')
  }, [run.at])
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
  // a build step is worked by Claude Code in the chat (not one of the user's roles)
  const coder = ai[0] === CODER
  const leadName = coder ? 'Claude Code' : (lead?.name ?? 'Plotter')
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
  // waiting for your word with no check (nothing the Overseer could use shows it): Plotter's reason
  const yourCall = wait === 'you' && !check && run.at ? run.steps[run.at]?.notes?.filter((n) => n.by === 'Plotter').at(-1)?.text : undefined
  // only your word passes it: no Overseer to ask
  const yoursOnly = rule?.signOff === 'only'
  const typing = noting || why
  const sendNote = (): void => {
    if (!note.trim()) return
    onAct(why ? { kind: 'notGood', text: note.trim() } : { kind: 'note', text: note.trim() })
    setNote('')
    setNoting(false)
    setWhy(false)
  }
  // what the cross-out card starts with: the last check's why, and what a Blocked report said it needs
  const proposeCross = (skip: boolean): void => {
    const k = check ?? lastCheck(run)
    setCrossing({ why: k?.why ?? '', unless: k?.blocked ? (k.missing?.[0] ?? '') : '', skip })
    setNoting(false)
    setWhy(false)
  }
  return (
    <div className="follow-card" style={coder ? { ['--role' as string]: '#7048e8' } : lead ? { ['--role' as string]: lead.identity.color } : undefined}>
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
          <span>{check?.onYou ? 'Only you can unblock it' : `Still not right after ${tries} ${tries === 1 ? 'try' : 'tries'}`}</span>
        </div>
      ) : null}
      {yourCall ? (
        <div className="follow-needs your-call">
          <b>Your call</b>
          <span>{yourCall}</span>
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
            <button className="follow-chip main" disabled={busy} title={`${leadName} tries again`} onClick={() => onAct({ kind: 'retry' })}>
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
              <button className="btn small primary" disabled={busy} title={`${leadName} does this step`} onClick={() => onAct({ kind: 'do' })}>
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
        <div className="follow-note-row">
          <input
            className="follow-note-in"
            autoFocus
            placeholder={why ? 'What is not right yet?' : `A note on "${step.label}"`}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') (setNoting(false), setWhy(false))
              if (e.key === 'Enter') sendNote()
            }}
          />
          {note.trim() && (
            <button className="btn small primary" onClick={sendNote}>
              Send
            </button>
          )}
        </div>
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

/** The Overseer's word on a step: Not yet with what is missing, Changed with why, or what to sort out before this step; under it, what its check could not confirm for you to look at. */
function Verdict({ check }: { check: StepCheck }): React.JSX.Element {
  const items = check.verdict === 'not_yet' ? (check.missing ?? []) : check.verdict === 'done' ? (check.beforeNext ?? []) : []
  return (
    <div className={`follow-verdict ${check.verdict}`}>
      <span className="follow-verdict-who">
        <RoleBot identity={OVERSEER_IDENTITY} size={18} />
        <b>{check.verdict === 'not_yet' ? (check.by === 'you' ? 'You: not yet' : check.blocked ? 'Blocked' : 'Not yet') : check.verdict === 'change' ? 'Changed' : check.why ? 'Passed · your call' : 'Before this'}</b>
      </span>
      {check.why && <span className="follow-verdict-why">{check.why}</span>}
      {check.seen?.length ? <Seen pictures={check.seen} /> : null}
      {items.length > 0 && (
        <ul>
          {items.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ul>
      )}
      {check.unconfirmed?.length ? (
        <div className="follow-verdict-unsure">
          <span>Check yourself</span>
          <ul>
            {check.unconfirmed.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

/** What the Overseer saw playing the step: small pictures beside its verdict, one grown bigger out of its row on a click. */
function Seen({ pictures }: { pictures: string[] }): React.JSX.Element {
  const [open, setOpen] = useState<number | null>(null)
  const big = open !== null ? pictures[open] : undefined
  return (
    <div className="follow-seen">
      <div className="follow-seen-row">
        {pictures.map((src, i) => (
          <button key={i} className={open === i ? 'on' : ''} title={open === i ? 'Smaller' : 'What the Overseer saw'} onClick={() => setOpen(open === i ? null : i)}>
            <img src={src} alt={`What the Overseer saw, ${i + 1}`} />
          </button>
        ))}
      </div>
      {big && <img key={open} className="follow-seen-big" src={big} alt="What the Overseer saw, bigger" style={{ transformOrigin: `${(open ?? 0) * 78 + 36}px 0` }} onClick={() => setOpen(null)} />}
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
