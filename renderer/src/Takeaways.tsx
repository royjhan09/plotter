import { useContext } from 'react'
import { IDEA_BECOMES, type IdeaBecomes } from '../../shared/api'
import { BECOMES_LOOK, Tile, hueStyle } from './hue'
import { KitScope } from './kitScope'

/**
 * A ```takeaways block: what the user could take from something the AI read (a video, a page), as cards to talk
 * over, not a report. Each says what it becomes (its kind's tile and pill, as in the Lab), what it gives the user,
 * and the AI's own pick with why. Keep it / Not for me put a reply in the message box for the user to finish and
 * send, so it stays a conversation: nothing is saved from here.
 */

interface Takeaway {
  title: string
  becomes: IdeaBecomes
  helps: string
  take: 'yes' | 'maybe' | 'skip'
  why: string
}

/** What the button under a reply that talks a source through sends (the learning skill answers it with the cards). */
export const TAKEAWAYS_ASK = 'Show me the takeaways.'

/** Two stacked cards: the takeaways. */
export function TakeawaysIcon(): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3.5" y="8" width="13" height="12" rx="2.5" />
      <path d="M8 4.5h10a2.5 2.5 0 0 1 2.5 2.5v9" />
      <path d="m7 14 2 2 4-4" />
    </svg>
  )
}

const TAKE: Record<Takeaway['take'], string> = { yes: 'I’d take it', maybe: 'Maybe', skip: 'I’d skip it' }

/** The block's items, or null when it is not a list of them (shown as plain text then). */
export function parseTakeaways(src: string): Takeaway[] | null {
  try {
    const raw: unknown = JSON.parse(src)
    const list = Array.isArray(raw) ? raw : []
    const out = list
      .filter((t): t is Record<string, unknown> => !!t && typeof t === 'object' && typeof (t as { title?: unknown }).title === 'string')
      .slice(0, 6)
      .map((t) => ({
        title: String(t['title']),
        becomes: (String(t['becomes']) in IDEA_BECOMES ? t['becomes'] : 'skill') as IdeaBecomes,
        helps: String(t['helps'] ?? ''),
        take: (['yes', 'maybe', 'skip'].includes(String(t['take'])) ? t['take'] : 'maybe') as Takeaway['take'],
        why: String(t['why'] ?? '')
      }))
    return out.length ? out : null
  } catch {
    return null
  }
}

export function Takeaways({ src }: { src: string }): React.JSX.Element {
  const { chatId } = useContext(KitScope)
  const items = parseTakeaways(src)
  if (!items) return <pre className="takeaways-raw">{src}</pre>
  const draft = (text: string): void => void window.dispatchEvent(new CustomEvent('plotter-draft', { detail: { chatId: chatId ?? undefined, text } }))
  return (
    <div className="takeaways">
      {items.map((t, i) => {
        const look = BECOMES_LOOK[t.becomes]
        return (
          <article key={i} className={`takeaway hue-card ${t.take === 'skip' ? 'skip' : ''}`} style={hueStyle(look.hue)}>
            <Tile look={look} size="sm" />
            <div className="takeaway-body">
              <h4>
                {t.title}
                <span className="hue-pill" title={IDEA_BECOMES[t.becomes].about}>
                  {IDEA_BECOMES[t.becomes].label}
                </span>
              </h4>
              {t.helps && <p>{t.helps}</p>}
              <div className="takeaway-take">
                <span className={`take-chip ${t.take}`}>{TAKE[t.take]}</span>
                {t.why && <span className="take-why">{t.why}</span>}
              </div>
              <div className="takeaway-act">
                <button onClick={() => draft(`Keep “${t.title}”. `)}>Keep it</button>
                <button className="quiet" onClick={() => draft(`Not “${t.title}”: `)}>Not for me</button>
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}
