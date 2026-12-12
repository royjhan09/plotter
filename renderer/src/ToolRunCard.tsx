import { useState } from 'react'
import type { ToolRun } from '../../shared/api'
import { activityOf, isSolo } from '../../shared/toolRuns'
import { Figure } from './Figure'
import { WorkflowRunCard } from './mapper'
import { RecipeRunCard } from './Recipe'

const ICON: Partial<Record<ToolRun['kind'], string>> = {
  // a set of books
  skill: 'M4 19V5h3v14H4ZM8.5 19V7h3v12h-3ZM13 18.5l2.7-11.6 2.9.7-2.7 11.6-2.9-.7ZM3 21h18',
  python: 'm8 8-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  memory: 'M6 4h12v16l-6-4-6 4V4Z',
  todo: 'M4 7l2 2 4-4M4 17l2 2 4-4M13 8h7M13 18h7',
  kit: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  market: 'M9 3h6v4a2 2 0 1 1 0 4v4H9v-4a2 2 0 1 0 0-4V3Z'
}
const DEFAULT_ICON = 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'

/**
 * The tool runs between two pieces of a reply's text: when more than one of them is plain activity (skills followed,
 * code run, notes kept), they fold into one Activity row with a chip per kind and its count, the latest named while
 * the reply works; a click opens them all. Runs that open something or show pictures keep their own card.
 */
export function ToolRuns({ runs, live }: { runs: ToolRun[]; live: boolean }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const act = activityOf(runs, live)
  if (!act) return <>{runs.map((r) => <ToolRunCard key={r.id} run={r} />)}</>
  const { quiet, chips } = act
  let shown = false
  return (
    <>
      {runs.map((r) => {
        if (isSolo(r)) return <ToolRunCard key={r.id} run={r} />
        if (shown) return null
        shown = true
        return (
          <div key={r.id} className={`toolrun activity ${open ? 'open' : ''}`}>
            <button className="toolrun-head" onClick={() => setOpen((o) => !o)} title={open ? 'Hide the steps' : `Show all ${quiet.length} steps`}>
              <span className="activity-chips">
                {chips.map(({ kind, label }) => (
                  <span key={kind} className={`activity-chip ${kind}`}>
                    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={ICON[kind] ?? DEFAULT_ICON} />
                    </svg>
                    {label}
                  </span>
                ))}
              </span>
              <span className="toolrun-toggle">{open ? 'Hide' : 'Show'}</span>
            </button>
            {open && (
              <div className="activity-list">
                {quiet.map((q) => (
                  <ToolRunCard key={q.id} run={q} />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </>
  )
}

/** Each kind of tool run as a line icon (24×24 paths), the same stroke as the app's other icons. */
const RUN_ICON: Partial<Record<ToolRun['kind'], string>> = {
  python: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 5l-3 14',
  memory: 'M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-1.5 5.5A3 3 0 0 0 8 18a2.5 2.5 0 0 0 4 1.5V4.5A2.5 2.5 0 0 0 9 4.5zM15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 1.5 5.5A3 3 0 0 1 16 18a2.5 2.5 0 0 1-4 1.5',
  market: 'M9 4.5h6v3a2 2 0 1 0 0 4v3h-3a2 2 0 1 1-4 0H5v-10h4z',
  side: 'M4 8h13l-3-3M20 16H7l3 3',
  image: 'M4.5 5h15v14h-15zM4.5 15l4-4 4 4 3-3 4 4M15 9.5h.01',
  kit: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z',
  skill: 'M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5zM5 19.5A1.5 1.5 0 0 0 6.5 21H19',
  todo: 'M4.5 4.5h15v15h-15zM8.5 12l2.5 2.5 4.5-5',
  flow: 'M6 6.5h.01M18 17.5h.01M6 6.5h6a3 3 0 0 1 3 3v5a3 3 0 0 0 3 3',
  research: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5 20 20',
  prototype: 'M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z',
  sample: 'M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z'
}
const LINK = 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1'
function RunIcon({ kind }: { kind: ToolRun['kind'] }): React.JSX.Element {
  return (
    <span className="toolrun-icon">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d={RUN_ICON[kind] ?? LINK} />
      </svg>
    </span>
  )
}

/** A Plotter tool run inside a reply: "Ran Python" (code, output, figures), "Saved to memory", "Searched Gmail"… */
export function ToolRunCard({ run }: { run: ToolRun }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  if (run.kind === 'workflow') return <WorkflowRunCard run={run} />
  if (run.kind === 'recipe') return <RecipeRunCard run={run} />
  // research, a flow, a prototype or a playable sample Plotter made or changed: open its step in the Build panel beside the chat
  if (run.kind === 'prototype' || run.kind === 'flow' || run.kind === 'sample' || run.kind === 'research')
    return (
      <div className={`toolrun ${run.kind}`}>
        <button className="toolrun-head" onClick={() => run.code && window.dispatchEvent(new CustomEvent(run.kind === 'flow' ? 'plotter-open-flow' : run.kind === 'research' ? 'plotter-open-research' : 'plotter-open-prototype', { detail: run.code }))}>
          <RunIcon kind={run.kind} />
          <span className="toolrun-title">{run.title}</span>
          {run.output && <span className="toolrun-inline">{run.output}</span>}
          <span className="toolrun-toggle">Open</span>
        </button>
      </div>
    )
  const hasDetail = !!(run.code || run.output || run.error)
  return (
    <div className={`toolrun ${run.kind} ${run.error ? 'failed' : ''}`}>
      <button className="toolrun-head" onClick={() => hasDetail && setOpen((o) => !o)} disabled={!hasDetail}>
        <RunIcon kind={run.kind} />
        <span className="toolrun-title">{run.title}</span>
        {(run.kind === 'memory' || run.kind === 'kit' || run.kind === 'skill' || run.kind === 'todo') && run.output && <span className="toolrun-inline">{run.output}</span>}
        {hasDetail && run.kind !== 'memory' && run.kind !== 'kit' && <span className="toolrun-toggle">{open ? 'Hide' : 'Show'}</span>}
      </button>
      {open && run.kind !== 'memory' && run.kind !== 'kit' && (
        <div className="toolrun-body">
          {run.code && (
            <pre className="toolrun-code">
              <code>{run.code}</code>
            </pre>
          )}
          {run.output && <pre className="toolrun-output">{run.output}</pre>}
          {run.error && <pre className="toolrun-error">{run.error}</pre>}
        </div>
      )}
      {run.figures && run.figures.length > 0 && (
        <div className="toolrun-figures">
          {run.figures.map((f, i) => (
            <Figure key={i} src={f} name={run.title.replace(/^(Drew|Made) /, '')} alt={`${run.title} (${i + 1})`} />
          ))}
        </div>
      )}
    </div>
  )
}
