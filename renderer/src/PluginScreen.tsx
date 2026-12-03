import { useEffect, useRef, useState } from 'react'
import type { PluginCall, PluginInfo } from '../../shared/api'
import { SplitHandle } from './SplitHandle'
import { currentTheme } from './theme'

const api = window.plotter

/** The kit's tokens a plugin screen gets as CSS variables, so it looks like Plotter. */
const TOKENS = ['--accent', '--accent-press', '--leaf', '--ink', '--muted', '--surface', '--soft', '--line', '--line-strong', '--bad', '--font', '--role-body', '--role-name', '--role-desc', '--role-label', '--role-section']

/** Where a plugin screen sits: beside its chat. */
export interface PluginScreenTarget {
  pluginId: string
  chatId?: string
}

/**
 * A plugin's own screen beside the chat: its page in an iframe sandboxed with scripts only, served from its folder
 * with no network (main/uiFrames PLUGIN_SCREEN_CSP). It talks to Plotter only by postMessage, and only with this
 * frame: { plotter: { id, kind, … } } asks (its own tools, its storage, its project folder when granted, or a draft
 * for the message box), and { plotter: { id, result | error } } answers; { plotter: { tokens } } gives the kit's look.
 */
export function PluginScreen({ target }: { target: PluginScreenTarget }): React.JSX.Element | null {
  const [plugin, setPlugin] = useState<PluginInfo | null>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  useEffect(() => {
    void api.plugins.list().then((l) => setPlugin(l.find((p) => p.id === target.pluginId && p.screen) ?? null))
  }, [target.pluginId])

  useEffect(() => {
    const onMessage = (e: MessageEvent): void => {
      const win = frame.current?.contentWindow
      if (!win || e.source !== win) return
      const m = (e.data as { plotter?: { id?: unknown; kind?: unknown } & Record<string, unknown> } | null)?.plotter
      if (!m || (typeof m.id !== 'string' && typeof m.id !== 'number')) return
      const answer = (r: { result?: unknown; error?: string }): void => win.postMessage({ plotter: { id: m.id, ...r } }, '*')
      if (m.kind === 'draft') {
        // the screen fills the message box; the user reads it and sends it
        window.dispatchEvent(new CustomEvent('plotter-draft', { detail: { chatId: target.chatId, text: String(m['text'] ?? '').slice(0, 20000) } }))
        return answer({ result: true })
      }
      // its own chat only: what the screen says about a chat is not used
      const call = { ...m, chatId: target.chatId } as unknown as PluginCall
      api.plugins.call(target.pluginId, call).then(
        (result) => answer({ result }),
        (err: unknown) => answer({ error: (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') })
      )
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [target.pluginId, target.chatId])

  const sendTokens = (): void => {
    const css = getComputedStyle(document.documentElement)
    const tokens = Object.fromEntries(TOKENS.map((t) => [t, css.getPropertyValue(t).trim()]).filter(([, v]) => v))
    frame.current?.contentWindow?.postMessage({ plotter: { tokens, theme: currentTheme() } }, '*')
  }

  if (!plugin?.screen) return null
  return (
    <aside className="canvas-panel plugin-screen">
      <SplitHandle kind="workflow" />
      <header className="canvas-head">
        {plugin.icon ? <img className="plugin-screen-logo" src={plugin.icon} alt="" /> : null}
        <span className="canvas-title">{plugin.screen.title}</span>
      </header>
      <iframe
        ref={frame}
        className="plugin-screen-frame"
        title={plugin.screen.title}
        // scripts only (in development, as previews, the bridge's own origin where a browser refuses opaque frames from loopback)
        sandbox={api.ui.sandbox}
        referrerPolicy="no-referrer"
        src={api.plugins.screenUrl(plugin.id, plugin.screen.entry)}
        onLoad={sendTokens}
      />
    </aside>
  )
}
