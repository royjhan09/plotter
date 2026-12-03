import { describe, expect, it } from 'vitest'
import { BUILT_IN, kindOfFile, searchAssets } from './assets'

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
