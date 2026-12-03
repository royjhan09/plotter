/**
 * The zoom controls, one for each version of "Moving round the canvas": a small control in a corner for a map that
 * spreads both ways (−, the size, +, Fit, and what the diagram adds), and a zoom bar in a strip of its own at the left
 * edge for a tall diagram (the diagram starts beside it, never under it).
 */

/** A map's zoom control in its corner: −, the size, +, Fit, then the diagram's own buttons (Arrange). */
export function ZoomCorner({ k, onZoom, onFit, children }: { k: number; onZoom: (k: number) => void; onFit: () => void; children?: React.ReactNode }): React.JSX.Element {
  return (
    <div className="flow-zoom">
      <button title="Zoom out" onClick={() => onZoom(k / 1.2)}>
        −
      </button>
      <span>{Math.round(k * 100)}%</span>
      <button title="Zoom in" onClick={() => onZoom(k * 1.2)}>
        +
      </button>
      <button className="fit" title="Show everything" onClick={onFit}>
        Fit
      </button>
      {children}
    </div>
  )
}

/** A tall diagram's zoom bar, in a strip of its own: +, the bar, −, and the size (a click goes back to full size). */
export function ZoomRail({ k, min, max, onZoom }: { k: number; min: number; max: number; onZoom: (k: number) => void }): React.JSX.Element {
  return (
    <div className="wf-zoom-rail">
      <div className="wf-zoom">
        <button className="wf-zoom-btn" title="Zoom in" aria-label="Zoom in" onClick={() => onZoom(k * 1.2)}>
          +
        </button>
        <input className="wf-zoom-bar" type="range" aria-label="Zoom" title="Zoom" min={Math.round(min * 100)} max={Math.round(max * 100)} step={5} value={Math.round(k * 100)} onChange={(e) => onZoom(Number(e.target.value) / 100)} />
        <button className="wf-zoom-btn" title="Zoom out" aria-label="Zoom out" onClick={() => onZoom(k / 1.2)}>
          −
        </button>
        <button className="wf-zoom-pct" title="Back to full size" onClick={() => onZoom(1)}>
          {Math.round(k * 100)}%
        </button>
      </div>
    </div>
  )
}
