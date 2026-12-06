import { describe, expect, it } from 'vitest'
import { runnable } from './shellBlock'

describe('runnable', () => {
  it('takes a one-line shell block', () => {
    expect(runnable('powershell', 'npm run dev:browser\n')).toBe('npm run dev:browser')
    expect(runnable('Bash', 'ls -la')).toBe('ls -la')
    expect(runnable('cmd', 'dir')).toBe('dir')
  })
  it('drops a prompt pasted in front', () => {
    expect(runnable('bash', '$ git status')).toBe('git status')
    expect(runnable('powershell', 'PS C:\Coding> winget install foo')).toBe('winget install foo')
  })
  it('leaves other blocks alone', () => {
    expect(runnable('powershell', 'cd x\nnpm i')).toBeNull()
    expect(runnable('ts', 'const a = 1')).toBeNull()
    expect(runnable(undefined, 'ls')).toBeNull()
    expect(runnable('sh', '   ')).toBeNull()
  })
})
