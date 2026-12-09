/**
 * What the window tells the event record (Settings › Analysis): a page opened, a feature asked for, slow frames and
 * its first paint. Nothing runs at rest: slow frames are counted by a passive observer and sent a minute after the
 * first one (or when the page changes), never on a timer of their own.
 */
const api = window.plotter
let page = ''
let slow = 0
let worst = 0
let timer: number | undefined

const send = (kind: 'open' | 'use' | 'slow' | 'start', name: string, n?: number, ms?: number): void => void api?.events?.track(kind, name, n, ms).catch(() => undefined)

function sendSlow(): void {
  if (timer !== undefined) window.clearTimeout(timer)
  timer = undefined
  if (slow) send('slow', page, slow, Math.round(worst))
  slow = 0
  worst = 0
}

/** A page opened (the first one shown counts too; slow frames so far go to the page it leaves), or a feature used. */
export function track(kind: 'open' | 'use', name: string): void {
  if (kind === 'open') {
    if (name === page) return
    sendSlow()
    page = name
  }
  send(kind, name)
}

/** Counts frames over 50 ms (long animation frames) on the page they happen on; started once with the app. */
export function watchFrames(): void {
  if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) {
      slow += 1
      worst = Math.max(worst, e.duration)
    }
    timer ??= window.setTimeout(sendSlow, 60_000)
  }).observe({ type: 'long-animation-frame' })
}

/** The first screen is drawn: its time from the process's start is taken in the main process. */
export const firstPaint = (): void => void requestAnimationFrame(() => window.setTimeout(() => send('start', 'paint')))
