import { useEffect, useState } from 'react'
import { BROWSER_PANE, LAB, WAY } from '@private/renderer/pages'
import type { ConnectorStatus, Features } from '../../shared/api'
import { setFeatures, useFeatures } from './features'

/**
 * What the rail shows of Settings, without the Settings page (Settings.tsx, loaded the first time it opens): its
 * sections and their icons (the rail's panel lists them), and the Customize panel's quick switches.
 */

const api = window.plotter

export type Tab = 'account' | 'analysis' | 'general' | 'features' | 'checking' | 'images' | 'memory' | 'connectors' | 'way' | 'lab' | 'archived' | 'downloads' | 'visibility'

export const FEATURE_INFO: { key: keyof Features; name: string; text: string }[] = [
  { key: 'webSearch', name: 'Web search', text: 'Search the web and open links you give. Your question is sent to the web search.' },
  {
    key: 'memory',
    name: 'About you',
    text: 'Remember lasting facts about you across chats (preferences, setup, goals). Saved only on this PC; see and change them in About you.'
  },
  {
    key: 'python',
    name: 'Run Python',
    text: 'Run code for exact maths, data analysis and charts from your Excel/CSV files. Runs in a sandbox on this PC with no internet; downloads Python libraries (numpy, pandas, matplotlib) the first time.'
  },
  { key: 'canvas', name: 'Canvas', text: 'Open long documents and code in an editable side panel next to the chat.' }
]

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }): React.JSX.Element {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}

/** Line icons for the settings navigation. */
export function NavIcon({ tab }: { tab: Tab | 'back' }): React.JSX.Element {
  const p = { viewBox: '0 0 24 24', width: 18, height: 18, fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
  switch (tab) {
    case 'back':
      return (
        <svg {...p}>
          <path d="M15 5 8 12l7 7" />
        </svg>
      )
    case 'account':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="10" r="3" />
          <path d="M6.5 18.5a6.5 6.5 0 0 1 11 0" />
        </svg>
      )
    case 'analysis':
      return (
        <svg {...p}>
          <path d="M12 3a9 9 0 1 0 9 9h-9z" />
          <path d="M15 3.5A9 9 0 0 1 20.5 9H15z" />
        </svg>
      )
    case 'general':
      return (
        <svg {...p}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2.5v2.5M12 19v2.5M4.6 4.6l1.8 1.8M17.6 17.6l1.8 1.8M2.5 12H5M19 12h2.5M4.6 19.4l1.8-1.8M17.6 6.4l1.8-1.8" />
        </svg>
      )
    case 'checking':
      return (
        <svg {...p}>
          <path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z" />
          <path d="m9 12 2 2 4-4" />
        </svg>
      )
    case 'images':
      return (
        <svg {...p}>
          <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
          <circle cx="9" cy="10" r="1.8" />
          <path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" />
        </svg>
      )
    case 'features':
      return (
        <svg {...p}>
          <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
          <circle cx="16" cy="7" r="2" />
          <circle cx="10" cy="17" r="2" />
        </svg>
      )
    case 'memory':
      return (
        <svg {...p}>
          <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 20.5a7.5 7.5 0 0 1 15 0" />
        </svg>
      )
    case 'connectors':
      return (
        <svg {...p}>
          <path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0ZM12 16v5" />
        </svg>
      )
    case 'visibility':
      return (
        <svg {...p}>
          <path d="M12 3 4.5 6v5.5c0 4.4 3.1 8.2 7.5 9.5 4.4-1.3 7.5-5.1 7.5-9.5V6Z" />
          <path d="M12 3v18" />
        </svg>
      )
    case 'way':
      return (
        <svg {...p}>
          <circle cx="6" cy="6" r="2.5" />
          <circle cx="18" cy="18" r="2.5" />
          <path d="M8.5 6H15a3 3 0 0 1 0 6H9a3 3 0 0 0 0 6h6.5" />
        </svg>
      )
    case 'lab':
      return (
        <svg {...p}>
          <path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5.5-9.5v-6M7.5 14.5h9" />
        </svg>
      )
    case 'downloads':
      return (
        <svg {...p}>
          <path d="M12 4v11m-5-5 5 5 5-5M5 20h14" />
        </svg>
      )
    case 'archived':
      return (
        <svg {...p}>
          <rect x="3" y="4" width="18" height="5" rx="1.5" />
          <path d="M5 9v9a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V9M10 13h4" />
        </svg>
      )
  }
}

