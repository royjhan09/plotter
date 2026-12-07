import { useContext, useState } from 'react'
import { answerText, parseAsk, readAnswer } from '../../shared/ask'
import { KitScope } from './kitScope'

/**
 * A reply's ```ask block as an Ask card: each question with its options as chips (the AI's pick marked and chosen to
 * start), one field to say something else, and Send, which posts the answers as the user's message. Once answered it
 * shows what was picked; on an older reply left unanswered it only shows the options.
 * answer: undefined while it can still be answered, the user's next message once answered, null when the chat moved on.
 */
export function AskCard({ src, answer }: { src: string; answer?: string | null }): React.JSX.Element {
  const { send } = useContext(KitScope)
  const questions = parseAsk(src)
  const [picks, setPicks] = useState<(number | null)[]>(() => (questions ?? []).map((q) => q.pick ?? null))
  const [said, setSaid] = useState('')
  if (!questions) return <pre className="takeaways-raw">{src}</pre>
  const open = answer === undefined && !!send
  const shown = typeof answer === 'string' ? readAnswer(questions, answer) : open ? { picks, said: '' } : { picks: questions.map(() => null), said: '' }
  const text = answerText(questions, picks, said)
  const submit = (): void => {
    if (text && send) send(text)
  }
  return (
    <div className={`ask-card ${open ? 'open' : 'done'}`}>
      {questions.map((q, i) => (
        <div key={i} className="ask-q">
          <span className="ask-name">{q.q}</span>
          <div className="ask-options" role={open ? 'radiogroup' : undefined} aria-label={q.q}>
            {q.options.map((o, j) => {
              const on = shown.picks[i] === j
              return (
                <button
                  key={j}
                  type="button"
                  className={`ask-option ${on ? 'on' : ''}`}
                  role={open ? 'radio' : undefined}
                  aria-checked={open ? on : undefined}
                  disabled={!open}
                  title={o.note}
                  onClick={() => setPicks((ps) => ps.map((p, k) => (k === i ? (p === j ? null : j) : p)))}
                >
                  {o.label}
                  {q.pick === j && open && (
                    <span className="ask-pick" title="What I would choose">
                      Recommended
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      ))}
      {open ? (
        <form
          className="ask-say"
          onSubmit={(e) => {
            e.preventDefault()
            submit()
          }}
        >
          <input value={said} onChange={(e) => setSaid(e.target.value)} placeholder="Or say something else…" aria-label="Or say something else" />
          <button type="submit" className="ask-send" disabled={!text}>
            Send
          </button>
        </form>
      ) : (
        shown.said && <p className="ask-said">{shown.said}</p>
      )}
    </div>
  )
}
