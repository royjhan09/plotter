import { lazy } from 'react'

/**
 * The picture viewer and the drawing tools load the first time a picture is opened or drawn on, never with the
 * first screen: each sits behind its own Suspense where it is used (an overlay, so nothing waits in its place).
 */
const viewer = (): Promise<typeof import('@private/renderer/ImageViewer')> => import('@private/renderer/ImageViewer')
export const PictureViewer = lazy(() => viewer().then((m) => ({ default: m.PictureViewer })))
export const SketchEditor = lazy(() => viewer().then((m) => ({ default: m.SketchEditor })))
