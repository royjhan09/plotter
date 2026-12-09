/**
 * What a window tells its app's record: a page opened, a feature used, slow frames and its first paint, through the
 * send it is given (a desktop app's IPC, a web app's dev server). Nothing runs at rest: slow frames are counted by a
 * passive observer and sent a minute after the first one (or when the page changes), never on a timer of their own.
 */
export type TrackSend = (kind: 'open' | 'use' | 'slow' | 'start', name: string, n?: number, ms?: number) => void

export interface Tracker {
  /** A page opened (the first one shown counts too; slow frames so far go to the page it leaves), or a feature used. */
  track: (kind: 'open' | 'use', name: string) => void
  /** Counts frames over 50 ms (long animation frames) on the page they happen on; started once with the app. */
  watchFrames: () => void
  /** The first screen is drawn (its time from the page's start; a desktop app's main times it from the process). */
  firstPaint: () => void
}

export function makeTracker(send: TrackSend): Tracker {
  let page = ''
  let slow = 0
  let worst = 0
  let timer: number | undefined
  function sendSlow(): void {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = undefined
    if (slow) send('slow', page, slow, Math.round(worst))
    slow = 0
    worst = 0
  }
  return {
    track(kind, name) {
      if (kind === 'open') {
        if (name === page) return
        sendSlow()
        page = name
      }
      send(kind, name)
    },
    watchFrames() {
      if (typeof PerformanceObserver === 'undefined' || !PerformanceObserver.supportedEntryTypes?.includes('long-animation-frame')) return
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) {
          slow += 1
          worst = Math.max(worst, e.duration)
        }
        timer ??= window.setTimeout(sendSlow, 60_000)
      }).observe({ type: 'long-animation-frame' })
    },
    firstPaint: () => void requestAnimationFrame(() => window.setTimeout(() => send('start', 'paint', undefined, Math.round(performance.now()))))
  }
}
