import { memo, useContext, useEffect, useMemo, useRef } from 'react'
import { Marked, type Tokens } from 'marked'
import { markedHighlight } from 'marked-highlight'
import markedKatex from 'marked-katex-extension'
import hljs from 'highlight.js/lib/common'
import DOMPurify from 'dompurify'
import 'katex/dist/katex.min.css'
import 'highlight.js/styles/atom-one-dark.css'
import { liveUi, renderChart, renderMermaid, renderUi } from './visuals'
import { useTheme } from './theme'
import { CanvasCard, parseCanvas } from './Canvas'
import { ToolRuns } from './ToolRunCard'
import { AskCard } from './AskCard'
import { Takeaways } from './Takeaways'
import type { ToolRun } from '../../shared/api'
import { KitScope } from './kitScope'
import { expandKitTags, KitOffers } from '@private/renderer/kitTags'
import { askTerminal, TERMINAL } from '@private/renderer/terminalLink'
import { runnable } from '../../shared/shellBlock'

/**
 * Replies as rich Markdown: tables, highlighted code, math (KaTeX), coloured callouts (> [!TIP] …), and
 * visual blocks (```chart, ```mermaid, ```ui, ```takeaways, ```ask). A reply is split into text pieces and visual pieces; each
 * visual is drawn as soon as its block is complete, while the rest of the reply is still streaming.
 */

const VISUAL_LANGS = new Set(['chart', 'mermaid', 'ui'])
const toB64 = (s: string): string => btoa(String.fromCharCode(...new TextEncoder().encode(s)))

const md = new Marked(
  { gfm: true, breaks: true },
  markedHighlight({
    emptyLangClass: 'hljs',
    langPrefix: 'hljs language-',
    highlight(code, lang) {
      if (VISUAL_LANGS.has(lang)) return code
      const language = hljs.getLanguage(lang) ? lang : 'plaintext'
      return hljs.highlight(code, { language }).value
    }
  }),
  markedKatex({ throwOnError: false, nonStandard: true, output: 'html' }),
  {
    renderer: {
      code(token: Tokens.Code) {
        const lang = (token.lang ?? '').trim().toLowerCase()
        if (!VISUAL_LANGS.has(lang)) return false
        return `<div class="viz" data-kind="${lang}" data-src="${toB64(token.text)}"><div class="viz-wait">${lang === 'chart' ? 'Drawing chart…' : lang === 'ui' ? 'Drawing preview…' : 'Drawing diagram…'}</div></div>`
      },
      table(token: Tokens.Table) {
        // default table, wrapped so wide tables scroll instead of squeezing
        const head = token.header.map((c, i) => `<th${align(token.align[i])}>${this.parser.parseInline(c.tokens)}</th>`).join('')
        const rows = token.rows
          .map((r) => `<tr>${r.map((c, i) => `<td${align(token.align[i])}>${this.parser.parseInline(c.tokens)}</td>`).join('')}</tr>`)
          .join('')
        return `<div class="table-wrap"><table><thead><tr>${head}</tr></thead><tbody>${rows}</tbody></table></div>`
      }
    }
  }
)

function align(a: 'center' | 'left' | 'right' | null | undefined): string {
  return a ? ` style="text-align:${a}"` : ''
}

/** \( … \) and \[ … \] → $ … $ and $$ … $$ (models use both), outside code. */
function normalizeMath(text: string): string {
  return text
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g)
    .map((part, i) =>
      i % 2 === 1
        ? part
        : money(part.replace(/\\\[([\s\S]+?)\\\]/g, (_m, m: string) => `\n$$\n${m.trim()}\n$$\n`).replace(/\\\(([\s\S]+?)\\\)/g, (_m, m: string) => `$${m.trim()}$`))
    )
    .join('')
}

/**
 * Money is not math: a $ followed by a number ($30, $12.08) stays a dollar sign unless what follows it up to the next $
 * looks like a formula (=, ^, _, \, braces). Without this, "from $30 to $12.08" became one garbled formula.
 */
