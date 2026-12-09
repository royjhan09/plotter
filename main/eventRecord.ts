import { app } from 'electron'
import { join } from 'node:path'
import { appRecordAt } from './appRecord'
import type { AppEvent } from '../shared/api'

/**
 * Plotter's event record (Settings › Analysis), kept by the same module the apps it builds use (appRecord.ts). The
 * dev copy keeps its own (its development build is slower, and testing it is not use), unlike the usage record,
 * where its calls are real.
 */
const devCopy = process.env['PLOTTER_BROWSER_ONLY'] === '1' && !!process.env['ELECTRON_RENDERER_URL']
const kept = appRecordAt(() => join(app.getPath('userData'), devCopy ? 'events-dev' : 'events'))
export const eventRecord = kept.record
/** Notes one event now. */
export const note: (e: Omit<AppEvent, 'at'>) => void = kept.note
/** A call to a paid service (pixellab, elevenlabs, image:<provider>:<model>, api:<tool id>), timed and noted. */
export const paid = kept.paid
