/**
 * The pictures the AI was last shown by the browser tools (a video's frames, a page's screenshot), each with a short id
 * (f1, f2…) named in the tool's answer, so a tool that keeps something (research_keep) can save the very frames the AI
 * saw by naming them, without the pictures crossing back. Held in memory only, the newest few dozen.
 */

export interface SeenPicture {
  id: string
  url: string
  /** a video frame's moment, in seconds */
  t?: number
  /** the picture as a data URL (JPEG or PNG) */
  data: string
}

const CAP = 24
const seen: SeenPicture[] = []
let n = 0

/** Keeps pictures just shown to the AI and returns their ids, in order. */
export function rememberPictures(url: string, items: { data: string; t?: number }[]): string[] {
  const ids: string[] = []
  for (const it of items) {
    if (!it.data.startsWith('data:image/')) continue
    const id = `f${++n}`
    seen.push({ id, url, ...(it.t !== undefined ? { t: it.t } : {}), data: it.data })
    ids.push(id)
  }
  seen.splice(0, Math.max(0, seen.length - CAP))
  return ids
}

/** A picture by its id, while it is still among the newest. */
export const seenPicture = (id: string): SeenPicture | null => seen.find((p) => p.id === id) ?? null
