import { Suspense, useEffect, useState } from 'react'
import { LAB, Lab } from '@private/renderer/pages'
import type { ChatMetaPatch, ChatSummary, ConnectorStatus, Features, ImageKeyStatus, LabIdea, MarketTool, Memory, PythonStatus, ToolApproval } from '../../shared/api'
import type { Theme } from './theme'
import { ADVICE_LABEL, VISIBILITY } from './visibility'
import { GetKey, KeyField, KeyStatus } from './KeyField'
import { tint } from './tint'
import { setFeatures, useFeatures } from './features'
import { PROOF_DEFAULTS, RULED_PROOFS, SIGN_OFF_LABEL, STRICT_LABEL, ruleFor, type ProofKind, type ProofRule, type ProofRules } from '../../shared/workflow'

const api = window.plotter

export type Tab = 'account' | 'general' | 'features' | 'checking' | 'images' | 'memory' | 'connectors' | 'lab' | 'archived' | 'visibility'

const FEATURE_INFO: { key: keyof Features; name: string; text: string }[] = [
  { key: 'webSearch', name: 'Web search', text: 'Search the web and open links you give. Your question is sent to the web search.' },
  {
    key: 'memory',
    name: 'Memory',
    text: 'Remember things about you across chats (preferences, goals, facts you share). Saved only on this PC; you can see and delete them in the Memory tab.'
  },
  {
    key: 'python',
    name: 'Run Python',
    text: 'Run code for exact maths, data analysis and charts from your Excel/CSV files. Runs in a sandbox on this PC with no internet; downloads Python libraries (numpy, pandas, matplotlib) the first time.'
  },
  { key: 'canvas', name: 'Canvas', text: 'Open long documents and code in an editable side panel next to the chat.' }
]

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }): React.JSX.Element {
  return (
    <button className={`switch ${on ? 'on' : ''}`} role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}>
      <span />
    </button>
  )
}

const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')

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
          <path d="M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V7a3 3 0 0 0-3-3ZM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0" />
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
    case 'lab':
      return (
        <svg {...p}>
          <path d="M9.5 3.5h5M10.5 3.5v6L5 19a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5.5-9.5v-6M7.5 14.5h9" />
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
  { group: 'Account', items: [{ tab: 'account', label: 'Account', words: 'name email plan usage sign out log out chatgpt' }] },
  {
    group: 'App',
    items: [
      { tab: 'general', label: 'General', words: 'theme appearance dark light mode' },
      { tab: 'features', label: 'Features', words: 'web search python canvas tools' },
      { tab: 'checking', label: 'Checking work', words: 'overseer proof check sign off tries strict workflow follow tests picture animation' },
      { tab: 'images', label: 'Images', words: 'image picture photo generate draw openai google gemini nano banana flux api key gpt-image' },
      { tab: 'memory', label: 'Memory', words: 'remember forget memories' },
      { tab: 'connectors', label: 'Connections', words: 'connectors connections plugins google gmail calendar drive notion permissions sign in mcp' }
    ]
  },
  ...(LAB ? [{ group: 'Ideas', items: [{ tab: 'lab' as Tab, label: 'Lab', words: 'lab ideas tests experiments claims try' }] }] : []),
  {
    group: 'Data',
    items: [
      { tab: 'archived', label: 'Archived chats', words: 'archive unarchive delete chats' },
      { tab: 'visibility', label: 'Public & private', words: 'public private github open source repo code visibility privacy' }
    ]
  }
]

export interface SettingsProps {
  initialTab?: Tab
  /** Build on a Lab suggestion (a chat that builds it, beside). */
  onBuild: (idea: LabIdea) => void
  onClose: () => void
  account: { name?: string; email?: string }
  planUsage: boolean
  theme: Theme
  setTheme: (t: Theme) => void
  onUsage: () => void
  onSignOut: () => void
  chats: ChatSummary[]
  onOpenChat: (id: string) => void
  onUpdateChat: (id: string, patch: ChatMetaPatch) => void
  onDeleteChat: (chat: ChatSummary) => void
  /** Opens the Market (where image generation is set up). */
  onOpenMarket?: () => void
}

