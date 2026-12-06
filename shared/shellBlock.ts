/** Code blocks in a reply that get a Run button (the terminal panel types them in, on the user's press). */

/** The languages of shell blocks. */
const RUN_LANGS = new Set(['powershell', 'ps1', 'pwsh', 'bash', 'sh', 'shell', 'cmd', 'bat', 'console', 'zsh'])

/** The command a Run button types for a block: a single-line shell block, without a prompt pasted in front; else null. */
export function runnable(lang: string | undefined, code: string): string | null {
  const line = code.trim()
  if (!lang || !RUN_LANGS.has(lang.toLowerCase()) || !line || line.includes('\n')) return null
  return line.replace(/^(\$|PS [^>]*>|>)\s+/, '') || null
}
