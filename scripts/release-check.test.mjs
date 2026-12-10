import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { findKeys, findPaidCalls, findServices, runChecks } from './release-check.mjs'

// a key in a known shape, built at run time so this file holds none
const KEY = ['sk', 'proj', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4'].join('-')
let dir = ''
const project = (files) => {
  dir = mkdtempSync(join(tmpdir(), 'release-check-'))
  for (const [p, text] of Object.entries(files)) {
    mkdirSync(join(dir, p, '..'), { recursive: true })
    writeFileSync(join(dir, p), text)
  }
  return dir
}
const result = (r, id) => r.results.find((x) => x.id === id)
afterEach(() => dir && rmSync(dir, { recursive: true, force: true }))

describe('what it finds', () => {
  it('finds keys in a known shape, cut short, and passes placeholders', () => {
    expect(findKeys(`const k = "${KEY}"`)).toEqual(['sk-pro…'])
    expect(findKeys('OPENAI_API_KEY=sk-... put yours here')).toEqual([])
  })

  it('finds a paid API by its address or its package', () => {
    expect(findPaidCalls("fetch('https://api.openai.com/v1/responses')")).toEqual(['api.openai.com'])
    expect(findPaidCalls("import Anthropic from '@anthropic-ai/sdk'")).toEqual(['@anthropic-ai/sdk'])
    expect(findPaidCalls("import { open } from './openai-free'")).toEqual([])
    expect(findPaidCalls(['from openai import OpenAI', 'import anthropic'].join('\n'))).toEqual(['openai', 'anthropic'])
    expect(findPaidCalls("import OpenAI from 'openai/index.mjs'")).toEqual(['openai'])
  })
})

describe('a project', () => {
  it('fails on a key in what ships and a paid API called from the app, and says where', () => {
    const root = project({ 'dist/app.js': `const key = "${KEY}"`, 'src/chat.ts': "await fetch('https://api.anthropic.com/v1/messages')" })
    const r = runChecks(root, { cfg: { ships: ['src', 'dist'] }, only: ['secrets', 'paid-hosts'] })
    expect(result(r, 'secrets')).toMatchObject({ state: 'fail', where: ['dist/app.js (sk-pro…)'] })
    expect(result(r, 'paid-hosts')).toMatchObject({ state: 'fail', where: ['src/chat.ts (api.anthropic.com)'] })
  })

  it('passes a paid API called only from its server', () => {
    const root = project({ 'server/ai.ts': "fetch('https://api.openai.com/v1/responses')", 'src/app.ts': "fetch('/api/ai')" })
    expect(result(runChecks(root, { only: ['paid-hosts'] }), 'paid-hosts').state).toBe('pass')
  })

  it('lists every paid service its code calls, in the app or its server, and where', () => {
    const root = project({ 'server/ai.ts': "import OpenAI from 'openai'", 'src/voice.ts': "fetch('https://api.elevenlabs.io/v1/tts')", 'src/a.test.ts': "import Anthropic from '@anthropic-ai/sdk'" })
    const r = findServices(root)
    expect(r.services).toEqual([
      { id: 'openai', name: 'OpenAI', site: 'https://openai.com/api/pricing', where: ['server/ai.ts'], server: true },
      { id: 'elevenlabs', name: 'ElevenLabs', site: 'https://elevenlabs.io/pricing', where: ['src/voice.ts'], server: false }
    ])
    expect(findServices(root, { since: r.print })).toEqual({ print: r.print, same: true, services: [] })
  })

  it('wants a privacy page and terms', () => {
    expect(result(runChecks(project({ 'src/pages/Privacy.tsx': 'x' }), { only: ['privacy'] }), 'privacy')).toMatchObject({ state: 'fail', said: 'No terms found' })
  })

  it('reads nothing again while the print is the same', () => {
    const root = project({ 'src/a.ts': 'x' })
    const first = runChecks(root, { only: ['secrets'] })
    expect(runChecks(root, { only: ['secrets'], since: first.print })).toEqual({ print: first.print, same: true, results: [] })
    writeFileSync(join(root, 'src/b.ts'), 'y')
    expect(runChecks(root, { only: ['secrets'], since: first.print }).same).toBeUndefined()
  })
})
