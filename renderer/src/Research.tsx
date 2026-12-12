import { useEffect, useRef, useState } from 'react'
import { ClipPlayer } from './ClipPlayer'
import { clock, embedUrl, momentUrl, REF_TAG_LABEL, REF_TAGS, researchCounts, WHY_LABEL, WHY_PARTS, type IdeaPick, type Reference, type RefTag, type Research } from '../../shared/research'

const api = window.plotter

type Tab = 'refs' | 'why' | 'ideas' | 'made'
const TABS: { id: Tab; name: string }[] = [
  { id: 'refs', name: 'References' },
  { id: 'why', name: 'Why it works' },
  { id: 'ideas', name: 'Make it yours' },
  { id: 'made', name: 'Get it made' }
]

/**
 * The research, a brainstorm's second tab: References (cards that play their moment only when clicked), Why it
 * works (points backed by references), Make it yours (ideas to take, maybe or skip) and Get it made (assets to buy,
 * the team). The AI fills it; the user picks the ideas.
 */
export function ResearchPanel({ research }: { research: Research }): React.JSX.Element {
  const counts = researchCounts(research)
  const count: Record<Tab, number> = { refs: counts.refs, why: counts.why, ideas: counts.ideas, made: counts.made }
  const [tab, setTab] = useState<Tab>(() => (localStorage.getItem('plotter.research.tab') as Tab | null) ?? 'refs')
  useEffect(() => localStorage.setItem('plotter.research.tab', tab), [tab])
  // a reference named in a point or an idea: References opens with it lit
  const [lit, setLit] = useState<string | null>(null)
  const show = (refId: string): void => {
    setTab('refs')
    setLit(refId)
  }
  return (
    <div className="research">
      <div className="research-tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
            {t.name}
            {count[t.id] > 0 && <span className="research-count">{count[t.id]}</span>}
          </button>
        ))}
      </div>
      <div className="research-body">
        {tab === 'refs' && <RefGrid refs={research.refs} lit={lit} />}
        {tab === 'why' && <Why research={research} onRef={show} />}
        {tab === 'ideas' && <Ideas research={research} onRef={show} />}
        {tab === 'made' && <Made research={research} />}
      </div>
    </div>
  )
}

/** References with chips by what they are kept for (All and each tag that has some, with counts). */
export function RefGrid({ refs, lit, from }: { refs: Reference[]; lit?: string | null; from?: (r: Reference) => string | undefined }): React.JSX.Element {
  const [tag, setTag] = useState<RefTag | null>(null)
  const tags = REF_TAGS.map((t) => ({ t, n: refs.filter((r) => r.tags.includes(t)).length })).filter((x) => x.n)
  const shown = tag ? refs.filter((r) => r.tags.includes(tag)) : refs
  if (!refs.length) return <p className="research-none">No references yet</p>
  return (
    <>
      {tags.length > 1 && (
        <div className="research-chips">
          <button className={tag ? '' : 'on'} onClick={() => setTag(null)}>
            All <small>{refs.length}</small>
          </button>
          {tags.map(({ t, n }) => (
            <button key={t} className={tag === t ? 'on' : ''} onClick={() => setTag(tag === t ? null : t)}>
              {REF_TAG_LABEL[t]} <small>{n}</small>
            </button>
          ))}
        </div>
      )}
      <div className="ref-grid">
        {shown.map((r) => (
          <ReferenceCard key={r.id} ref_={r} lit={lit === r.id} from={from?.(r)} />
        ))}
      </div>
    </>
  )
}

/**
 * A kept reference: its still, then a click plays its moment in the card, looped with its own short timeline, and
 * opens it big (a page opens at that moment instead).
 */
/** A reference's stills, read once a session and kept (capped), so its card and its chips share one read. */
const stills = new Map<string, Promise<string | null>>()
function stillOf(name: string): Promise<string | null> {
  let p = stills.get(name)
  if (!p) {
    p = api.research.still(name).catch(() => null)
    stills.set(name, p)
    if (stills.size > 120) stills.delete(stills.keys().next().value as string)
  }
  return p
}