function money(text: string): string {
  return text.replace(/\$(?=\d)([^$\n]*)/g, (whole, rest: string) => (/[=^_\\{}]/.test(rest) ? whole : `&#36;${rest}`))
}

const CALLOUT_TITLES: Record<string, string> = { note: 'Note', tip: 'Tip', important: 'Important', warning: 'Warning', caution: 'Caution' }

/** GitHub-style alerts: > [!TIP] … → a coloured box. */
function callouts(html: string): string {
  return html.replace(/<blockquote>\s*<p>\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*(?:<br>)?\s*/gi, (_m, kind: string) => {
    const k = kind.toLowerCase()
    return `<blockquote class="callout ${k}"><p class="callout-title">${CALLOUT_TITLES[k]}</p><p>`
  })
}

/** Web citations like ([example.com](url)) → a small source chip, as in ChatGPT. */
function citeChips(html: string): string {
  return html.replace(/\(\s*<a href="([^"]+)"[^>]*>((?:www\.)?[\w-]+(?:\.[\w-]+)+)<\/a>\s*\)/g, (_m, href: string, site: string) => ` <a class="cite" href="${href}">${site.replace(/^www\./, '')}</a>`)
}

function toHtml(text: string): string {
  // Web-search answers sometimes carry empty citation links like ([]()): drop them.
  const tidy = text.replace(/\s*\(\[\]\([^)]*\)\)/g, '').replace(/\[\]\([^)]*\)/g, '')
  const raw = md.parse(normalizeMath(tidy), { async: false })
  const clean = DOMPurify.sanitize(callouts(raw), { USE_PROFILES: { html: true, svg: true, mathMl: true }, ADD_ATTR: ['target'] })
  // pictures from the web load lazily and tell no site where they are shown
  return citeChips(clean).replace(/<a /g, '<a target="_blank" rel="noreferrer" ').replace(/<img /g, '<img loading="lazy" referrerpolicy="no-referrer" ')
}

type Piece =
  | { kind: 'text'; text: string }
  | { kind: 'visual'; lang: string; src: string }
  | { kind: 'canvas'; lang: string; src: string }
  | { kind: 'tools'; ids: string[] }
  | { kind: 'pending'; lang: string; src: string }

/**
 * Splits a reply at top-level ```chart / ```mermaid / ```ui / ```canvas blocks and [[tool:id]] markers
 * (where a Plotter tool ran; markers one after another make one piece). An unclosed block at the end is "pending".
 */
function splitPieces(text: string): Piece[] {
  const lines = text.split('\n')
  const pieces: Piece[] = []
  let buf: string[] = []
  const flush = (): void => {
    if (buf.join('').trim()) pieces.push({ kind: 'text', text: buf.join('\n') })
    buf = []
  }
  for (let i = 0; i < lines.length; i++) {
    const tool = /^\[\[tool:([\w-]+)\]\]$/.exec(lines[i]!.trim())
    if (tool) {
      flush()
      // runs one after another become one piece (they fold into one Activity row)
      const prev = pieces[pieces.length - 1]
      if (prev?.kind === 'tools') prev.ids.push(tool[1]!)
      else pieces.push({ kind: 'tools', ids: [tool[1]!] })
      continue
    }
    // notes at the end of a reply are for Plotter (kit-uses: the kit pieces used; role-wish: a tool the role lacked; lab-idea: an untested idea for the Lab), never shown, even mid-stream
    if (/^```[ \t]*(kit-uses|role-wish|lab-idea|decided|guest-offer|takeaways-offer|board)[ \t]*$/i.test(lines[i]!.trimEnd())) {
      let j = i + 1
      while (j < lines.length && !/^```[ \t]*$/.test(lines[j]!.trimEnd())) j++
      i = j
      continue
    }
    const open = /^```[ \t]*(chart|mermaid|ui|takeaways|ask|canvas(?::[\w+#.-]+)?)[ \t]*$/i.exec(lines[i]!.trimEnd())
    if (!open) {
      buf.push(lines[i]!)
      continue
    }
    const lang = open[1]!.toLowerCase()
    let close = -1
    for (let j = i + 1; j < lines.length; j++) {
      if (/^```[ \t]*$/.test(lines[j]!.trimEnd())) {
        close = j
        break
      }
    }
    flush()
    if (close < 0) {
      pieces.push({ kind: 'pending', lang, src: lines.slice(i + 1).join('\n') })
      return pieces
    }
    const src = lines.slice(i + 1, close).join('\n')
    if (lang.startsWith('canvas')) pieces.push({ kind: 'canvas', lang: lang.slice('canvas:'.length), src })
    else pieces.push({ kind: 'visual', lang, src })
    i = close
  }
  flush()
  return pieces
}

