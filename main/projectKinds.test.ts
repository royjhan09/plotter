import { describe, expect, it } from 'vitest'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { guessKinds } from './projectKinds'

const folderWith = (deps: Record<string, string>): string => {
  const f = mkdtempSync(join(tmpdir(), 'plotter-kinds-'))
  writeFileSync(join(f, 'package.json'), JSON.stringify({ devDependencies: deps }))
  return f
}

describe('guessKinds', () => {
  it('an Electron app is a desktop app (and an app of pages)', () => {
    expect(guessKinds([folderWith({ electron: '1', react: '1' })], '').sort()).toEqual(['app', 'desktop'])
  })
  it('a plain web app is not a desktop app', () => {
    expect(guessKinds([folderWith({ react: '1', vite: '1' })], '')).toEqual(['app'])
  })
  it('the words say so before there are files', () => {
    expect(guessKinds([], 'A desktop app for notes')).toEqual(['desktop'])
  })
  it('a game said to be for phones is a mobile game', () => {
    for (const said of ['A mobile game about cats', 'a cosy phone game', 'puzzle game for the phone', 'for iPad and Android'])
      expect(guessKinds([], `${said}, a puzzle game`)).toContain('mobile')
    expect(guessKinds([], 'A mobile-first website')).not.toContain('mobile')
  })
})
