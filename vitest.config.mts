import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { configDefaults, defineConfig } from 'vitest/config'

// '@private/…' as the app resolves it (electron.vite.config.ts): ./private when it is there, else the public stand-ins
const privateDir = existsSync(resolve('private/main')) ? resolve('private') : resolve('private-stub')

// a starter's own tests run in the project it is copied into (they import the parts it is delivered with)
export default defineConfig({ resolve: { alias: { '@private': privateDir } }, test: { exclude: [...configDefaults.exclude, 'private/starters/**', 'private/web/**', 'private/window/**', 'private/decomp/**', 'private/appParts/**/*.test.mjs'] } })
