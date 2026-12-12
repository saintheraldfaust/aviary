const { spawn } = require('node:child_process')
const electron = require('electron')

const env = { ...process.env }
delete env.ELECTRON_RUN_AS_NODE

const processHandle = spawn(electron, ['.'], { env, stdio: 'inherit' })
processHandle.on('error', error => {
  console.error(error.message)
  process.exitCode = 1
})
processHandle.on('exit', (code, signal) => {
  process.exitCode = code ?? (signal ? 1 : 0)
})
