import { describe, expect, it } from 'vitest'
import { BUILT_IN, kindOfFile, nearestAssets, searchAssets, isLicenceFile, licenceFrom, type Asset } from './assets'

describe('the asset library', () => {
  it('finds by name first, then tags, and every word must match', () => {
    expect(searchAssets(BUILT_IN, 'coin', 'piece')[0]!.name).toBe('Coin')
    expect(searchAssets(BUILT_IN, 'thorn').map((a) => a.name)).toContain('Spikes')
    expect(searchAssets(BUILT_IN, 'moving platform', 'piece')[0]!.name).toBe('Moving platform')
    expect(searchAssets(BUILT_IN, 'coin zebra')).toEqual([])
    expect(searchAssets(BUILT_IN, '', 'sound').every((a) => a.kind === 'sound')).toBe(true)
  })
  it('finds what holds most of a whole need when nothing holds all of it', () => {
    const mine = (name: string, tags: string[], about: string, addedAt: number): Asset => ({ id: name, kind: 'picture', name, area: 'Characters', tags, about, source: 'imported', file: `${name}.png`, addedAt }) as Asset
    const coil = mine('Coilback', ['creature', 'sprite sheet', 'battle'], 'a coiled purple serpent creature', 1)
    const fin = mine('Rillfin', ['creature', 'sprite sheet', 'battle'], 'a blue fish creature', 2)
    const need = 'Kindlet arena sprite: small flame-type creature (idle, move, attack, hurt)'
    expect(searchAssets([coil, fin], need)).toEqual([])
    expect(nearestAssets([coil, fin], need).map((a) => a.name)).toEqual(['Rillfin', 'Coilback'])
    expect(nearestAssets([coil, fin], 'serpent creature for a battle')[0]!.name).toBe('Coilback')
    expect(nearestAssets([coil, fin], 'zebra of the sea')).toEqual([])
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
