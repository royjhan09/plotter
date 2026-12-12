import { useCallback, useEffect, useState } from 'react'
import type { AppPanel, AppRun, TrackState } from '../../shared/api'
import { showRun } from './appRun'
import { HUE, HueIcon, Tile, hueStyle, type Look } from './hue'
import { Bars, Ring, SplitBar } from './viz'

const api = window.plotter

/** How long ago, in a few characters. */
function ago(ms: number): string {
  const m = Math.round((Date.now() - ms) / 60000)
  if (m < 1) return 'now'
  if (m < 60) return `${m}m`
  const h = Math.round(m / 60)
  return h < 24 ? `${h}h` : `${Math.round(h / 24)}d`
}

const ICON = {
  window: 'M4.5 4.5h15A1.5 1.5 0 0 1 21 6v12a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V6a1.5 1.5 0 0 1 1.5-1.5zM3 8.5h18',
  pad: 'M7 8h10a4 4 0 0 1 4 4v1.5a3 3 0 0 1-5.4 1.8L14.5 14h-5l-1.1 1.3A3 3 0 0 1 3 13.5V12a4 4 0 0 1 4-4zM7.5 10.5v3M6 12h3M15.5 11h.01M17.5 13h.01',
  code: 'M8 8l-4 4 4 4M16 8l4 4-4 4M13.5 6l-3 12',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
  folder: 'M3.5 7A1.5 1.5 0 0 1 5 5.5h4l2 2h8A1.5 1.5 0 0 1 20.5 9v8.5A1.5 1.5 0 0 1 19 19H5a1.5 1.5 0 0 1-1.5-1.5z',
  play: 'M8 5.5v13l10.5-6.5z',
  restart: 'M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4',
  credits: 'M7 3.5h7l4 4v13H7zM14 3.5v4h4M9.5 12h6M9.5 15.5h6',
  picture: 'M4.5 5h15v14h-15zM4.5 15l4-4 4 4 3-3 4 4M15 9h.01',
  build: 'M4 20h16M6 20V10l6-5 6 5v10M10 20v-5h4v5',
  commit: 'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 12h6M15 12h6'
}
const KIND_LOOK: Record<AppPanel['kind'], Look> = {
  electron: { hue: HUE.cyan, icon: ICON.window },
  godot: { hue: HUE.blue, icon: ICON.pad },
  terminal: { hue: HUE.grey, icon: ICON.code },
  page: { hue: HUE.indigo, icon: ICON.globe },
  folder: { hue: HUE.amber, icon: ICON.folder }
}
/** A track's state as a colour and a word (the word on hover). */
const STATE: Record<TrackState, { hue: string; name: string }> = {
  done: { hue: HUE.green, name: 'Ready' },
  needs: { hue: HUE.red, name: 'Needs you' },
  running: { hue: HUE.purple, name: 'Building' },
  checking: { hue: HUE.blue, name: 'Checking' },
  playing: { hue: HUE.blue, name: 'Playing it' },
  merging: { hue: HUE.teal, name: 'Merging' },
  waiting: { hue: HUE.grey, name: 'Waiting' }
}
const ORDER: TrackState[] = ['done', 'merging', 'playing', 'checking', 'running', 'needs', 'waiting']

