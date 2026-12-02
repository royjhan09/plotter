import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig } from 'electron-vite'
import react from '@vitejs/plugin-react'

/**
 * Private parts (Claude Code chats, the Market, PDF export, picture tools) live in ./private: a separate,
 * git-ignored repo. When it is there, '@private/…' resolves to it; when it isn't (a public checkout), it
 * resolves to ./private-stub, small stand-ins that switch those features off. Same app, same speed.
 */
const privateDir = existsSync(resolve('private/main')) ? resolve('private') : resolve('private-stub')
const alias = { '@private': privateDir }
// the pixel editor's tools for Claude Code: a process of their own (private add-on)
const pixelTools: Record<string, string> = existsSync(resolve('private/main/pixelMcp.ts')) ? { pixelMcp: resolve('private/main/pixelMcp.ts') } : {}

/** Plotter: main (Electron + sign-in + model calls), preload (the window's only door), renderer (React). */
export default defineConfig({
  main: {
    resolve: { alias },
    build: {
      outDir: resolve('out/main'),
      rollupOptions: { input: { index: resolve('main/index.ts'), ...pixelTools } }
    }
  },
  preload: {
    build: {
      outDir: resolve('out/preload'),
      rollupOptions: { input: { index: resolve('preload/index.ts') } }
    }
  },
  renderer: {
    root: resolve('renderer'),
    server: { port: 5173, strictPort: true },
    resolve: { alias },
    build: {
      // the window's code is minified: about a third of the size to load and parse at start (main stays readable)
      minify: true,
      outDir: resolve('out/renderer'),
      rollupOptions: { input: { index: resolve('renderer/index.html') } }
    },
    plugins: [react()]
  }
})
