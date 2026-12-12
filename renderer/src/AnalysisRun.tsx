import { useEffect, useState } from 'react'
import type { AppLaunch, AppPanel, AppRun, RunPhase, RunStory, RunTurn, RunWords } from '../../shared/api'
import { dur, money, pct } from './analysisFormat'

const api = window.plotter

/** What a run was doing, in the order the bar and its key show it. */
const PHASES: [RunPhase, string][] = [
  ['read', 'Reading code'],
  ['edit', 'Changing files'],
  ['run', 'Running commands'],
  ['look', 'Looking at it'],
  ['say', 'Writing'],
  ['other', 'Other']
]
/** How a run ended, said as what it is: finished is not the same as done well (that is what a check or the verdict says). */
const STATE: Record<RunTurn['state'], string> = { done: 'Finished', failed: 'Failed', stopped: 'Stopped', blocked: 'Blocked', running: 'Running' }
const STATUS: Record<RunWords['points'][number]['status'], { icon: string; label: string }> = {
  met: { icon: '✓', label: 'Met' },
  not_met: { icon: '✗', label: 'Not met' },
  unclear: { icon: '?', label: 'Not shown' }
}
const BASIS: Record<RunWords['points'][number]['basis'], { label: string; hint: string }> = {
  verdict: { label: 'Reviewed', hint: 'A reviewer other than the run says so (the Overseer, a judge)' },
  checked: { label: 'Its own check', hint: 'A check the run wrote itself shows it: it proves only what that check measures' },
  own_word: { label: 'Its own word', hint: 'Only its own report says so: nothing checked it' }
}
const VERDICT: Record<string, string> = { done: 'Passed', not_yet: 'Not yet', change: 'Change' }
/** Points of a goal or result shown before "more". */
const POINTS_SHOWN = 4
/** Failed commands shown before the full list is opened. */
const FAILS_SHOWN = 3

/** A command by what it was for, so a list of them reads as work rather than shell. */
type CommandKind = 'check' | 'search' | 'git' | 'other'
const COMMAND_KIND: [CommandKind, string][] = [
  ['check', 'Checks and scripts'],
  ['search', 'Looking through files'],
  ['git', 'Version control'],
  ['other', 'Other']
]
function commandKind(cmd: string): CommandKind {
  const first = cmd.replace(/^(\w+=\S+\s+)+/, '').split(/\s/)[0] ?? ''
  if (first === 'git') return 'git'
  if (/^(node|npx|npm|pnpm|yarn|bun|deno|python3?|py|godot|electron|tsc|vitest|cargo|go|dotnet)$/.test(first)) return 'check'
  if (/^(grep|rg|ls|cat|head|tail|find|wc|sed|awk|stat|du|file|xxd|od|tree|echo|pwd|which|type|diff|cmp|sort|uniq|cut)$/.test(first)) return 'search'
  return 'other'
}

/**
 * A run opened in Analysis › Runs: what it set out to do and how it ended (a lead line and its points), where its time
 * went, then what each turn did in plain words: code read, files changed, commands run with how many passed (failures
 * shown, the rest folded), pictures looked at. Read from what the chats keep; nothing asks a model.
 */
