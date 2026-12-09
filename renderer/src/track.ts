import { makeTracker } from './appTrack'

/** What Plotter's window tells its event record (Settings › Analysis), by the same tracker the apps it builds use. */
export const { track, watchFrames, firstPaint } = makeTracker((kind, name, n, ms) => void window.plotter?.events?.track(kind, name, n, ms).catch(() => undefined))
