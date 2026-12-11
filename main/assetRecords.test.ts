import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { afterAll, describe, expect, it } from 'vitest'
import { creditsFile, readNeeds, readRecords, recordAssets, saveRecords } from './assetRecords'

const root = mkdtempSync(join(tmpdir(), 'asset-records-'))
afterAll(() => rmSync(root, { recursive: true, force: true }))
const put = (path: string): void => (mkdirSync(join(root, path, '..'), { recursive: true }), writeFileSync(join(root, path), 'x'))

describe('asset records', () => {
  it('records files brought in, writes CREDITS.md by licence and crosses off the needs they fill', () => {
    put('assets/bamboon.png')
    put('assets/tiles.png')
    mkdirSync(join(root, '.plotter', 'asset-needs'), { recursive: true })
    writeFileSync(join(root, '.plotter', 'asset-needs', 'feature-battle.json'), JSON.stringify([{ what: 'A grass creature', kind: 'picture' }, { what: 'Hit sound' }]))
    writeFileSync(join(root, '.plotter', 'asset-needs', 'feature-map.json'), JSON.stringify([{ what: 'Town tiles' }]))
    const out = recordAssets(root, [
      { path: 'assets/bamboon.png', license: 'CC BY-SA 4.0', source: 'https://github.com/Tuxemon/Tuxemon', author: 'Mike Bramson', title: 'Bamboon', need: 'a grass creature' },
      { path: 'assets\\tiles.png', license: 'CC0', source: 'https://kenney.nl/assets/tiny-town', need: 'Town tiles' }
    ])
    expect(out).toEqual({ recorded: 2, notes: ['assets/bamboon.png: share-alike: a changed version goes out under the same licence.'], needsLeft: 1 })
    expect(readNeeds(root)).toEqual([{ what: 'Hit sound' }])
    // a builder's file left empty goes
    expect(existsSync(join(root, '.plotter', 'asset-needs', 'feature-map.json'))).toBe(false)
    expect(readRecords(root).map((r) => [r.path, r.license])).toEqual([
      ['assets/bamboon.png', 'CC BY-SA 4.0'],
      ['assets/tiles.png', 'CC0']
    ])
    const credits = readFileSync(join(root, 'CREDITS.md'), 'utf8')
    // what asks for credit comes first
    expect(credits.indexOf('## CC BY-SA 4.0')).toBeLessThan(credits.indexOf('## CC0'))
    expect(credits).toContain('- `assets/bamboon.png`: "Bamboon" by Mike Bramson (https://github.com/Tuxemon/Tuxemon)')
    expect(credits).toContain('## CC0\n\nNo credit needed; thanks to their makers.\n\n- `assets/tiles.png` (https://kenney.nl/assets/tiny-town)')
  })

  it('records nothing when a file is not in the project or has no licence, and warns on terms', () => {
    expect(() => recordAssets(root, [{ path: '../outside.png', license: 'CC0' }])).toThrow('Not a file in the project: ../outside.png.')
    expect(() => recordAssets(root, [{ path: 'assets/missing.png', license: 'CC0' }])).toThrow('Not a file in the project')
    expect(() => recordAssets(root, [{ path: 'assets/tiles.png', license: ' ' }])).toThrow('No licence given for assets/tiles.png')
    put('assets/song.ogg')
    expect(recordAssets(root, [{ path: 'assets/song.ogg', license: 'CC BY-NC 4.0', source: 'https://example.com' }]).notes).toEqual([
      'assets/song.ogg: its licence rules out selling, so the release check will hold it; find another unless the game is never sold.',
      'assets/song.ogg: its licence asks for credit: record it again with its author.'
    ])
  })

  it('takes a path copied again with its new terms', () => {
    saveRecords(root, [{ id: 'a1', path: 'assets/tiles.png', license: 'MIT' }])
    expect(readRecords(root).filter((r) => r.path === 'assets/tiles.png').map((r) => r.license)).toEqual(['MIT'])
  })

  it('writes only its own part of CREDITS.md, the project’s own work last and unthanked', () => {
    const rec = (path: string, license: string) => ({ path, license, at: 1 })
    const list = [rec('art/coil.png', 'Own work (drawn for the game)'), rec('art/tiles.png', 'CC0')]
    // a new file gets a title
    const first = creditsFile(null, list)
    expect(first.startsWith('# Credits\n\n<!-- Plotter writes')).toBe(true)
    expect(first.indexOf('## CC0')).toBeLessThan(first.indexOf('## Own work'))
    expect(first).toContain('## Own work (drawn for the game)\n\n- `art/coil.png`')
    // what someone else wrote stays, before and after Plotter's part, and its part is put back in place
    const theirs = `# Credits\n\n## Godot Engine\n\nMIT licence text.\n\n${first.slice(first.indexOf('<!--'))}\n## Thanks\n\nPlaytesters.\n`
    const again = creditsFile(theirs, [rec('art/tiles.png', 'CC0')])
    expect(again).toContain('## Godot Engine\n\nMIT licence text.')
    expect(again).toContain('## Thanks\n\nPlaytesters.')
    expect(again).not.toContain('coil.png')
    expect(again.match(/<!-- Plotter writes/g)).toHaveLength(1)
    // a file with none of Plotter's part gets it after what is there
    expect(creditsFile('# Credits\n\nGodot: MIT.\n', list).startsWith('# Credits\n\nGodot: MIT.\n\n<!-- Plotter writes')).toBe(true)
    // one Plotter wrote whole before is all Plotter's
    const old = '# Credits\n\nPictures made by others.\n\n<!-- Written by Plotter from .plotter/assets.json: record an asset again to change it. -->\n'
    expect(creditsFile(old, list)).not.toContain('made by others')
  })
})
