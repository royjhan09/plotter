/**
 * A made icon's colours: a soft two-colour gradient picked from the item's name (the same name always gets the same
 * pair), like the logos Plotter makes for plugins without one. Never green, which means "on". Used as a style on
 * an icon tile with the `tint` class: the tile is filled and its line icon turns white.
 */
const PAIRS: [string, string][] = [
  ['#FFA36B', '#F2552C'],
  ['#8DB4FF', '#4D6BFE'],
  ['#B3A2FF', '#6C4DF2'],
  ['#6FDCC4', '#1C9C86'],
  ['#FF9EBE', '#E2457A'],
  ['#FFD27A', '#F0901C'],
  ['#8FDBFF', '#2394D6'],
  ['#C9A2F5', '#9A4FD9'],
  ['#FFB199', '#E8604C'],
  ['#9BB0C9', '#4D6280']
]

/** The kinds seen side by side most often get colours that differ at a glance (indexes into PAIRS). */
const FIXED: Record<string, number> = {
  'icon:plugin': 1,
  'icon:skill': 2,
  'icon:sparkle': 5,
  'icon:folder': 3,
  'icon:team': 4,
  'icon:tool': 6,
  'icon:idea': 0,
  'icon:company': 7,
  'icon:lab': 8,
  'icon:roles': 4,
  'icon:kits': 0,
  'icon:more': 9
}

export function tint(name: string): React.CSSProperties {
  let h = 0
  for (const c of name.toLowerCase()) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [a, b] = PAIRS[FIXED[name] ?? h % PAIRS.length]!
  return { ['--g1' as string]: a, ['--g2' as string]: b }
}
