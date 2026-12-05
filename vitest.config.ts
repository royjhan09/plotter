import { configDefaults, defineConfig } from 'vitest/config'

// a starter's own tests run in the project it is copied into (they import the parts it is delivered with)
export default defineConfig({ test: { exclude: [...configDefaults.exclude, 'private/starters/**'] } })
