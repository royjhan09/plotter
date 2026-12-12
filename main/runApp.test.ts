import { describe, expect, it } from 'vitest'
import { howToRun } from './runApp'

const none = { godot: false, electron: false, scripts: null, modules: false, page: null }

describe('how a built app is opened', () => {
  it('opens a Godot project in Godot, whatever else is there', () => {
    expect(howToRun({ ...none, godot: true, page: 'x/index.html' })).toEqual({ how: 'godot' })
  })
  it('runs a web app by its dev script, else its start script, installing its packages first when they are missing', () => {
    expect(howToRun({ ...none, scripts: { dev: 'vite', start: 'node .' }, modules: true })).toEqual({ how: 'terminal', command: 'npm run dev' })
    expect(howToRun({ ...none, scripts: { start: 'node .' } })).toEqual({ how: 'terminal', command: 'npm install; npm start' })
  })
  it('runs an Electron app with no script by Electron, its page or not', () => {
    expect(howToRun({ ...none, electron: true, scripts: {}, page: 'C:/a/dist/index.html' })).toEqual({ how: 'electron' })
    expect(howToRun({ ...none, electron: true, scripts: { start: 'electron .' } })).toEqual({ how: 'terminal', command: 'npm install; npm start' })
  })
  it('opens a plain page in the browser, and anything else as its folder', () => {
    expect(howToRun({ ...none, scripts: { test: 'vitest' }, page: 'C:/a/index.html' })).toEqual({ how: 'page', file: 'C:/a/index.html' })
    expect(howToRun(none)).toEqual({ how: 'folder' })
  })
})
