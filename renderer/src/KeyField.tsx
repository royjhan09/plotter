import { useState } from 'react'

/**
 * Plotter's one way to ask for a provider's API key (or token, or secret), used everywhere one is needed: the
 * provider's logo and name, whether a key is saved at a glance (a green or amber pill), the field to paste it
 * first (for people who have one), and one button that opens the exact page where the provider makes one. No list
 * of steps, no instructions or reminders beyond that. The key is checked and stored by whoever calls onSave.
 */

const OUT = 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6'
const CHECK = 'M5 12.5 10 17 19 7'

function Glyph({ d, size = 14 }: { d: string; size?: number }): React.JSX.Element {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}

/** The orange button to the page where the provider makes a key. */
export function GetKey({ url, label }: { url: string; label: string }): React.JSX.Element {
  return (
    <a className="btn small key-guide-go" href={url} target="_blank" rel="noreferrer">
      {label} <Glyph d={OUT} />
    </a>
  )
}

/** Saved or not, at a glance: a green pill with the key's last characters and Remove, or an amber one. */
export function KeyStatus({ name, hint, saved, onRemove, removeLabel = 'Remove', savedText, missingText }: { name: string; hint?: string; saved: boolean; onRemove?: () => void; removeLabel?: string; savedText?: string; missingText?: string }): React.JSX.Element {
  return saved ? (
    <div className="key-status ok">
      <span className="key-pill ok">
        <Glyph d={CHECK} /> {savedText ?? `${name} key saved`}
      </span>
      {hint && <span className="key-status-hint">ends in {hint.replace('…', '')}</span>}
      {onRemove && (
        <button className="link key-status-remove" onClick={onRemove}>
          {removeLabel}
        </button>
      )}
    </div>
  ) : (
    <div className="key-status">
      <span className="key-pill missing">{missingText ?? `No ${name} key yet`}</span>
    </div>
  )
}

/**
 * The field to paste a key, a Save button beside it, a line on where it goes, and the button to get one.
 * onSave checks and stores it (throwing a message to show when the provider refuses it).
 */
export function KeyField({
  label,
  placeholder,
  getUrl,
  getLabel,
  note,
  saveLabel = 'Save key',
  onSave,
  autoFocus
}: {
  label: string
  placeholder?: string
  getUrl?: string
  getLabel?: string
  note?: string
  saveLabel?: string
  onSave: (key: string) => Promise<unknown>
  autoFocus?: boolean
}): React.JSX.Element {
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const save = async (): Promise<void> => {
    if (!key.trim() || busy) return
    setBusy(true)
    setError(null)
    try {
      await onSave(key.trim())
      setKey('')
    } catch (e) {
      setError((e instanceof Error ? e.message : String(e)).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="key-guide">
      <label className="tf-field">
        <span>{label}</span>
        <div className="images-key-form">
          <input
            type="password"
            placeholder={placeholder}
            value={key}
            autoComplete="off"
            spellCheck={false}
            autoFocus={autoFocus}
            onChange={(e) => setKey(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void save()}
          />
          <button className="btn small primary" disabled={!key.trim() || busy} onClick={() => void save()}>
            {busy ? 'Checking…' : saveLabel}
          </button>
        </div>
        <em>{note ?? 'Kept encrypted on this PC.'}</em>
      </label>
      {error && <div className="settings-error">{error}</div>}
      {getUrl && <GetKey url={getUrl} label={getLabel ?? 'Get a key'} />}
    </div>
  )
}
