import { BUILT_IN, type SynthSound } from '../../shared/assets'

/**
 * Sounds for prototypes: the built-in ones are short tunes played by the browser (no files), the user's come from the
 * asset library (fetched once, then kept). One music track plays at a time, looping, while its screen is on.
 */

const api = window.plotter
let ctx: AudioContext | null = null
const audio = (): AudioContext => (ctx ??= new AudioContext())

/** Each built-in sound: its notes (frequency in Hz, length in s), the wave, and whether it slides to the next note. */
const TUNES: Record<SynthSound, { notes: [number, number][]; wave: OscillatorType; slide?: boolean; gain?: number }> = {
  coin: { notes: [[988, 0.07], [1319, 0.16]], wave: 'square', gain: 0.08 },
  jump: { notes: [[300, 0.02], [620, 0.14]], wave: 'square', slide: true, gain: 0.07 },
  hurt: { notes: [[330, 0.04], [140, 0.18]], wave: 'sawtooth', slide: true, gain: 0.09 },
  win: { notes: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.28]], wave: 'triangle', gain: 0.14 },
  lose: { notes: [[392, 0.14], [330, 0.14], [262, 0.3]], wave: 'triangle', gain: 0.14 },
  click: { notes: [[1600, 0.03]], wave: 'sine', gain: 0.1 },
  power: { notes: [[523, 0.06], [784, 0.06], [1047, 0.06], [1568, 0.16]], wave: 'square', slide: true, gain: 0.06 }
}

export function playSynth(name: SynthSound): void {
  const t = TUNES[name]
  const a = audio()
  if (a.state === 'suspended') void a.resume()
  const osc = a.createOscillator()
  const gain = a.createGain()
  osc.type = t.wave
  let at = a.currentTime
  osc.frequency.setValueAtTime(t.notes[0]![0], at)
  gain.gain.setValueAtTime(t.gain ?? 0.1, at)
  for (const [f, len] of t.notes) {
    if (t.slide) osc.frequency.linearRampToValueAtTime(f, at + len)
    else osc.frequency.setValueAtTime(f, at)
    at += len
  }
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.05)
  osc.connect(gain).connect(a.destination)
  osc.start()
  osc.stop(at + 0.06)
}

const files = new Map<string, Promise<string | null>>()
const fileOf = (id: string): Promise<string | null> => {
  let p = files.get(id)
  if (!p) files.set(id, (p = api.assets.data(id).catch(() => null)))
  return p
}

/** Plays a library sound once: a built-in tune, or the user's file. */
export function playAsset(id: string): void {
  const built = BUILT_IN.find((a) => a.id === id)
  if (built?.synth) return playSynth(built.synth)
  void fileOf(id).then((url) => {
    if (url) void new Audio(url).play().catch(() => undefined)
  })
}

let music: { id: string; el: HTMLAudioElement } | null = null
/** The music for the screen on show (null: none); the same track carries on across screens that share it. */
export function playMusic(id: string | null): void {
  if (music?.id === id) return
  music?.el.pause()
  music = null
  if (!id) return
  const el = new Audio()
  el.loop = true
  el.volume = 0.5
  music = { id, el }
  void fileOf(id).then((url) => {
    if (!url || music?.el !== el) return
    el.src = url
    void el.play().catch(() => undefined)
  })
}
