import { describe, expect, it } from 'vitest'
import { openingBounds } from './windowState'

const screen = [{ x: 0, y: 0, width: 1920, height: 1040 }]
const fallback = { width: 1100, height: 760 }

describe('a window opens as it was left', () => {
  it('opens at its saved size and place', () => {
    expect(openingBounds({ x: 100, y: 80, width: 1400, height: 900 }, screen, fallback)).toEqual({ x: 100, y: 80, width: 1400, height: 900 })
  })
  it('opens at the default size the first time', () => {
    expect(openingBounds(undefined, screen, fallback)).toEqual(fallback)
    expect(openingBounds({ width: 900 }, screen, fallback)).toEqual(fallback)
  })
  it('keeps its size but lets the system place it when its place is on a screen no longer there', () => {
    expect(openingBounds({ x: 2500, y: 100, width: 1200, height: 800 }, screen, fallback)).toEqual({ width: 1200, height: 800 })
    expect(openingBounds({ x: 100, y: -500, width: 1200, height: 400 }, screen, fallback)).toEqual({ width: 1200, height: 400 })
  })
  it('finds its place on a second screen', () => {
    const two = [...screen, { x: 1920, y: 0, width: 2560, height: 1400 }]
    expect(openingBounds({ x: 2100, y: 50, width: 1600, height: 1000 }, two, fallback)).toEqual({ x: 2100, y: 50, width: 1600, height: 1000 })
  })
  it('never opens smaller than its minimum', () => {
    expect(openingBounds({ x: 10, y: 10, width: 300, height: 200 }, screen, fallback, { width: 720, height: 500 })).toEqual({ x: 10, y: 10, width: 720, height: 500 })
  })
})
