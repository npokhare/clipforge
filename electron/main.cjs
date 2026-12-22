const { app, BrowserWindow, shell } = require('electron')
const path = require('node:path')

function createWindow() {
  const window = new BrowserWindow({
    width: 1500, height: 960, minWidth: 1120, minHeight: 720,
    backgroundColor: '#10110f', title: 'ClipForge AI',
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#10110f', symbolColor: '#f4f2ed', height: 38 },
    webPreferences: { contextIsolation: true, nodeIntegration: false }
  })
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://www.youtube.com/') || url.startsWith('https://youtu.be/')) shell.openExternal(url)
    return { action: 'deny' }
  })
  if (process.env.VITE_DEV_SERVER_URL) window.loadURL(process.env.VITE_DEV_SERVER_URL)
  else window.loadFile(path.join(__dirname, '../dist/index.html'))
}

app.whenReady().then(() => {
  if (process.argv.includes('--dev')) process.env.VITE_DEV_SERVER_URL = 'http://127.0.0.1:5173'
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
})
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
