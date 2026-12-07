import { describe, expect, it } from 'vitest'
import { mirrorBox, mirrorLayout, mirrorPicture } from './api'

describe('mirrorLayout', () => {
  it('lays a page out at the pane’s own size when it is big enough', () => {
    expect(mirrorLayout(640, 800)).toEqual({ width: 640, height: 800, zoom: 1 })
  })

  it('grows a too-narrow pane evenly, so the picture fills it whole', () => {
    const at = mirrorLayout(300, 660)
    expect(at.width).toBe(360)
    expect(at.height).toBe(792)
    // the page laid out there comes back as a picture of the pane's shape: nothing is cropped
    const pic = mirrorPicture(mirrorBox(at.width, at.height, 1))
    expect(pic.width / pic.height).toBeCloseTo(300 / 660, 2)
  })

  it('grows a too-short pane the same way', () => {
    const at = mirrorLayout(500, 250)
    expect(at.height).toBe(320)
    expect(at.width).toBe(640)
    expect(at.zoom).toBeCloseTo(1.28)
  })

  it('leaves a pane not drawn yet alone', () => {
    expect(mirrorLayout(0, 0).zoom).toBe(1)
  })
})
