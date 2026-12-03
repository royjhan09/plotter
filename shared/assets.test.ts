import { describe, expect, it } from 'vitest'
import { BUILT_IN, kindOfFile, searchAssets, isLicenceFile, licenceFrom } from './assets'

describe('the asset library', () => {
  it('finds by name first, then tags, and every word must match', () => {
    expect(searchAssets(BUILT_IN, 'coin', 'piece')[0]!.name).toBe('Coin')
    expect(searchAssets(BUILT_IN, 'thorn').map((a) => a.name)).toContain('Spikes')
    expect(searchAssets(BUILT_IN, 'moving platform', 'piece')[0]!.name).toBe('Moving platform')
    expect(searchAssets(BUILT_IN, 'coin zebra')).toEqual([])
    expect(searchAssets(BUILT_IN, '', 'sound').every((a) => a.kind === 'sound')).toBe(true)
  })
  it('tells pictures, sounds, music and voice apart by type and name', () => {
    expect(kindOfFile('image/png', 'coin.png')).toBe('picture')
    expect(kindOfFile('audio/mpeg', 'jump.mp3')).toBe('sound')
    expect(kindOfFile('audio/ogg', 'forest_theme_loop.ogg')).toBe('music')
    expect(kindOfFile('audio/wav', 'vo_hero_hello.wav')).toBe('voice')
    expect(kindOfFile('application/pdf', 'manual.pdf')).toBeNull()
  })
})

describe('licences from a pack', () => {
  it('finds licence files, not pictures or sounds', () => {
    expect(isLicenceFile('Forest pack/LICENSE.txt')).toBe(true)
    expect(isLicenceFile('pack/License')).toBe(true)
    expect(isLicenceFile('pack/readme.md')).toBe(true)
    expect(isLicenceFile('pack/credits.txt')).toBe(true)
    expect(isLicenceFile('pack/license-icon.png')).toBe(false)
    expect(isLicenceFile('pack/tree.png')).toBe(false)
  })
  it('names a known licence, keeps the words of another, and skips a readme about something else', () => {
    expect(licenceFrom('This pack is released under CC0. Do what you like.', 'pack/LICENSE.txt')).toBe('CC0 (public domain) (LICENSE.txt)')
    expect(licenceFrom('Creative Commons Attribution-NonCommercial 4.0', 'a/License.txt')).toBe('CC BY-NC (License.txt)')
    expect(licenceFrom('Licensed under CC-BY 4.0: credit "Kenney"', 'a/license.md')).toBe('CC BY (license.md)')
    expect(licenceFrom('You may use these in commercial games but not resell them.', 'a/terms.txt')).toBe('You may use these in commercial games but not resell them. (terms.txt)')
    expect(licenceFrom('How to open the files in Aseprite.', 'a/readme.txt')).toBeNull()
    expect(licenceFrom('   ', 'a/LICENSE')).toBeNull()
  })
})
