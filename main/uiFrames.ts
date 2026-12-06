import { randomUUID } from 'node:crypto'

/**
 * Interactive ```ui previews. The model's HTML may contain scripts (a quiz that checks answers, tabs,
 * toggles), so it must never run inside Plotter's own page. Each preview is stored here under a random id
 * and served as its own document, from a separate origin, with a strict policy:
 *   - the iframe is sandboxed with allow-scripts only (no allow-same-origin), so it gets an opaque origin:
 *     no access to Plotter's page, storage, cookies or the preload bridge;
 *   - the response's Content-Security-Policy allows inline script and style but no network at all
 *     (no fetch, no remote images, fonts or scripts), so nothing can be sent anywhere;
 *   - no forms, popups or top-level navigation (not granted by the sandbox).
 * The page tells Plotter its height with postMessage so the card fits the content.
 */

/**
 * A plugin's own screen (served from its folder: plotter-plugin://<id>/<path>, in development the bridge's /plugin/<id>/):
 * scripts and styles from its own files (named by its own address: in a frame sandboxed with scripts only the page's
 * origin is opaque, so 'self' would match nothing) and inline, pictures, fonts and media from its files or data,
 * nothing from the network.
 */
export const pluginScreenCsp = (own: string): string =>
  `default-src 'none'; script-src ${own} 'unsafe-inline'; style-src ${own} 'unsafe-inline'; img-src ${own} data: blob:; font-src ${own} data:; media-src ${own} data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'`

const MAX = 300
const frames = new Map<string, string>()

export const UI_FRAME_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; font-src data:; media-src data:; form-action 'none'; base-uri 'none'"

/**
 * Keeps a preview's HTML and returns its id. live: a page that shows the preview as it is being written; the
 * chat posts the HTML so far ({ plotterUiLive }) and it is put in place without running its scripts (the
 * finished preview is then served as its own page, scripts and all).
 */
export function putUiFrame(html: string, dark: boolean, live = false): string {
  const id = randomUUID()
  frames.set(id, wrap(live ? '<div id="plotter-live"></div>' : html, dark, live))
  while (frames.size > MAX) frames.delete(frames.keys().next().value!)
  return id
}

export function getUiFrame(id: string): string | undefined {
  return frames.get(id)
}

function wrap(body: string, dark: boolean, live = false): string {
  return `<!doctype html><html><head><meta charset="utf-8">
<meta name="color-scheme" content="${dark ? 'dark' : 'light'}">
<style>
  html, body { margin: 0; background: transparent; }
  body { padding: 2px; font: 14px/1.5 'Segoe UI Variable Text', 'Segoe UI', 'Malgun Gothic', system-ui, sans-serif;
         color: ${dark ? '#ececec' : '#1f1f1f'}; overflow: hidden; }
  * { box-sizing: border-box; }
  img, svg { max-width: 100%; }
  button { font: inherit; cursor: pointer; }
</style></head><body>${body}
<script>
  (function () {
    var last = 0;
    function report() {
      // the content's own height, so a preview can shrink again (the page's scrollHeight is never less than the frame,
      // and a full-window overlay such as a win dialog's dim adds nothing)
      var b = document.body;
      var h = Math.ceil(Math.max(b.scrollHeight, b.getBoundingClientRect().height));
      if (h !== last) { last = h; parent.postMessage({ plotterUiHeight: h }, '*'); }
    }
    new ResizeObserver(report).observe(document.body);${
      live
        ? `
    window.addEventListener('message', function (e) {
      if (e.source !== parent || !e.data || typeof e.data.plotterUiLive !== 'string') return;
      document.getElementById('plotter-live').innerHTML = e.data.plotterUiLive;
      report();
    });`
        : ''
    }
    window.addEventListener('load', report);
    report();
  })();
</script></body></html>`
}