function Glyph({ d, size = 14, fill }: { d: string; size?: number; fill?: boolean }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill={fill ? 'currentColor' : 'none'} stroke={fill ? 'none' : 'currentColor'} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/** The App panel beside the chats: what was built, pictured, with Start, Stop and Restart, its ways to start, how far the build is, its changes and its screenshots. */
export function AppPane(p: { chatId?: string; projectId?: string; toast: (message: string) => void }): React.JSX.Element {
  const { chatId, projectId, toast } = p
  const [panel, setPanel] = useState<AppPanel | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => void api.app.panel(chatId ?? null, projectId ?? null).then(setPanel, () => setPanel(null)), [chatId, projectId])
  useEffect(load, [load])
  // read again only when an app starts or stops in this folder: nothing runs while the panel sits open
  const folder = panel?.folder
  useEffect(() => (folder ? api.app.onChanged((f) => f.toLowerCase() === folder.toLowerCase() && load()) : undefined), [folder, load])
  const act = (go: () => Promise<AppRun | null>): void => {
    if (!folder || busy) return
    setBusy(true)
    void go()
      .then((r) => r && showRun(r, folder, toast), (e: unknown) => toast(`It could not start: ${e instanceof Error ? e.message : String(e)}`))
      .finally(() => (setBusy(false), load()))
  }
  if (panel === undefined) return <aside className="app-pane" aria-label="App" />
  if (panel === null)
    return (
      <aside className="app-pane ap-none" aria-label="App">
        <Tile look={KIND_LOOK.folder} size="lg" />
        <span>No folder yet</span>
      </aside>
    )
  const run = panel.running
  const look = KIND_LOOK[panel.kind]
  const cover = panel.shots[0]
  const counts = ORDER.map((s) => ({ s, n: panel.ready.filter((r) => r.state === s).length })).filter((c) => c.n)
  const done = panel.ready.filter((r) => r.state === 'done').length
  const changes = panel.activity.reduce((a, b) => a + b, 0)
  return (
    <aside className="app-pane" aria-label="App" style={hueStyle(look.hue)}>
      <div className="ap-body">
        <section className={`ap-cover ${cover ? '' : 'blank'}`}>
          {cover ? <img src={cover.thumb} alt="" draggable={false} /> : <HueIcon look={look} size={56} />}
          <span className="ap-kind" title={panel.folder}>
            <Glyph d={look.icon} size={12} />
            {panel.kindName}
          </span>
          {run ? (
            <>
              <span className="ap-live" title={run.launch ?? 'Running'}>
                <i />
                <b>{run.launch ?? 'Running'}</b>
                <small>{ago(run.since)}</small>
              </span>
              <span className="ap-ctl">
                <button title="Restart" disabled={busy} onClick={() => act(() => api.app.restart(panel.folder))}>
                  <Glyph d={ICON.restart} />
                </button>
                <button title="Stop" disabled={busy} onClick={() => act(async () => (await api.app.stop(panel.folder), null))}>
                  <svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true">
                    <rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" />
                  </svg>
                </button>
              </span>
            </>
          ) : (
            <button className="ap-play" title="Start" disabled={busy} onClick={() => act(() => api.app.start(panel.folder))}>
              <Glyph d={ICON.play} size={24} fill />
            </button>
          )}
        </section>

        <section className="ap-stats">
          {panel.ready.length > 0 && (
            <div className="ap-stat" title={counts.map((c) => `${c.n} ${STATE[c.s].name.toLowerCase()}`).join(', ')}>
              <Ring part={done} whole={panel.ready.length} />
              <span>
                <b>
                  {done}/{panel.ready.length}
                </b>
                <small>ready</small>
              </span>
            </div>
          )}
          <div className="ap-stat" title={`${changes} changes in two weeks, ${panel.activity.at(-1) ?? 0} today`}>
            <Bars values={panel.activity} />
            <span>
              <b>{changes}</b>
              <small>changes</small>
            </span>
          </div>
          <button className="ap-stat" title={panel.shotDir ?? 'No screenshots yet'} disabled={!panel.shotDir} onClick={() => panel.shotDir && void api.claudeCode.openFolder(panel.shotDir)}>
            <Tile look={{ hue: HUE.pink, icon: ICON.picture }} size="sm" />
            <span>
              <b>{panel.shotCount}</b>
              <small>shots</small>
            </span>
          </button>
        </section>

        {panel.launches.length > 0 && (
          <section className="ap-sec">
            <h3 className="ap-h">
              <Glyph d={ICON.play} size={11} fill />
              Ways to start
            </h3>
            <div className="ap-ways">
              {panel.launches.map((l) => (
                <button key={l.id} className="ap-way" title={[l.note, l.command ?? l.args.join(' ')].filter(Boolean).join('\n')} disabled={busy || !!run} onClick={() => act(() => api.app.start(panel.folder, l.id))}>
                  <Tile look={{ hue: HUE.purple, icon: l.command ? ICON.code : ICON.play }} size="sm" />
                  <b>{l.name}</b>
                </button>
              ))}
            </div>
          </section>
        )}

        {panel.ready.length > 0 && (
          <section className="ap-sec">
            <h3 className="ap-h">
              <Glyph d={ICON.build} size={12} />
              Built so far
            </h3>
            <SplitBar tall parts={counts.map((c) => ({ n: c.n, hue: STATE[c.s].hue, name: STATE[c.s].name.toLowerCase() }))} />
            <div className="ap-tracks">
              {panel.ready.map((r) => (
                <span key={r.name} className="ap-track" style={hueStyle(STATE[r.state].hue)} title={`${STATE[r.state].name}${r.note ? `: ${r.note}` : ''}`}>
                  <i />
                  {r.name}
                </span>
              ))}
            </div>
          </section>
        )}

        {panel.commits.length > 0 && (
          <section className="ap-sec">
            <h3 className="ap-h">
              <Glyph d={ICON.commit} size={12} />
              Changes
            </h3>
            <ol className="ap-line">
              {panel.commits.map((c) => (
                <li key={c.hash} title={`${c.subject}\n${c.hash} · ${new Date(c.at).toLocaleString()}`}>
                  <span>{c.subject}</span>
                  <small>{ago(c.at)}</small>
                </li>
              ))}
            </ol>
          </section>
        )}

        {panel.shots.length > 1 && (
          <section className="ap-shots">
            {panel.shots.slice(1).map((s) => (
              <button key={s.path} title={`${s.path.split(/[\\/]/).pop()} · ${ago(s.at)}`} onClick={() => void api.claudeCode.openFolder(s.path)}>
                <img src={s.thumb} alt="" draggable={false} />
              </button>
            ))}
          </section>
        )}

        <section className="ap-files">
          <button title={panel.folder} onClick={() => void api.claudeCode.openFolder(panel.folder)}>
            <HueIcon look={KIND_LOOK.folder} size={15} />
            Folder
          </button>
          {panel.credits && (
            <button title={panel.credits} onClick={() => void api.claudeCode.openFolder(panel.credits!)}>
              <HueIcon look={{ hue: HUE.teal, icon: ICON.credits }} size={15} />
              Credits
            </button>
          )}
        </section>
      </div>
    </aside>
  )
}
