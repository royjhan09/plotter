/** Loops that only decorate pause in place once nobody has used the window for a few seconds (the `resting` class on
 *  the page, styled in plotter.css), and go on at the next move or key: left looping, the mascot's sky kept Plotter's
 *  window drawing 60 frames a second at rest. Input inside the browser panel's pages does not reach the window, so the
 *  loops rest while the user browses there too. */
const QUIET_MS = 8000

export function restWhenQuiet(): void {
  const root = document.documentElement
  let last = performance.now()
  let timer = 0
  const later = (): void => {
    const left = QUIET_MS - (performance.now() - last)
    if (left > 0) timer = window.setTimeout(later, left)
    else {
      timer = 0
      root.classList.add('resting')
    }
  }
  const wake = (): void => {
    last = performance.now()
    root.classList.remove('resting')
    if (!timer) timer = window.setTimeout(later, QUIET_MS)
  }
  for (const type of ['pointermove', 'pointerdown', 'keydown', 'wheel']) window.addEventListener(type, wake, { passive: true, capture: true })
  wake()
}
