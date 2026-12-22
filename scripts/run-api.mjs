import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const backendRoot = resolve(projectRoot, 'backend')
const windows = process.platform === 'win32'
const venvPython = resolve(backendRoot, windows ? '.venv/Scripts/python.exe' : '.venv/bin/python')

if (!existsSync(venvPython)) {
  console.error('ClipForge API environment is missing. Follow the backend setup in README.md first.')
  process.exit(1)
}

const child = spawn(venvPython, ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8000'], {
  cwd: backendRoot,
  stdio: 'inherit',
  windowsHide: true,
})
child.on('exit', code => process.exit(code ?? 0))
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal))
