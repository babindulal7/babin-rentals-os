import { createServer } from 'node:net'

export async function reserveLoopbackPort() {
  const reservation = createServer()
  const port = await new Promise((resolve, reject) => {
    reservation.once('error', reject)
    reservation.listen(0, '127.0.0.1', () => {
      const address = reservation.address()
      reservation.close(error => error ? reject(error) : resolve(address.port))
    })
  })
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid loopback port')
  return port
}

export function waitForMockChild(child, port, timeoutMs = 90000) {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => finish(new Error('mock server readiness timeout')), timeoutMs)
    const onError = () => finish(new Error('mock server process error'))
    const onExit = () => finish(new Error('mock server exited before readiness'))
    const onMessage = message => finish(message?.mockLoopbackReady === port ? null : new Error('mock server identity mismatch'))
    function finish(error) {
      clearTimeout(timeout)
      child.off('message', onMessage)
      child.off('error', onError)
      child.off('exit', onExit)
      if (error) reject(error); else resolve()
    }
    child.once('error', onError)
    child.once('exit', onExit)
    child.once('message', onMessage)
    if (child.exitCode !== null || child.signalCode !== null) onExit()
  })
}
