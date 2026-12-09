/**
 * What the window does at rest over a few seconds: frames asked for (requestAnimationFrame, counted by wrapping it),
 * frames drawn, long frames, and the CSS animations running with what they animate (they ask for no frames, so a
 * count of 0 can hide them). still: pause every running animation for that many seconds first (to measure what they
 * cost). Used by Analysis › Speed's Check at rest and by the dev readout debug:atRest, loaded only when asked for.
 */
export interface AtRest {
  askedFrames: number
  drawnFrames: number
  longFrames: number
  running: number
  anims: { name: string; on: string; props: string }[]
}

export function measureAtRest(still = 0, ms = 3000): Promise<AtRest> {
  if (still > 0) {
    const paused = document.getAnimations().filter((a) => a.playState === 'running')
    paused.forEach((a) => a.pause())
    window.setTimeout(() => paused.forEach((a) => a.play()), still * 1000)
  }
  return new Promise((done) => {
    let asked = 0
    let drawn = 0
    let long = 0
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = (f) => (asked++, raf.call(window, f))
    const end = performance.now() + ms
    const count = (): void => {
      drawn++
      if (performance.now() < end) raf.call(window, count)
    }
    raf.call(window, count)
    let obs: PerformanceObserver | null = null
    try {
      obs = new PerformanceObserver((l) => (long += l.getEntries().length))
      obs.observe({ type: 'long-animation-frame', buffered: false })
    } catch {
      obs = null
    }
    window.setTimeout(() => {
      window.requestAnimationFrame = raf
      obs?.disconnect()
      const anims = document
        .getAnimations()
        .filter((a) => a.playState === 'running')
        .map((a) => {
          const effect = a.effect as KeyframeEffect | null
          const t = effect?.target as Element | null | undefined
          const props = (effect?.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k)).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k))
          // the attribute, so an SVG element's class reads the same
          const cls = t ? (t.getAttribute('class') ?? '') : ''
          return { name: (a as CSSAnimation).animationName ?? a.constructor.name, on: t ? `${t.tagName}.${cls.split(' ').join('.')}`.slice(0, 70) : '', props: [...new Set(props)].join(',') }
        })
      done({ askedFrames: asked, drawnFrames: drawn, longFrames: long, running: anims.length, anims: anims.slice(0, 40) })
    }, ms + 100)
  })
}
