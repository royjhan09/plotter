// While `npm start` rebuilds the app (a few seconds), this small window answers the click at once: the app's icon
// (assets/icon.png, else its name) on the system's light or dark. scripts/start.mjs opens it only when it builds, and
// hands its process id to the app as SPLASH_PID; the app closes it once its own window is ready. It goes by itself after
// a minute in case the app never starts. Plain Electron, no build: it runs while the build is being rewritten.
const { app, BrowserWindow, nativeTheme } = require('electron')
const { existsSync, readFileSync } = require('node:fs')
const { join } = require('node:path')
const { tmpdir } = require('node:os')

const root = join(__dirname, '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const png = join(root, 'assets', 'icon.png')
const ico = join(root, 'assets', 'icon.ico')

// its own small data folder: never the app's (the app holds that one) nor a stray "Electron" folder
app.setPath('userData', join(tmpdir(), `${pkg.name}-splash`))
// the same taskbar entry as the app, so the click shows the app's place at once
if (process.platform === 'win32') app.setAppUserModelId(`com.${pkg.name}.app`)
setTimeout(() => app.quit(), 60_000).unref()
app.on('window-all-closed', () => app.quit())

void app.whenReady().then(() => {
  const dark = nativeTheme.shouldUseDarkColors
  const bg = dark ? '#212121' : '#ffffff'
  const shown = existsSync(png)
    ? `<img src="data:image/png;base64,${readFileSync(png).toString('base64')}" alt="">`
    : `<b>${String(pkg.productName ?? pkg.name).replace(/[<&]/g, '')}</b>`
  const html = `<!doctype html><meta charset="utf-8"><style>
html,body{margin:0;height:100%;background:${bg};color:${dark ? '#ececec' : '#1a1a1a'};font:600 1.1rem system-ui,sans-serif;overflow:hidden;user-select:none}
body{display:grid;place-items:center}
img{width:88px;height:88px;animation:breathe 1.6s ease-in-out infinite}
@keyframes breathe{50%{transform:scale(.92);opacity:.75}}
</style>${shown}`
  const win = new BrowserWindow({
    width: 240,
    height: 200,
    frame: false,
    resizable: false,
    maximizable: false,
    show: false,
    center: true,
    backgroundColor: bg,
    title: String(pkg.productName ?? pkg.name),
    ...(existsSync(ico) ? { icon: ico } : existsSync(png) ? { icon: png } : {}),
    webPreferences: { sandbox: true, contextIsolation: true, javascript: false }
  })
  win.once('ready-to-show', () => win.show())
  void win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
})
