import { spawn, execFileSync } from 'node:child_process'

execFileSync(process.execPath, ['build.js'], { stdio: 'inherit' })
execFileSync(process.execPath, ['model.test.js'], { stdio: 'inherit' })
const server = spawn(process.execPath, ['build.js', '--preview'], {
  env: { ...process.env, PORT: '4189' }, stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(Error('Preview server startup timed out')), 10000)
    server.on('error', error => { clearTimeout(timeout); reject(error) })
    server.on('exit', code => { clearTimeout(timeout); reject(Error('Preview server exited: ' + code)) })
    server.stdout.on('data', buffer => {
      const match = buffer.toString().match(/NeedX: http:\/\/127\.0\.0\.1:(\d+)/)
      if (match) { clearTimeout(timeout); resolve(match[1]) }
    })
  })
  for (const script of ['standalone.test.js', 'flow.test.js', 'network.test.js', 'operations.test.js', 'theme.test.js', 'presentation.test.js', 'audit.js', 'release.test.js']) {
    await new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [script], { stdio: 'inherit', env: { ...process.env, PORT: port } })
      child.on('error', reject)
      child.on('exit', code => code === 0 ? resolve() : reject(Error(script + ' failed: ' + code)))
    })
  }
} finally { server.kill() }