const WAIT = (lang: string): string =>
  lang.startsWith('canvas') ? 'Writing in canvas…' : ({ chart: 'Drawing chart…', mermaid: 'Drawing diagram…', ui: 'Drawing preview…', takeaways: 'Gathering what you could take…', ask: 'Writing questions…' } as Record<string, string>)[lang] ?? 'Drawing…'

/** One finished visual. Memoised on its source, so later text arriving does not redraw it. */
const Visual = memo(function Visual({ lang, src }: { lang: string; src: string }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const theme = useTheme()
  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (lang === 'chart') return renderChart(el, src)
    if (lang === 'ui') return renderUi(el, src)
    void renderMermaid(el, src)
    return undefined
  }, [lang, src, theme])
  return <div ref={ref} className="viz" />
})

/**
 * A ```ui preview, drawn as it is written: while the block streams, the HTML so far is shown live; once the
 * block closes, the finished preview (scripts and all) takes its place. Same component throughout, so the
 * preview is not remounted when the block completes.
 */
function UiPiece({ src, done }: { src: string; done: boolean }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const live = useRef<ReturnType<typeof liveUi> | null>(null)
  const theme = useTheme()
  const { projectId } = useContext(KitScope)
  useEffect(() => {
    const el = ref.current
    if (!el || done) return
    if (!live.current) live.current = liveUi(el)
    const view = live.current
    // kit tags are filled in from the chat's kit (latest wins: an older fill arriving late is dropped by liveUi)
    void expandKitTags(src, projectId).then((html) => view.update(html))
  }, [src, done, projectId])
  useEffect(() => {
    const el = ref.current
    if (!el || !done) return
    let cleanup: (() => void) | null = null
    let gone = false
    void expandKitTags(src, projectId).then((html) => {
      if (gone) return
      cleanup = renderUi(el, html)
      live.current?.stop()
      live.current = null
    })
    return () => {
      gone = true
      cleanup?.()
    }
  }, [src, done, theme, projectId])
  useEffect(() => () => live.current?.stop(), [])
  return <div ref={ref} className="viz" />
}

const PLAY = '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>'

/** A text piece. Copy buttons on code (and Run on a one-line shell command); any visual nested inside (e.g. in a list)
 * is drawn once settled. */
