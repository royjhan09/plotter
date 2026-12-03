/** What a box drawn on a diagram picks: every item (of size w × h, placed at its top left) it touches. */
export function pickInBox(items: Iterable<[string, { x: number; y: number }]>, w: number, h: number, a: { x: number; y: number }, b: { x: number; y: number }): string[] {
  const [x0, x1] = [Math.min(a.x, b.x), Math.max(a.x, b.x)]
  const [y0, y1] = [Math.min(a.y, b.y), Math.max(a.y, b.y)]
  const out: string[] = []
  for (const [id, p] of items) if (p.x < x1 && p.x + w > x0 && p.y < y1 && p.y + h > y0) out.push(id)
  return out
}

/**
 * Focus on what is picked: the ways touching it light, and the items at their other ends stay clear (`near`);
 * everything else steps back.
 */
export function focusAround(picked: readonly string[], links: readonly { from: string; to: string }[]): { touches: (l: { from: string; to: string }) => boolean; near: Set<string> } {
  const touches = (l: { from: string; to: string }): boolean => picked.includes(l.from) || picked.includes(l.to)
  return { touches, near: new Set(links.filter(touches).flatMap((l) => [l.from, l.to])) }
}
