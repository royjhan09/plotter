type Pt = { x: number; y: number }

/**
 * Labels on a diagram's ways never sit on each other: the straightest ways are labelled first; each label goes at the
 * middle of its way, else slides along it to the first free place (ways that branch apart spread further down), else
 * takes the place with the most room and is cut short to fit it (its whole text on hover). Widths are judged from the
 * text. Each way gives its id, its label and a point along it (t from 0 where it leaves to 1 where it arrives).
 * Returns where each label goes and how wide it may be.
 */
export function placeLabels(ways: readonly { id: string; text: string; along: (t: number) => Pt }[], room: { max: number; min: number }): Map<string, Pt & { max: number }> {
  const placed: (Pt & { w: number })[] = []
  const out = new Map<string, Pt & { max: number }>()
  const spread = (w: (typeof ways)[number]): number => Math.abs(w.along(1).x - w.along(0).x)
  for (const w of [...ways].sort((a, b) => spread(a) - spread(b))) {
    const want = Math.min(room.max, w.text.length * 6.6 + 24) / 2
    // how wide a label centred here may be before it meets one already placed
    const free = (p: Pt): number => Math.min(want, ...placed.filter((q) => Math.abs(p.y - q.y) < 24).map((q) => Math.abs(p.x - q.x) - q.w - 4))
    const spots = [0.5, 0.7, 0.3, 0.82, 0.18].map((t) => w.along(t))
    const spot = spots.find((p) => free(p) >= want) ?? spots.reduce((a, b) => (free(b) > free(a) ? b : a))
    const half = Math.max(room.min / 2, free(spot))
    out.set(w.id, { ...spot, max: half * 2 })
    placed.push({ ...spot, w: half })
  }
  return out
}