const TextPiece = memo(function TextPiece({ text, live }: { text: string; live: boolean }): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  const theme = useTheme()
  const { terminalFolder } = useContext(KitScope)
  const html = useMemo(() => toHtml(text), [text])
  useEffect(() => {
    const root = ref.current
    if (!root) return
    // a picture from the web that will not load (gone, or the site refuses) becomes a link to it, never a broken box
    const broken = (e: Event): void => {
      const img = e.target
      if (!(img instanceof HTMLImageElement) || !img.src) return
      const a = document.createElement('a')
      a.className = 'md-pic-link'
      a.href = img.src
      a.target = '_blank'
      a.rel = 'noreferrer'
      a.textContent = `Picture: ${img.alt || new URL(img.src).hostname.replace(/^www\./, '')}`
      img.replaceWith(a)
    }
    root.addEventListener('error', broken, true)
    // one that failed before this ran
    root.querySelectorAll('img').forEach((img) => img.complete && img.naturalWidth === 0 && img.src && broken({ target: img } as unknown as Event))
    root.querySelectorAll('pre').forEach((pre) => {
      pre.querySelector(':scope > .code-acts')?.remove()
      const code = pre.querySelector('code')
      const acts = document.createElement('div')
      acts.className = 'code-acts'
      // a finished one-line shell command: Run types it into the terminal beside the chat (only on this press)
      const command = TERMINAL && !live ? runnable(/language-([\w-]+)/.exec(code?.className ?? '')?.[1], code?.textContent ?? '') : null
      if (command) {
        const r = document.createElement('button')
        r.className = 'run'
        r.title = 'Run in the terminal'
        r.innerHTML = `${PLAY}<span>Run</span>`
        r.onclick = () => askTerminal({ folder: terminalFolder?.() ?? null, command })
        acts.appendChild(r)
      }
      const b = document.createElement('button')
      b.className = 'copy'
      b.textContent = 'Copy'
      b.onclick = () => {
        void navigator.clipboard.writeText(code?.innerText ?? pre.innerText)
        b.textContent = 'Copied'
        setTimeout(() => (b.textContent = 'Copy'), 1500)
      }
      acts.appendChild(b)
      pre.appendChild(acts)
    })
    const cleanups: (() => void)[] = [() => root.removeEventListener('error', broken, true)]
    if (live) return () => cleanups.forEach((c) => c())
    root.querySelectorAll<HTMLDivElement>('.viz[data-src]').forEach((el) => {
      const src = new TextDecoder().decode(Uint8Array.from(atob(el.dataset['src'] ?? ''), (c) => c.charCodeAt(0)))
      if (el.dataset['kind'] === 'chart') cleanups.push(renderChart(el, src))
      else if (el.dataset['kind'] === 'ui') cleanups.push(renderUi(el, src))
      else void renderMermaid(el, src)
    })
    return () => cleanups.forEach((c) => c())
  }, [html, live, theme, terminalFolder])
  return <div ref={ref} dangerouslySetInnerHTML={{ __html: html }} />
})

export function Markdown({ text, streaming = false, runs, answer }: { text: string; streaming?: boolean; runs?: ToolRun[]; answer?: string | null }): React.JSX.Element {
  const pieces = useMemo(() => splitPieces(text), [text])
  const scope = useContext(KitScope)
  return (
    <div className="md">
      {pieces.map((p, i) => {
        const last = i === pieces.length - 1
        if (p.kind === 'visual') return p.lang === 'ui' ? <UiPiece key={i} src={p.src} done /> : p.lang === 'takeaways' ? <Takeaways key={i} src={p.src} /> : p.lang === 'ask' ? <AskCard key={i} src={p.src} answer={answer} /> : <Visual key={i} lang={p.lang} src={p.src} />
        if (p.kind === 'canvas') return <CanvasCard key={i} doc={parseCanvas(p.lang, p.src)} auto={streaming} />
        if (p.kind === 'tools') {
          const list = p.ids.map((id) => runs?.find((r) => r.id === id)).filter((r): r is ToolRun => !!r)
          return list.length ? <ToolRuns key={i} runs={list} live={streaming && last} /> : null
        }
        if (p.kind === 'pending' && p.lang === 'ui' && streaming) return <UiPiece key={i} src={p.src} done={false} />
        if (p.kind === 'pending')
          return streaming ? (
            <div key={i} className="viz">
              <div className="viz-wait">{WAIT(p.lang)}</div>
            </div>
          ) : (
            // the reply ended inside an unclosed block: show what there is as code
            <TextPiece key={i} text={text.slice(text.lastIndexOf('```'))} live={false} />
          )
        return <TextPiece key={i} text={p.text} live={streaming && last} />
      })}
      {!streaming && <KitOffers text={text} projectId={scope.projectId} chatTitle={scope.chatTitle} />}
    </div>
  )
}
