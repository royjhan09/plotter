import { app } from 'electron'
import { join } from 'node:path'
import { callRecord } from './callRecord'
import { EVENT_DAY_VERSION, rollEvents, type EventDay } from './eventSummary'
import type { AppEvent } from '../shared/api'

/**
 * Plotter's event record (Settings › Analysis): pages opened, features used, paid services called, start-up, slow
 * frames and the data's size, 28 days in detail and each day rolled up once. The dev copy keeps its own (its
 * development build is slower, and testing it is not use), unlike the usage record, where its calls are real.
 */
const devCopy = process.env['PLOTTER_BROWSER_ONLY'] === '1' && !!process.env['ELECTRON_RENDERER_URL']
export const eventRecord = callRecord<AppEvent, EventDay>(() => join(app.getPath('userData'), devCopy ? 'events-dev' : 'events'), {
  rollup: { version: EVENT_DAY_VERSION, make: rollEvents }
})

/** Notes one event now. */
export const note = (e: Omit<AppEvent, 'at'>): void => eventRecord.add({ at: Date.now(), ...e })

/**
 * A call to a paid service (pixellab, elevenlabs, image:<provider>:<model>, api:<tool id>), timed and noted with
 * whether it went through (noteOf: what its answer says: a failure, a dollar figure). No price is written into the
 * app: dollars are kept only where the service's answer gives them.
 */
export async function paid<T>(service: string, run: () => Promise<T>, noteOf?: (r: T) => { ok?: boolean; usd?: number }): Promise<T> {
  const t = Date.now()
  try {
    const r = await run()
    const said = noteOf?.(r) ?? {}
    note({ kind: 'paid', name: service, ms: Date.now() - t, ok: said.ok ?? true, ...(said.usd ? { usd: said.usd } : {}) })
    return r
  } catch (e) {
    note({ kind: 'paid', name: service, ms: Date.now() - t, ok: false })
    throw e
  }
}