export const NAV: { group: string; items: { tab: Tab; label: string; words: string }[] }[] = [
  {
    group: 'Account',
    items: [
      { tab: 'account', label: 'Account', words: 'name email plan sign out log out chatgpt' },
      { tab: 'analysis', label: 'Analysis', words: 'analysis usage tokens plan limit forecast lost cost calls claude chatgpt spent where features speed disk' }
    ]
  },
  {
    group: 'App',
    items: [
      { tab: 'general', label: 'General', words: 'theme appearance dark light mode' },
      { tab: 'features', label: 'Features', words: 'web search python canvas tools' },
      { tab: 'checking', label: 'Checking work', words: 'overseer proof check sign off tries strict workflow follow tests picture animation' },
      { tab: 'images', label: 'Images', words: 'image picture photo generate draw openai google gemini nano banana flux api key gpt-image' },
      { tab: 'memory', label: 'About you', words: 'remember forget memory memories facts preferences decided' },
      { tab: 'connectors', label: 'Connections', words: 'connectors connections plugins google gmail calendar drive notion permissions sign in mcp' },
      ...(WAY ? [{ tab: 'way' as Tab, label: 'Plotter’s way', words: 'way steps next suggest guide offer does it yours behave flow decide features' }] : [])
    ]
  },
  ...(LAB ? [{ group: 'Ideas', items: [{ tab: 'lab' as Tab, label: 'Lab', words: 'lab ideas tests experiments claims try' }] }] : []),
  {
    group: 'Data',
    items: [
      { tab: 'archived', label: 'Archived chats', words: 'archive unarchive delete chats' },
      ...(BROWSER_PANE ? [{ tab: 'downloads' as Tab, label: 'Downloads', words: 'download downloads allow allowed sites browser files always ask' }] : []),
      { tab: 'visibility', label: 'Public & private', words: 'public private github open source repo code visibility privacy' }
    ]
  }
]

/** The settings sections, without the Lab or Plotter's way while it is switched off (built-in plugins in the Market). */
export function useNav(): typeof NAV {
  const f = useFeatures()
  const off = new Set<Tab>([...(f.lab ? [] : ['lab' as Tab]), ...(f.way ? [] : ['way' as Tab])])
  return off.size ? NAV.map((g) => ({ ...g, items: g.items.filter((i) => !off.has(i.tab)) })).filter((g) => g.items.length) : NAV
}

/** The rail's Customize panel: quick switches, connectors and memory, each a click away from Settings. */
export function CustomizePanel({ open, onSettings }: { open: boolean; onSettings: (tab: Tab) => void }): React.JSX.Element {
  const [f, setF] = useState<Features | null>(null)
  const [conn, setConn] = useState<ConnectorStatus[]>([])
  const [memCount, setMemCount] = useState(0)
  useEffect(() => {
    if (!open) return
    void api.features.get().then(setF)
    void api.connectors.list().then(setConn)
    void api.decided.you().then((l) => setMemCount(l.length))
  }, [open])
  return (
    <div className="customize">
      <div className="chat-list-label">Tools</div>
      {f &&
        FEATURE_INFO.map((x) => (
          <div key={x.key} className="side-row" title={x.text}>
            <span className="side-row-name">{x.name}</span>
            <Toggle on={f[x.key]} label={x.name} onChange={(v) => void setFeatures({ [x.key]: v }).then(setF)} />
          </div>
        ))}
      <div className="chat-list-label">Connectors</div>
      {conn.map((c) => (
        <button key={c.id} className="side-item" onClick={() => onSettings('connectors')}>
          <span className={`dot ${c.connected ? (c.enabled ? 'on' : 'paused') : ''}`} />
          {c.name}
          <span className="side-meta">{c.connected ? (c.enabled ? 'Connected' : 'Paused') : 'Set up'}</span>
        </button>
      ))}
      <div className="chat-list-label">About you</div>
      <button className="side-item" onClick={() => onSettings('memory')}>
        Facts kept
        <span className="side-meta">{memCount}</span>
      </button>
      <button className="side-item" onClick={() => onSettings('features')}>
        ⚙ All settings
      </button>
    </div>
  )
}