/** A reference as a tiny picture: its first still, else its kind's mark. */
function RefThumb({ r }: { r: Reference }): React.JSX.Element {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => {
    const name = r.frames[0]
    if (!name) return
    let live = true
    void stillOf(name).then((x) => live && setSrc(x))
    return () => {
      live = false
    }
  }, [r.frames])
  return <span className="research-ref-pic">{src ? <img src={src} alt="" /> : r.kind === 'sound' ? '♪' : r.kind === 'video' ? '▶' : '◧'}</span>
}

export function ReferenceCard({ ref_: r, lit, from }: { ref_: Reference; lit?: boolean; from?: string | undefined }): React.JSX.Element {
  const box = useRef<HTMLDivElement>(null)
  const [still, setStill] = useState<string | null>(null)
  const [playing, setPlaying] = useState(false)
  // its still loads when the card comes into view
  useEffect(() => {
    const el = box.current
    const name = r.frames[0]
    if (!el || !name) return
    const seen = new IntersectionObserver((e) => {
      if (!e.some((x) => x.isIntersecting)) return
      seen.disconnect()
      void stillOf(name).then(setStill)
    })
    seen.observe(el)
    return () => seen.disconnect()
  }, [r.frames])
  useEffect(() => {
    if (lit) box.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [lit])
  const player = r.kind === 'video' || r.kind === 'sound' ? embedUrl(r) : null
  const at = r.start !== undefined ? `${clock(r.start)}${r.end ? `–${clock(r.end)}` : ''}` : ''
  return (
    <div ref={box} className={`ref-card k-${r.kind} ${lit ? 'lit' : ''}`}>
      <div className="ref-still">
        {playing && player ? (
          <ClipPlayer src={player} start={r.start ?? 0} end={r.end} title={r.title} />
        ) : (
          <>
            {still ? <img src={still} alt="" /> : <span className="ref-still-none" aria-hidden="true">{r.kind === 'sound' ? '♪' : r.kind === 'video' ? '▶' : '◧'}</span>}
            {player ? (
              <button className="ref-play" title={r.kind === 'sound' ? `Listen${at ? ` from ${at}` : ''}` : `Play${at ? ` ${at}` : ''}`} onClick={() => setPlaying(true)}>
                <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
                  <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />
                </svg>
              </button>
            ) : (
              <a className="ref-play" href={momentUrl(r)} target="_blank" rel="noreferrer" title={`Open ${r.site ?? 'the page'}${at ? ` at ${at}` : ''}`}>
                <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
                </svg>
              </a>
            )}
          </>
        )}
      </div>
      <div className="ref-text">
        <b className="ref-title">{r.title}</b>
        <a className="ref-src" href={momentUrl(r)} target="_blank" rel="noreferrer">
          {r.site ?? 'Source'}
          {at && ` · ${at}`}
          {r.from && ` · ${r.from}`}
        </a>
        {r.shows && <p>{r.shows}</p>}
        {r.why && <p className="ref-why">{r.why}</p>}
        <span className="ref-tags">
          {r.tags.map((t) => (
            <i key={t} className={`ref-tag t-${t}`}>
              {REF_TAG_LABEL[t]}
            </i>
          ))}
          {from && <i className="ref-tag">{from}</i>}
        </span>
      </div>
    </div>
  )
}

/** The references a point or an idea leans on, as small chips that open them. */
function RefChips({ ids, research, onRef }: { ids?: string[] | undefined; research: Research; onRef: (id: string) => void }): React.JSX.Element | null {
  const refs = (ids ?? []).map((id) => research.refs.find((r) => r.id === id)).filter((r): r is Reference => !!r)
  if (!refs.length) return null
  return (
    <span className="research-refs">
      {refs.map((r) => (
        <button key={r.id} className="research-ref" title={[r.title, r.shows].filter(Boolean).join('\n')} onClick={() => onRef(r.id)}>
          <RefThumb r={r} />
          <span>{r.title}</span>
        </button>
      ))}
    </span>
  )
}

function Why({ research, onRef }: { research: Research; onRef: (id: string) => void }): React.JSX.Element {
  const parts = WHY_PARTS.filter((p) => research.why[p]?.length)
  if (!parts.length) return <p className="research-none">Not written yet</p>
  return (
    <div className="research-why">
      {parts.map((p) => (
        <section key={p} className={`research-part p-${p}`}>
          <h4>{WHY_LABEL[p]}</h4>
          <ul>
            {research.why[p]!.map((pt, i) => (
              <li key={i}>
                {pt.text}
                <RefChips ids={pt.refs} research={research} onRef={onRef} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

const PICK_LABEL: Record<IdeaPick, string> = { take: 'Take', maybe: 'Maybe', skip: 'Skip' }

function Ideas({ research, onRef }: { research: Research; onRef: (id: string) => void }): React.JSX.Element {
  // the pick shows at once; the save follows (the board reloads from it)
  const [picks, setPicks] = useState<Record<string, IdeaPick | undefined>>({})
  useEffect(() => setPicks({}), [research.updatedAt])
  if (!research.ideas.length) return <p className="research-none">No ideas yet</p>
  const pick = (id: string, p: IdeaPick, now: IdeaPick | undefined): void => {
    setPicks((x) => ({ ...x, [id]: now === p ? undefined : p }))
    void api.research.pick(research.id, id, p).catch(() => setPicks((x) => ({ ...x, [id]: now })))
  }
  return (
    <div className="idea-list">
      {research.ideas.map((i) => {
        const now = i.id in picks ? picks[i.id] : i.pick
        return (
          <div key={i.id} className={`idea-card ${now ? `picked-${now}` : ''}`}>
            <div className="idea-head">
              <b>{i.title}</b>
              {i.kind && <i className="idea-kind">{i.kind === 'rule' ? 'Rule' : i.kind === 'system' ? 'System' : i.kind === 'sound' ? 'Sound' : i.kind === 'look' ? 'Look' : 'Idea'}</i>}
            </div>
            <p>{i.text}</p>
            <RefChips ids={i.refs} research={research} onRef={onRef} />
            <div className="idea-picks">
              {(['take', 'maybe', 'skip'] as const).map((p) => (
                <button key={p} className={`idea-pick ${now === p ? 'on' : ''} ${p}`} aria-pressed={now === p} onClick={() => pick(i.id, p, now)}>
                  {PICK_LABEL[p]}
                  {i.ai === p && <small title="Plotter's own pick">★</small>}
                </button>
              ))}
            </div>
          </div>
        )
      })}
    </div>
  )
}

function Made({ research }: { research: Research }): React.JSX.Element {
  if (!research.assets.length && !research.team.length) return <p className="research-none">Not worked out yet</p>
  return (
    <div className="research-made">
      {research.assets.length > 0 && (
        <section>
          <h4>Assets to buy</h4>
          <div className="asset-buy-grid">
            {research.assets.map((a) => (
              <a key={a.id} className="asset-buy" href={a.url} target="_blank" rel="noreferrer">
                <span className="asset-buy-pic">{a.picture ? <img src={a.picture} alt="" loading="lazy" referrerPolicy="no-referrer" /> : <span aria-hidden="true">◧</span>}</span>
                <b>{a.title}</b>
                <small>
                  {a.store}
                  {a.price && <> · {a.price}</>}
                </small>
                {a.licence && <small className="asset-buy-licence">{a.licence}</small>}
                {a.why && <small className="asset-buy-why">{a.why}</small>}
              </a>
            ))}
          </div>
        </section>
      )}
      {research.team.length > 0 && (
        <section>
          <h4>The team</h4>
          <ul className="research-team">
            {research.team.map((t) => (
              <li key={t.name}>
                <span className="research-team-name">
                  <b>{t.name}</b>
                  <i className={`research-have ${t.have ? 'yes' : ''}`}>{t.have ? 'You have it' : 'To make'}</i>
                </span>
                <span className="research-team-why">{t.why}</span>
                {!!(t.skills?.length || t.tools?.length) && (
                  <span className="ref-tags">
                    {t.skills?.map((s) => (
                      <i key={s} className="ref-tag t-skill">
                        {s}
                      </i>
                    ))}
                    {t.tools?.map((s) => (
                      <i key={s} className="ref-tag t-tool">
                        {s}
                      </i>
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