export function RunStoryPanel({ project, chatId, onOpenChat }: { project: string; chatId: string; onOpenChat?: () => void }): React.JSX.Element {
  const [story, setStory] = useState<RunStory | null | undefined>(undefined)
  const [words, setWords] = useState<RunWords | null>(null)
  const [panel, setPanel] = useState<AppPanel | null>(null)
  useEffect(() => {
    let live = true
    void api.analysis.project.run(project, chatId).then((s) => live && setStory(s))
    // the kept plain words only: writing them is the user's press
    void api.analysis.project.words(project, chatId).then((w) => live && setWords(w))
    void api.app.panel(null, project).then((p) => live && setPanel(p))
    return () => {
      live = false
    }
  }, [project, chatId])
  if (story === undefined) return <div className="an-story an-story-wait" />
  if (!story) return <div className="an-story usage-empty">Nothing kept of what it did</div>
  const one = story.turns.length === 1 ? story.turns[0]! : null
  return (
    <div className="an-story">
      <Verdict story={story} words={words} make={() => api.analysis.project.words(project, chatId, true).then(setWords)} />
      {words && words.points.length > 0 && <Checklist words={words} />}
      <Seen story={story} panel={panel} />
      <div className="an-story-ends">
        <Told label="Asked" text={story.goal} />
        <Told label="Its report" text={story.result.answer} state={story.result.state} />
      </div>
      <TimeSplit turns={story.turns} />
      {one ? (
        <section className="an-story-did">
          <TurnHead title="What it did" t={one} />
          <Did t={one} />
        </section>
      ) : (
        <ol className="an-turns">
          {story.turns.map((t, i) => (
            <li key={t.at} className="an-turn">
              <span className="an-turn-n">{i + 1}</span>
              <div className="an-turn-body">
                <TurnHead title={i === 0 && sameStart(t.ask, story.goal) ? 'Working on the goal' : t.ask || '—'} t={t} />
                <Did t={t} />
                {t.answer && <p className="an-turn-answer">{t.answer}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
      {onOpenChat && (
        <button className="btn small an-story-open" onClick={onOpenChat}>
          Open chat
        </button>
      )}
    </div>
  )
}

/** Whether an ask is the goal again (the first turn's ask is usually the goal itself). */
const sameStart = (ask: string, goal: string): boolean => {
  const a = ask.replace(/…$/, '').replace(/\s+/g, ' ').slice(0, 60)
  return !!a && goal.replace(/\n- /g, ' ').replace(/\s+/g, ' ').startsWith(a)
}

/** A point as its title (its first sentence, bold) and the rest. */
function point(text: string): { title: string; rest: string } {
  const m = /^(.{2,90}?[.:!?])\s+(.*)$/.exec(text)
  return m ? { title: m[1]!, rest: m[2]! } : { title: text, rest: '' }
}

/** A goal or a result: its lead line, its points (a few, then more), the paragraphs after them when opened. */
function Told({ label, text, state }: { label: string; text: string; state?: RunTurn['state'] }): React.JSX.Element {
  const [all, setAll] = useState(false)
  const lines = text.split('\n').filter(Boolean)
  const firstPoint = lines.findIndex((l) => l.startsWith('- '))
  const lead = (firstPoint < 0 ? lines : lines.slice(0, firstPoint)).join(' ')
  const points = lines.filter((l) => l.startsWith('- ')).map((l) => point(l.slice(2)))
  const after = firstPoint < 0 ? [] : lines.slice(firstPoint).filter((l) => !l.startsWith('- '))
  const shown = all ? points : points.slice(0, POINTS_SHOWN)
  const more = points.length > POINTS_SHOWN || after.length > 0 || (!points.length && lead.length > 320)
  return (
    <div className={`an-told${all ? ' all' : ''}`}>
      <div className="usage-label">
        {label}
        {state && <span className={`an-state ${state === 'done' ? 'finished' : state}`}>{STATE[state]}</span>}
      </div>
      {lead && <p className="an-told-lead">{lead || '—'}</p>}
      {shown.length > 0 && (
        <ol className="an-told-points">
          {shown.map((p, i) => (
            <li key={i}>
              <b>{p.title}</b> {p.rest && <span>{p.rest}</span>}
            </li>
          ))}
        </ol>
      )}
      {all && after.map((l, i) => <p key={i}>{l}</p>)}
      {more && (
        <button className="link an-told-more" onClick={() => setAll(!all)}>
          {all ? 'Less' : 'Read all'}
        </button>
      )}
    </div>
  )
}

/** Where the whole run's time went, by what it was doing: one bar, each part's time and share under it. */
function TimeSplit({ turns }: { turns: RunTurn[] }): React.JSX.Element | null {
  const total = new Map<RunPhase, number>()
  for (const t of turns) for (const p of t.phases) total.set(p.kind, (total.get(p.kind) ?? 0) + p.ms)
  const all = [...total.values()].reduce((n, v) => n + v, 0)
  if (!all) return null
  const parts = PHASES.filter(([k]) => (total.get(k) ?? 0) > 0)
  return (
    <div className="an-time">
      <div className="usage-label">Where the time went</div>
      <div className="an-time-bar">
        {parts.map(([k, label]) => (
          <i key={k} className={`an-ph ${k}`} style={{ flexGrow: total.get(k) }} title={`${label}: ${dur(total.get(k)!)}`} />
        ))}
      </div>
      <div className="an-time-key">
        {parts.map(([k, label]) => (
          <span key={k}>
            <span className={`usage-sw an-ph ${k}`} />
            {label}
            <b>{pct(total.get(k)! / all)}</b>
            <small>{dur(total.get(k)!)}</small>
          </span>
        ))}
      </div>
    </div>
  )
}

/** A turn's title row: what it was, the Overseer's verdict or how it ended, and its time, cost and calls. */
function TurnHead({ title, t }: { title: string; t: RunTurn }): React.JSX.Element {
  return (
    <div className="an-turn-head">
      <span className="an-turn-title" title={title}>
        {title}
      </span>
      {t.check && (
        <span className={`an-state ${t.check.verdict === 'done' ? 'done' : 'blocked'}`} title={t.check.why}>
          {VERDICT[t.check.verdict] ?? t.check.verdict}
        </span>
      )}
      {t.state !== 'done' && <span className={`an-state ${t.state}`}>{STATE[t.state]}</span>}
      <span className="an-muted">{[t.ms ? dur(t.ms) : '', t.costUsd ? money(t.costUsd) : '', t.calls ? `${t.calls} calls` : ''].filter(Boolean).join(' · ')}</span>
    </div>
  )
}

const ICONS: Partial<Record<RunPhase, React.JSX.Element>> = {
  read: <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z" />,
  edit: <path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4" />,
  run: <path d="M4 5h16v14H4zM8 10l3 2-3 2M13 15h3" />,
  look: <path d="M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5h.01" />
}

/** What a turn did, a row per kind of work with its time: code read, files changed, commands run, pictures looked at. */
function Did({ t }: { t: RunTurn }): React.JSX.Element | null {
  const [open, setOpen] = useState(false)
  const time = (k: RunPhase): number => t.phases.filter((p) => p.kind === k).reduce((n, p) => n + p.ms, 0)
  const edits = t.moments.filter((m) => m.kind === 'edit')
  const runs = t.moments.filter((m) => m.kind === 'run')
  const failed = runs.filter((m) => m.ok === false)
  const passed = runs.filter((m) => m.ok === true).length
  const look = t.moments.find((m) => m.kind === 'look')
  const groups = COMMAND_KIND.map(([k, label]) => [label, runs.filter((m) => commandKind(m.text) === k)] as const).filter(([, l]) => l.length)
  const reads = t.counts.read ?? 0
  const rows: { k: RunPhase; name: string; detail: React.ReactNode; extra?: React.ReactNode }[] = []
  if (reads) rows.push({ k: 'read', name: 'Read the code', detail: `${reads} ${reads === 1 ? 'file or search' : 'files and searches'}` })
  if (edits.length)
    rows.push({
      k: 'edit',
      name: `Changed ${edits.length} ${edits.length === 1 ? 'file' : 'files'}`,
      detail: (
        <span className="an-files">
          {edits.map((m) => (
            <span key={m.text} className="an-file" title={`${m.text}${m.n && m.n > 1 ? `: changed ${m.n} times` : ''}`}>
              {m.text.split(/[\\/]/).pop()}
              {m.n && m.n > 1 ? <small>×{m.n}</small> : null}
            </span>
          ))}
        </span>
      )
    })
  if (runs.length)
    rows.push({
      k: 'run',
      name: `Ran ${t.counts.run ?? runs.length} commands`,
      detail: (
        <span className="an-runs-sum">
          {passed > 0 && <span className="ok">✓ {passed} passed</span>}
          {failed.length > 0 && <span className="bad">✗ {failed.length} failed</span>}
          <button className="link" onClick={() => setOpen(!open)}>
            {open ? 'Hide commands' : 'Show commands'}
          </button>
        </span>
      ),
      extra: open ? (
        <div className="an-cmds">
          {groups.map(([label, list]) => (
            <div key={label} className="an-cmd-group">
              <div className="an-cmd-label">
                {label} <span>{list.length}</span>
              </div>
              {list.map((m) => (
                <Command key={`${m.at}${m.text}`} m={m} />
              ))}
            </div>
          ))}
        </div>
      ) : failed.length ? (
        <div className="an-cmds">
          {failed.slice(0, FAILS_SHOWN).map((m) => (
            <Command key={`${m.at}${m.text}`} m={m} />
          ))}
        </div>
      ) : null
    })
  if (look) rows.push({ k: 'look', name: 'Looked at it', detail: `${look.n ?? 1} ${look.n === 1 ? 'picture' : 'pictures'}` })
  if (!rows.length) return null
  return (
    <div className="an-did">
      {rows.map((r) => (
        <div key={r.k} className="an-did-row">
          <span className={`an-did-ico an-ph ${r.k}`}>
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {ICONS[r.k]}
            </svg>
          </span>
          <span className="an-did-name">{r.name}</span>
          <span className="an-did-detail">{r.detail}</span>
          <span className="an-did-time">{time(r.k) ? dur(time(r.k)) : ''}</span>
          {r.extra && <div className="an-did-extra">{r.extra}</div>}
        </div>
      ))}
    </div>
  )
}

function Command({ m }: { m: RunTurn['moments'][number] }): React.JSX.Element {
  return (
    <div className={`an-cmd${m.ok === false ? ' bad' : ''}`} title={`${m.ok === undefined ? '' : m.ok ? 'Passed: ' : 'Failed: '}${m.text}`}>
      <b>{m.ok === undefined ? '·' : m.ok ? '✓' : '✗'}</b>
      <code>{m.text}</code>
    </div>
  )
}

/**
 * The run's headline: with its plain words, a ring of the points met and what came of it in a sentence; else the
 * Overseer's last verdict where one was given; else that nothing checked it, with In plain words (one small call, on a press).
 */
function Verdict({ story, words, make }: { story: RunStory; words: RunWords | null; make: () => Promise<void> }): React.JSX.Element {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState('')
  const check = [...story.turns].reverse().find((t) => t.check)?.check
  const press = (): void => {
    setBusy(true)
    setFailed('')
    make()
      .catch((e: unknown) => setFailed(e instanceof Error ? e.message.replace(/^Error invoking remote method [^:]+: (Error: )?/, '') : 'Could not put it in plain words.'))
      .finally(() => setBusy(false))
  }
  if (words) {
    const met = words.points.filter((p) => p.status === 'met').length
    const all = words.points.length
    const reviewed = words.points.some((p) => p.basis === 'verdict')
    return (
      <div className="an-verdict">
        {all > 0 && <Ring met={met} all={all} />}
        <div className="an-verdict-words">
          <div className="an-verdict-line">{words.outcome}</div>
          <div className="an-verdict-sub">
            {words.asked}
            {!reviewed && (
              <span className="an-basis own_word" title="Nothing other than the run checked it: its own checks and report only">
                Not reviewed
              </span>
            )}
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="an-verdict">
      <span className={`an-verdict-ico ${check ? (check.verdict === 'done' ? 'met' : 'not_met') : 'unclear'}`}>{check ? (check.verdict === 'done' ? '✓' : '!') : '?'}</span>
      <div className="an-verdict-words">
        <div className="an-verdict-line">{check ? `Reviewed: ${VERDICT[check.verdict] ?? check.verdict}` : 'Nothing checked whether it did what was asked'}</div>
        {check?.why && <div className="an-verdict-sub">{check.why}</div>}
        {failed && (
          <div className="an-verdict-sub an-fail">
            <span className="an-fail-dot" />
            {failed}
          </div>
        )}
      </div>
      <button className="btn small primary an-words-btn" onClick={press} disabled={busy} title="One small ChatGPT call on your plan; kept with this run">
        {busy ? <span className="an-spin" /> : '✦'} In plain words
      </button>
    </div>
  )
}

/** How many of the points asked for were met, as a ring. */
function Ring({ met, all }: { met: number; all: number }): React.JSX.Element {
  const r = 22
  const c = 2 * Math.PI * r
  const tone = met === all ? 'met' : met === 0 ? 'not_met' : 'part'
  return (
    <div className={`an-ring ${tone}`} title={`${met} of ${all} things asked for met`}>
      <svg viewBox="0 0 56 56" width="56" height="56">
        <circle cx="28" cy="28" r={r} className="track" />
        <circle cx="28" cy="28" r={r} className="fill" strokeDasharray={`${(met / all) * c} ${c}`} transform="rotate(-90 28 28)" />
      </svg>
      <span>
        {met}/{all}
      </span>
    </div>
  )
}

/** Each thing asked for: met, not met or not shown, why, and how we know (a check, the Overseer, or only its own word). */
function Checklist({ words }: { words: RunWords }): React.JSX.Element {
  return (
    <div className="an-check">
      {words.points.map((p, i) => (
        <div key={i} className={`an-check-row ${p.status}`}>
          <span className="an-check-ico" title={STATUS[p.status].label}>
            {STATUS[p.status].icon}
          </span>
          <span className="an-check-asked">{p.asked}</span>
          <span className="an-check-why">{p.why}</span>
          <span className={`an-basis ${p.basis}`} title={BASIS[p.basis].hint}>
            {BASIS[p.basis].label}
          </span>
        </div>
      ))}
    </div>
  )
}

/** The way to start the app that fits the run best: the one whose name shares the most words with what was asked. */
function bestLaunch(launches: AppLaunch[], goal: string): AppLaunch | undefined {
  const asked = goal.toLowerCase()
  const score = (l: AppLaunch): number => l.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2 && asked.includes(w)).length
  return [...launches].sort((a, b) => score(b) - score(a))[0]
}

/**
 * What the result looks like: a cover (the run's last picture, else the app's newest screenshot) with a big Play that
 * starts the project's app the way that fits the run (its other ways as chips), and the run's own last pictures beside it.
 */
function Seen({ story, panel }: { story: RunStory; panel: AppPanel | null }): React.JSX.Element | null {
  const pictures = story.pictures ?? []
  const [way, setWay] = useState<string | undefined>(undefined)
  const [run, setRun] = useState<AppRun | null>(null)
  const [busy, setBusy] = useState(false)
  const canPlay = !!panel && panel.kind !== 'folder'
  if (!canPlay && !pictures.length) return null
  const launches = panel?.launches ?? []
  const picked = launches.find((l) => l.id === way) ?? bestLaunch(launches, story.goal)
  const cover = pictures.at(-1)?.src ?? panel?.shots[0]?.thumb
  const play = (): void => {
    if (!panel) return
    setBusy(true)
    void api.app
      .start(panel.folder, picked?.id)
      .then(setRun)
      .catch((e: unknown) => setRun({ how: 'none', why: e instanceof Error ? e.message : 'It did not start.' }))
      .finally(() => setBusy(false))
  }
  const said = run ? (run.how === 'started' ? 'Started' : run.how === 'running' ? 'Already running' : run.how === 'none' ? run.why : 'Opened') : ''
  return (
    <div className="an-seen">
      {canPlay && (
        <div className="an-play">
          <button className="an-play-cover" onClick={play} disabled={busy} title={`Start ${picked?.name ?? 'the app'} as it is now in its folder`}>
            {cover ? <img src={cover} alt="" /> : <span className="an-play-blank" />}
            <span className="an-play-btn">{busy ? <span className="an-spin" /> : <svg viewBox="0 0 24 24" width="22" height="22"><path d="M8 5v14l11-7z" fill="currentColor" /></svg>}</span>
          </button>
          <div className="an-play-foot">
            <span className="an-play-name">{picked?.name ?? 'Play it'}</span>
            {said && <span className={`an-play-said${run?.how === 'none' ? ' bad' : ''}`}>{said}</span>}
          </div>
          {launches.length > 1 && (
            <div className="an-play-ways">
              {launches.map((l) => (
                <button key={l.id} className={`an-play-way${l.id === picked?.id ? ' on' : ''}`} onClick={() => setWay(l.id)} title={l.note ?? l.name}>
                  {l.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {pictures.length > 0 && (
        <div className="an-shots">
          <div className="usage-label">What it saw</div>
          <div className="an-shots-row">
            {pictures.map((p) => (
              <img key={p.at} src={p.src} alt="" title={new Date(p.at).toLocaleString()} />
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