/** Settings as its own page (as in ChatGPT): navigation on the left, the chosen section in the middle. */
/** The settings sections, without the Lab while it is switched off (a built-in plugin in the Market). */
export function useNav(): typeof NAV {
  const lab = useFeatures().lab
  return lab ? NAV : NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.tab !== 'lab') })).filter((g) => g.items.length)
}

export function Settings(props: SettingsProps): React.JSX.Element {
  const { initialTab = 'account', onClose } = props
  const nav = useNav()
  const labOn = useFeatures().lab
  const [tab, setTab] = useState<Tab>(initialTab)
  const [search, setSearch] = useState('')
  useEffect(() => setTab(initialTab), [initialTab])
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === 'Escape' && !(e.target instanceof HTMLInputElement)) onClose()
    }
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [onClose])
  const q = search.trim().toLowerCase()
  return (
    <div className="settings-page">
      <nav className="settings-nav">
        <div className="settings-heading">Settings</div>
        <input className="settings-search" placeholder="Search settings" value={search} onChange={(e) => setSearch(e.target.value)} />
        {nav.map((g) => {
          const items = g.items.filter((i) => !q || `${i.label} ${i.words}`.toLowerCase().includes(q))
          if (!items.length) return null
          return (
            <div key={g.group} className="settings-group">
              <div className="settings-group-label">{g.group}</div>
              {items.map((i) => (
                <button key={i.tab} className={tab === i.tab ? 'on' : ''} onClick={() => setTab(i.tab)}>
                  <NavIcon tab={i.tab} />
                  {i.label}
                </button>
              ))}
            </div>
          )
        })}
      </nav>
      <section className="settings-body">
        <div className="settings-content">
          {tab === 'account' && <AccountTab {...props} />}
          {tab === 'general' && <GeneralTab theme={props.theme} setTheme={props.setTheme} />}
          {tab === 'features' && <FeaturesTab />}
          {tab === 'checking' && <CheckingTab />}
          {tab === 'images' && <ImagesTab onOpenMarket={props.onOpenMarket} />}
          {tab === 'memory' && <MemoryTab />}
          {tab === 'connectors' && <ConnectorsTab onOpenMarket={props.onOpenMarket} />}
          {tab === 'archived' && <ArchivedTab {...props} />}
          {tab === 'visibility' && <VisibilityTab />}
          {tab === 'lab' && LAB && labOn && (
            <Suspense fallback={<div className="page-loading" />}>
              <Lab embedded onClose={onClose} onOpenChat={props.onOpenChat} onBuild={props.onBuild} />
            </Suspense>
          )}
        </div>
      </section>
    </div>
  )
}

function AccountTab({ account, planUsage, onUsage, onSignOut }: SettingsProps): React.JSX.Element {
  const [confirm, setConfirm] = useState(false)
  return (
    <>
      <h3>Account</h3>
      <p className="settings-lead">The ChatGPT account Plotter signs in with.</p>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Name</div>
          <div className="setting-desc">The name on your ChatGPT account</div>
        </div>
        <span className="setting-value">{account.name || '—'}</span>
      </div>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Email</div>
          <div className="setting-desc">The email your ChatGPT account uses</div>
        </div>
        <span className="setting-value">{account.email || '—'}</span>
      </div>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Plan usage</div>
          <div className="setting-desc">{planUsage ? 'Replies in Plotter count toward your ChatGPT plan.' : 'Plan usage was not granted at sign-in.'}</div>
        </div>
        <button className="btn ghost" onClick={onUsage}>
          Manage usage
        </button>
      </div>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Sign out</div>
          <div className="setting-desc">Sign out of ChatGPT on this PC. Your chats stay here.</div>
        </div>
        {confirm ? (
          <div className="row-actions">
            <button className="btn ghost" onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button className="btn danger" onClick={onSignOut}>
              Sign out
            </button>
          </div>
        ) : (
          <button className="btn ghost" onClick={() => setConfirm(true)}>
            Sign out…
          </button>
        )}
      </div>
    </>
  )
}

