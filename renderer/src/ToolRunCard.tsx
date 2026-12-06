import { useState } from 'react'
import type { ToolRun } from '../../shared/api'
import { Figure } from './Figure'
import { WorkflowRunCard } from './mapper'
import { RecipeRunCard } from './Recipe'

/** A Plotter tool run inside a reply: "Ran Python" (code, output, figures), "Saved to memory", "Searched Gmail"… */
export function ToolRunCard({ run }: { run: ToolRun }): React.JSX.Element {
  const [open, setOpen] = useState(false)
  if (run.kind === 'workflow') return <WorkflowRunCard run={run} />
  if (run.kind === 'recipe') return <RecipeRunCard run={run} />
  // a flow or a prototype Plotter drew or changed: open its step in the Build panel beside the chat
  if (run.kind === 'prototype' || run.kind === 'flow')
    return (
      <div className={`toolrun ${run.kind}`}>
        <button className="toolrun-head" onClick={() => run.code && window.dispatchEvent(new CustomEvent(run.kind === 'flow' ? 'plotter-open-flow' : 'plotter-open-prototype', { detail: run.code }))}>
          <span className="toolrun-icon">{run.kind === 'flow' ? '⇄' : '▶'}</span>
          <span className="toolrun-title">{run.title}</span>
          {run.output && <span className="toolrun-inline">{run.output}</span>}
          <span className="toolrun-toggle">Open</span>
        </button>
      </div>
    )
  const hasDetail = !!(run.code || run.output || run.error)
  const icon = run.kind === 'python' ? '🐍' : run.kind === 'memory' ? '🧠' : run.kind === 'market' ? '🧩' : run.kind === 'side' ? '↔' : run.kind === 'image' ? '🎨' : run.kind === 'kit' ? '◧' : run.kind === 'skill' ? '📘' : run.kind === 'todo' ? '☑' : '🔗'
  return (
    <div className={`toolrun ${run.kind} ${run.error ? 'failed' : ''}`}>
      <button className="toolrun-head" onClick={() => hasDetail && setOpen((o) => !o)} disabled={!hasDetail}>
        <span className="toolrun-icon">{icon}</span>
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
