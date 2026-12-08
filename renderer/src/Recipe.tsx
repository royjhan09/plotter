import { useEffect, useState } from 'react'
import { RECIPE_KINDS, type LabIdea, type RecipePiece, type ToolRun } from '../../shared/api'
import { BECOMES_LOOK, hueStyle, RECIPE_LOOK, Tile } from './hue'

const api = window.plotter

/** A capability's pieces, one row each: the kind's tile, its name, what it does, and where it comes from (a found tool links its page). */
export function RecipeRows({ recipe }: { recipe: RecipePiece[] }): React.JSX.Element {
  return (
    <ol className="recipe-rows">
      {recipe.map((p, i) => (
        <li key={i} className="recipe-row" style={hueStyle(RECIPE_LOOK[p.kind].hue)}>
          <Tile look={RECIPE_LOOK[p.kind]} size="xs" done={!!p.made} />
          <span className="recipe-name" title={p.how || undefined}>
            {p.name}
          </span>
          <span className="recipe-does">{p.does}</span>
          {p.from ? (
            <a className="recipe-by" href={p.from} target="_blank" rel="noreferrer" title={p.from}>
              {RECIPE_KINDS[p.kind].by}
            </a>
          ) : (
            <span className="recipe-by" title={p.made}>
              {p.made ? 'you have it' : RECIPE_KINDS[p.kind].by}
            </span>
          )}
        </li>
      ))}
    </ol>
  )
}

/** A capability a chat proposed (capability_propose): its name, what it gives, its pieces, and Build, which opens it in the Lab. */
export function RecipeRunCard({ run }: { run: ToolRun }): React.JSX.Element {
  const id = run.output ?? ''
  const [idea, setIdea] = useState<LabIdea | null | undefined>(undefined)
  useEffect(() => {
    if (!id) return setIdea(null)
    const load = (): void => void api.lab.get().then((s) => setIdea(s.ideas.find((i) => i.id === id) ?? null), () => setIdea(null))
    load()
    return api.lab.onChanged(load)
  }, [id])
  const look = BECOMES_LOOK.capability
  if (!idea)
    return (
      <div className="toolrun recipe">
        <div className="toolrun-head">
          <Tile look={look} size="xs" />
          <span className="toolrun-title">{run.title}</span>
          {idea === null && <span className="toolrun-inline">no longer in the Lab</span>}
        </div>
      </div>
    )
  const built = idea.status === 'built'
  return (
    <div className="toolrun recipe hue-card" style={hueStyle(look.hue)}>
      <div className="recipe-head">
        <Tile look={look} size="sm" done={built} />
        <div className="recipe-title">
          <b>{idea.plan?.name ?? idea.title}</b>
          <span>{idea.claim}</span>
        </div>
        {built ? (
          <span className="hue-pill">Built as {idea.built?.name}</span>
        ) : (
          <button className="btn small primary" onClick={() => window.dispatchEvent(new CustomEvent('plotter-open-inbox', { detail: idea.id }))}>
            Build
          </button>
        )}
      </div>
      {idea.recipe && idea.recipe.length > 0 && <RecipeRows recipe={idea.recipe} />}
    </div>
  )
}