function GeneralTab({ theme, setTheme }: { theme: Theme; setTheme: (t: Theme) => void }): React.JSX.Element {
  return (
    <>
      <h3>General</h3>
      <p className="settings-lead">How Plotter looks on this PC.</p>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Theme</div>
          <div className="setting-desc">Light or dark. The moon/sun button on the left switches it too.</div>
        </div>
        <div className="segmented" role="radiogroup" aria-label="Theme">
          {(['light', 'dark'] as Theme[]).map((t) => (
            <button key={t} role="radio" aria-checked={theme === t} className={theme === t ? 'on' : ''} onClick={() => setTheme(t)}>
              {t === 'light' ? 'Light' : 'Dark'}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function ArchivedTab({ chats, onOpenChat, onUpdateChat, onDeleteChat }: SettingsProps): React.JSX.Element {
  const archived = chats.filter((c) => c.archived)
  return (
    <>
      <h3>Archived chats</h3>
      <p className="settings-lead">Chats you archived from the ⋯ menu. They are kept on this PC, just out of the Recent list.</p>
      {archived.length === 0 ? (
        <div className="empty-box">No archived chats.</div>
      ) : (
        archived.map((c) => (
          <div key={c.id} className="setting-row">
            <div className="setting-text">
              <button className="link archived-title" onClick={() => onOpenChat(c.id)}>
                {c.title}
              </button>
              <div className="setting-desc">{new Date(c.updatedAt).toLocaleDateString()}</div>
            </div>
            <div className="row-actions">
              <button className="btn ghost" onClick={() => onUpdateChat(c.id, { archived: false })}>
                Unarchive
              </button>
              <button className="btn ghost danger-text" onClick={() => onDeleteChat(c)}>
                Delete
              </button>
            </div>
          </div>
        ))
      )}
    </>
  )
}

function FeaturesTab(): React.JSX.Element {
  const [f, setF] = useState<Features | null>(null)
  const [py, setPy] = useState<PythonStatus>({ state: 'idle' })
  useEffect(() => {
    void api.features.get().then(setF)
    void api.python.status().then(setPy)
    return api.python.onStatus(setPy)
  }, [])
  if (!f) return <div className="muted">Loading…</div>
  return (
    <>
      <h3>Features</h3>
      <p className="settings-lead">Choose what Plotter may do while answering. Spreadsheet and Word attachments are always read on this PC. Deep research is chosen per message in the + menu.</p>
      {FEATURE_INFO.map((x) => (
        <div key={x.key} className="setting-row">
          <div className="setting-text">
            <div className="setting-name">{x.name}</div>
            <div className="setting-desc">{x.text}</div>
            {x.key === 'python' && f.python && py.state !== 'idle' && (
              <div className="setting-status">{py.state === 'ready' ? 'Python is ready' : py.state === 'loading' ? py.detail : `Problem: ${py.message}`}</div>
            )}
          </div>
          <Toggle on={f[x.key]} label={x.name} onChange={(v) => void setFeatures({ [x.key]: v }).then(setF)} />
        </div>
      ))}
    </>
  )
}

/**
 * How each type of proof is checked when a workflow is followed: whether you give the final word, how many times AI
 * roles rework a not yet before you are told, and how strict the Overseer is. A step can override its own.
 */
function CheckingTab(): React.JSX.Element {
  const [rules, setRules] = useState<ProofRules | null>(null)
  useEffect(() => void api.proofRules.get().then(setRules), [])
  if (!rules) return <div className="muted">Loading…</div>
  const change = (kind: ProofKind, patch: Partial<ProofRule>): void => {
    // only what differs from the default is kept
    const merged = { ...PROOF_DEFAULTS[kind], ...(rules[kind] ?? {}), ...patch }
    const own = Object.fromEntries(Object.entries(merged).filter(([k, v]) => PROOF_DEFAULTS[kind][k as keyof ProofRule] !== v)) as Partial<ProofRule>
    const next: ProofRules = { ...rules }
    if (Object.keys(own).length) next[kind] = own
    else delete next[kind]
    setRules(next)
    void api.proofRules.set(next).then(setRules)
  }
  return (
    <>
      <h3>Checking work</h3>
      {RULED_PROOFS.map((k) => {
        const r = ruleFor({ proof: k.kind }, rules)
        return (
          <div key={k.kind} className="setting-row proof-rule">
            <div className="setting-text">
              <div className="setting-name">{k.label}</div>
              <div className="setting-desc">{k.short}</div>
            </div>
            <div className="proof-rule-controls">
              <label>
                <span>Your word</span>
                <span className="segmented" role="radiogroup" aria-label={`${k.label}: your word`}>
                  {(['none', 'after', 'only'] as const).map((v) => (
                    <button key={v} role="radio" aria-checked={r.signOff === v} className={r.signOff === v ? 'on' : ''} onClick={() => change(k.kind, { signOff: v })}>
                      {SIGN_OFF_LABEL[v]}
                    </button>
                  ))}
                </span>
              </label>
              <label title="How many times the roles fix it themselves before you are told">
                <span>Tries</span>
                <select value={r.tries} disabled={r.signOff === 'only'} onChange={(e) => change(k.kind, { tries: Number(e.target.value) })}>
                  {[0, 1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                <span>Strictness</span>
                <span className="segmented" role="radiogroup" aria-label={`${k.label}: strictness`}>
                  {(['light', 'normal', 'strict'] as const).map((v) => (
                    <button key={v} role="radio" aria-checked={r.strict === v} disabled={r.signOff === 'only'} className={r.strict === v ? 'on' : ''} onClick={() => change(k.kind, { strict: v })}>
                      {STRICT_LABEL[v]}
                    </button>
                  ))}
                </span>
              </label>
            </div>
          </div>
        )
      })}
    </>
  )
}

/**
 * Pictures: drawn by the chats (free, always on). An image model (OpenAI, Google or the user's own provider), with
 * the user's own API key, is a ready-made tool in the Market, set up and switched on there.
 */
function ImagesTab({ onOpenMarket }: { onOpenMarket?: () => void }): React.JSX.Element {
  const [st, setSt] = useState<ImageKeyStatus | null>(null)
  useEffect(() => void api.images.status().then(setSt), [])
  if (!st) return <div className="muted">Loading…</div>
  return (
    <>
      <h3>Images</h3>
      <p className="settings-lead">
        Ask any chat for a picture. ChatGPT and Claude Code draw it themselves as a vector picture (free, on your plans): good for icons, logos, illustrations and banners. For photos and detailed artwork, set up Image generation in the Market with your own API key (OpenAI, Google or another provider).
      </p>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Drawn pictures</div>
          <div className="setting-desc">Always on. Each picture can be saved as a PNG.</div>
        </div>
        <span className="setting-value">On</span>
      </div>
      <div className="setting-row">
        <div className="setting-text">
          <div className="setting-name">Image generation</div>
          <div className="setting-desc">
            {st.models.length === 0
              ? 'Not part of this build.'
              : st.on
                ? `On in the Market: ${st.models.find((m) => m.id === st.options.model)?.label ?? st.options.model}.`
                : st.set
                  ? 'Set up but switched off in the Market.'
                  : 'A tool in the Market: add a provider’s API key there to use it.'}
          </div>
        </div>
        {st.models.length > 0 && onOpenMarket && (
          <button className="btn small" onClick={onOpenMarket}>
            Open the Market
          </button>
        )}
      </div>
    </>
  )
}

function MemoryTab(): React.JSX.Element {
  const [list, setList] = useState<Memory[] | null>(null)
  const [confirmClear, setConfirmClear] = useState(false)
  useEffect(() => void api.memory.list().then(setList), [])
  if (!list) return <div className="muted">Loading…</div>
  return (
    <>
      <h3>Memory</h3>
      <p className="settings-lead">What Plotter remembers about you. It is saved only on this PC and sent with your messages so answers fit you. Ask in a chat to remember or forget something, or delete it here.</p>
      {list.length === 0 ? (
        <div className="empty-box">Nothing remembered yet. Try “Remember that I’m studying for 컴활 2급”.</div>
      ) : (
        <>
          <ul className="memory-list">
            {list
              .slice()
              .reverse()
              .map((m) => (
                <li key={m.id}>
                  <span>{m.text}</span>
                  <span className="memory-date">{new Date(m.at).toLocaleDateString()}</span>
                  <button className="memory-del" title="Forget this" onClick={() => void api.memory.remove(m.id).then(setList)}>
                    ×
                  </button>
                </li>
              ))}
          </ul>
          {confirmClear ? (
            <div className="row-actions">
              <span>Forget all {list.length} memories? This can’t be undone.</span>
              <button className="btn danger" onClick={() => void api.memory.clear().then((l) => (setList(l), setConfirmClear(false)))}>
                Forget all
              </button>
              <button className="btn ghost" onClick={() => setConfirmClear(false)}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="btn ghost" onClick={() => setConfirmClear(true)}>
              Forget everything…
            </button>
          )}
        </>
      )}
    </>
  )
}

const CONN_LEVELS: [ToolApproval, string, string][] = [
  ['ask', 'Always ask', 'Ask before reading or changing anything'],
  ['read', 'Allow read-only tools', 'Read without asking; ask before changes'],
  ['low', 'Allow low-risk tools', 'Low-risk tools run without asking; destructive ones ask'],
  ['all', 'Allow all tools', 'Never ask. Riskier']
]
const levelName = (l: ToolApproval | undefined): string => CONN_LEVELS.find((x) => x[0] === l)?.[1] ?? CONN_LEVELS[2]![1]

const CONN_ICON = {
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  api: 'M9 3v5M15 3v5M7 8h10v3a5 5 0 0 1-10 0zM12 16v5',
  mcp: 'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3Z',
  chevron: 'm9 6 6 6-6 6'
} as const
const ConnIcon = ({ name, size = 20 }: { name: keyof typeof CONN_ICON; size?: number }): React.JSX.Element => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={CONN_ICON[name]} />
  </svg>
)

type ConnOpen = { kind: 'google' } | { kind: 'notion' } | { kind: 'browser' } | { kind: 'tool'; id: string } | null

/**
 * Connections, laid out like ChatGPT's Settings › Plugins: a default permission, then every connection (Google,
 * Notion, the Market's tools, the browser) with its permission level; each opens to its account, permissions
 * and switch. The Market is where new ones are found.
 */
function ConnectorsTab({ onOpenMarket }: { onOpenMarket?: () => void }): React.JSX.Element {
  const [list, setList] = useState<ConnectorStatus[] | null>(null)
  const [tools, setTools] = useState<MarketTool[]>([])
  const [levels, setLevels] = useState<Record<string, ToolApproval>>({})
  // a popular service's own logo, for tools added from the Market's Popular list
  const [logos, setLogos] = useState<Record<string, { src: string; made?: boolean }>>({})
  const [q, setQ] = useState('')
  const [open, setOpen] = useState<ConnOpen>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [gid, setGid] = useState('')
  const load = (): void => {
    void api.connectors.list().then(setList)
    void api.market
      .list()
      .then(setTools)
      .catch(() => setTools([]))
    void api.plugins
      .builtinApproval()
      .then(setLevels)
      .catch(() => setLevels({}))
    void Promise.all([api.plugins.list(), api.plugins.popularIcons(), api.images.icons().catch(() => ({}) as Record<string, string>)])
      .then(([plugins, icons, providers]) => {
        const byTool: Record<string, { src: string; made?: boolean }> = {}
        // the built-in connections show their providers' own logos too
        if (providers['google']) byTool['google'] = { src: providers['google'] }
        if (icons['notion']) byTool['notion'] = { src: icons['notion'] }
        for (const p of plugins) {
          // a popular service's official logo, else the plugin's own (or the one Plotter made for it)
          const id = p.catalogId?.startsWith('popular:') ? p.catalogId.slice(8) : ''
          const logo = id && icons[id] ? { src: icons[id]! } : p.icon ? { src: p.icon, made: !!p.madeIcon } : null
          if (logo) for (const t of p.toolIds) byTool[t] = logo
        }
        setLogos(byTool)
      })
      .catch(() => setLogos({}))
  }
  useEffect(load, [])
  const act = async <T,>(key: string, f: () => Promise<T>): Promise<void> => {
    setBusy(key)
    setError(null)
    try {
      await f()
      load()
    } catch (e) {
      setError(errText(e))
    } finally {
      setBusy(null)
    }
  }
  if (!list) return <div className="muted">Loading…</div>
  const google = list.find((c) => c.id === 'google')!
  const notion = list.find((c) => c.id === 'notion')!
  const needle = q.trim().toLowerCase()
  const match = (...s: (string | undefined)[]): boolean => !needle || s.join(' ').toLowerCase().includes(needle)
  const def = levels['default'] ?? 'low'

  const status = (c: ConnectorStatus): string => (c.connected ? (c.enabled ? 'Connected' : 'Switched off') : c.configured ? 'Not connected' : 'Not set up')
  const toolStatus = (t: MarketTool): string => (t.mcp?.auth === 'oauth' && !t.signedIn ? 'Not signed in' : !t.connected ? 'Switched off' : t.approval ? levelName(t.approval) : `${levelName(def)} (default)`)

  const rowOf = (key: string, icon: keyof typeof CONN_ICON, name: string, desc: string, right: string, onOpen: () => void): React.JSX.Element => (
    <button key={key} className="conn-row" onClick={onOpen}>
      <span className={`conn-icon ${logos[key] ? 'logo' : 'tint'} ${logos[key]?.made ? 'made' : ''}`} style={logos[key] ? undefined : tint(name)}>
        {logos[key] ? <img src={logos[key]!.src} alt="" /> : <ConnIcon name={icon} />}
      </span>
      <span className="conn-text">
        <b>{name}</b>
        <span>{desc}</span>
      </span>
      <span className="conn-state">{right}</span>
      <ConnIcon name="chevron" size={16} />
    </button>
  )

  const levelsPicker = (value: ToolApproval | undefined, onPick: (l: ToolApproval) => void): React.JSX.Element => (
    <div className="conn-levels" role="radiogroup">
      {CONN_LEVELS.map(([l, name, line]) => (
        <label key={l} className={`conn-level ${value === l ? 'on' : ''}`}>
          <input type="radio" name="conn-level" checked={value === l} onChange={() => onPick(l)} />
          <span>
            <b>{name}</b>
            <span>{line}</span>
          </span>
        </label>
      ))}
    </div>
  )

  const detailHead = (icon: keyof typeof CONN_ICON, name: string, desc: string, actions?: React.ReactNode): React.JSX.Element => (
    <>
      <div className="conn-crumb">
        <button className="link" onClick={() => (setOpen(null), setError(null))}>
          Connections
        </button>{' '}
        › {name}
      </div>
      <div className="conn-detail-head">
        <span className={`conn-icon big ${logos[name.toLowerCase()] ? 'logo' : 'tint'}`} style={logos[name.toLowerCase()] ? undefined : tint(name)}>
          {logos[name.toLowerCase()] ? <img src={logos[name.toLowerCase()]!.src} alt="" /> : <ConnIcon name={icon} size={24} />}
        </span>
        <span className="conn-text">
          <b>{name}</b>
          <span>{desc}</span>
        </span>
        {actions}
      </div>
      {error && <div className="settings-error">{error}</div>}
    </>
  )

  if (open?.kind === 'google')
    return (
      <div className="conn-detail">
        {detailHead('link', 'Google', google.covers, google.connected ? <Toggle on={google.enabled} label="Use Google in chats" onChange={(v) => void act('g-en', () => api.connectors.setEnabled('google', v))} /> : undefined)}
        <h4>Account</h4>
        {!google.configured ? (
          <div className="connector-setup">
            <KeyStatus name="Google" saved={false} missingText="No Google sign-in app yet" />
            <label className="tf-field">
              <span>Client ID</span>
              <input placeholder="…apps.googleusercontent.com" value={gid} spellCheck={false} onChange={(e) => setGid(e.target.value)} />
            </label>
            <KeyField
              label="Client secret"
              saveLabel="Save"
              note="Kept encrypted on this PC and sent only to Google."
              onSave={async (secret) => {
                if (!gid.trim()) throw new Error('Paste the Client ID too.')
                await api.connectors.setGoogleClient(gid.trim(), secret)
                load()
              }}
            />
            <div className="key-gets">
              <GetKey url="https://console.cloud.google.com/flows/enableapi?apiid=gmail.googleapis.com,calendar-json.googleapis.com,drive.googleapis.com" label="Turn on Gmail, Calendar and Drive" />
              <GetKey url="https://console.cloud.google.com/auth/audience" label="Add yourself as a test user" />
              <GetKey url="https://console.cloud.google.com/auth/clients/create" label="Create a desktop sign-in app" />
            </div>
          </div>
        ) : google.connected ? (
          <KeyStatus name="Google" saved savedText={`Connected${google.account ? ` as ${google.account}` : ''}`} removeLabel="Disconnect" onRemove={() => void act('g-off', () => api.connectors.disconnect('google'))} />
        ) : (
          <div className="conn-account">
            <KeyStatus name="Google" saved={false} missingText="Not connected" />
            <button className="btn small primary" disabled={busy !== null} onClick={() => void act('g-on', () => api.connectors.connect('google'))}>
              {busy === 'g-on' ? 'Finish in your browser…' : 'Connect Google'}
            </button>
            <button className="btn small" disabled={busy !== null} onClick={() => void act('g-reset', () => api.connectors.disconnect('google'))}>
              Change client
            </button>
          </div>
        )}
        <h4>Permissions</h4>
        <p className="conn-note">Read-only: chats search and read, never send, edit or delete.</p>
      </div>
    )

  if (open?.kind === 'notion')
    return (
      <div className="conn-detail">
        {detailHead('link', 'Notion', notion.covers, notion.connected ? <Toggle on={notion.enabled} label="Use Notion in chats" onChange={(v) => void act('n-en', () => api.connectors.setEnabled('notion', v))} /> : undefined)}
        <h4>Account</h4>
        {notion.connected ? (
          <>
            <KeyStatus name="Notion" saved savedText={`Connected${notion.account ? ` to ${notion.account}` : ''}`} removeLabel="Disconnect" onRemove={() => void act('n-off', () => api.connectors.disconnect('notion'))} />
            <p className="conn-note">Chats see the pages you share with it in Notion (a page’s ⋯ › Connections).</p>
          </>
        ) : (
          <div className="connector-setup">
            <KeyStatus name="Notion" saved={false} missingText="No Notion secret yet" />
            <KeyField
              label="Integration secret"
              placeholder="ntn_…"
              saveLabel="Connect"
              note="Kept encrypted on this PC and sent only to Notion."
              getUrl="https://www.notion.so/profile/integrations"
              getLabel="Get a Notion integration secret"
              onSave={async (token) => {
                await api.connectors.setNotionToken(token)
                load()
              }}
            />
          </div>
        )}
        <h4>Permissions</h4>
        <p className="conn-note">Read-only: chats search and read the pages you shared with the integration.</p>
      </div>
    )

  if (open?.kind === 'browser')
    return (
      <div className="conn-detail">
        {detailHead('globe', 'Browser', 'Chats open, read and use pages in the pane beside the chat')}
        <h4>Permissions</h4>
        {levelsPicker(levels['browser'] ?? 'low', (l) => void act('b-lvl', () => api.plugins.setBuiltinApproval('browser', l)))}
      </div>
    )

  const tool = open?.kind === 'tool' ? tools.find((t) => t.id === open.id) : undefined
  if (tool)
    return (
      <div className="conn-detail">
        {detailHead(
          tool.kind === 'api' ? 'api' : 'mcp',
          tool.name,
          tool.description,
          <>
            <Toggle on={tool.connected} label={`Use ${tool.name} in chats`} onChange={(v) => void act('t-on', () => api.market.setConnected(tool.id, v))} />
          </>
        )}
        <h4>Account</h4>
        <div className="conn-account">
          {tool.mcp?.auth === 'oauth' ? (
            tool.signedIn ? (
              <>
                <span>Signed in</span>
                <button className="btn small" disabled={busy !== null} onClick={() => void act('t-out', () => api.market.signOut(tool.id))}>
                  Sign out
                </button>
              </>
            ) : (
              <>
                <span>Not signed in</span>
                <button className="btn small primary" disabled={busy !== null} onClick={() => void act('t-in', () => api.market.signIn(tool.id))}>
                  {busy === 't-in' ? 'Finish in your browser…' : 'Sign in'}
                </button>
              </>
            )
          ) : tool.hasSecret ? (
            <span>Key saved, encrypted on this PC (change it in the Market)</span>
          ) : (
            <span>{tool.kind === 'mcp' && tool.mcp?.transport === 'stdio' ? 'Runs on this PC' : 'No account needed'}</span>
          )}
        </div>
        <h4>Permissions</h4>
        {levelsPicker(tool.approval ?? def, (l) => void act('t-lvl', () => api.market.setApproval(tool.id, l)))}
        <div className="conn-foot">
          <button
            className="btn small danger-text"
            onClick={() => {
              if (confirm(`Remove ${tool.name}?`)) void act('t-rm', () => api.market.remove(tool.id)).then(() => setOpen(null))
            }}
          >
            Remove
          </button>
        </div>
      </div>
    )

  const rows: React.JSX.Element[] = []
  if (match('Google gmail calendar drive', google.covers)) rows.push(rowOf('google', 'link', 'Google', google.covers, status(google), () => setOpen({ kind: 'google' })))
  if (match('Notion', notion.covers)) rows.push(rowOf('notion', 'link', 'Notion', notion.covers, status(notion), () => setOpen({ kind: 'notion' })))
  for (const t of tools.filter((t) => match(t.name, t.description))) rows.push(rowOf(t.id, t.kind === 'api' ? 'api' : 'mcp', t.name, t.description, toolStatus(t), () => setOpen({ kind: 'tool', id: t.id })))
  if (match('Browser web pages')) rows.push(rowOf('browser', 'globe', 'Browser', 'Chats open, read and use pages in the pane beside the chat', levelName(levels['browser'] ?? 'low'), () => setOpen({ kind: 'browser' })))

  return (
    <>
      <div className="conn-head">
        <h3>Connections</h3>
        {onOpenMarket && (
          <button className="btn" onClick={onOpenMarket}>
            Browse the Market
          </button>
        )}
      </div>
      <input className="conn-search" placeholder="Search connections" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="conn-default">
        <span className="conn-text">
          <b>Default permission</b>
          <span>When chats must ask before using a connection</span>
        </span>
        <select value={def} onChange={(e) => void act('def', () => api.plugins.setBuiltinApproval('default', e.target.value as ToolApproval))}>
          {CONN_LEVELS.map(([l, name]) => (
            <option key={l} value={l}>
              {name}
            </option>
          ))}
        </select>
      </div>
      {error && <div className="settings-error">{error}</div>}
      <div className="conn-list">{rows.length ? rows : <p className="muted">Nothing matches.</p>}</div>
    </>
  )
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
    void api.memory.list().then((l) => setMemCount(l.length))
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
      <div className="chat-list-label">Memory</div>
      <button className="side-item" onClick={() => onSettings('memory')}>
        🧠 Saved memories
        <span className="side-meta">{memCount}</span>
      </button>
      <button className="side-item" onClick={() => onSettings('features')}>
        ⚙ All settings
      </button>
    </div>
  )
}

/** Which parts of Plotter are public (in the GitHub repo) and which are private, with advice and the tradeoff. */
function VisibilityTab(): React.JSX.Element {
  const all = VISIBILITY.flatMap((g) => g.items)
  const count = (f: (a: (typeof all)[number]) => boolean): number => all.filter(f).length
  return (
    <>
      <h3>Public &amp; private</h3>
      <p className="settings-lead">
        What anyone can see in Plotter’s GitHub repo, and what stays private. The rule: code that uses your ChatGPT plan stays public (OpenAI’s plan-usage track is for
        open-source apps); the rest lives in a private folder that’s built into the same app, so nothing is slower. The costs are a second repo to keep, and that code
        pushed before the move stays in the public history.
      </p>
      <div className="vis-summary">
        <div className="vis-stat">
          <b>{count((a) => a.now === 'private')}</b>
          <span>private</span>
        </div>
        <div className="vis-stat">
          <b>{count((a) => a.advice === 'must-public')}</b>
          <span>public: uses ChatGPT</span>
        </div>
        <div className="vis-stat accent">
          <b>{count((a) => a.advice === 'stay-public')}</b>
          <span>public by choice</span>
        </div>
      </div>
      {VISIBILITY.map((g) => (
        <section key={g.title} className="vis-group">
          <h4>{g.title}</h4>
          <p className="vis-lead">{g.lead}</p>
          {g.items.map((it) => (
            <div key={it.name} className="vis-row">
              <div className="vis-main">
                <div className="vis-name">{it.name}</div>
                <div className="vis-why">{it.why}</div>
                <div className="vis-trade">{it.tradeoff}</div>
              </div>
              <div className="vis-badges">
                <span className={`vis-badge now-${it.now}`}>{it.now === 'private' ? '🔒 Private' : '🌐 Public'}</span>
                {it.advice !== 'keep-private' && <span className={`vis-badge advice-${it.advice}`}>{ADVICE_LABEL[it.advice]}</span>}
              </div>
            </div>
          ))}
        </section>
      ))}
    </>
  )
}
