import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { reserveLoopbackPort, waitForMockChild } from './skin-mock-loopback.mjs'

const child = code => spawn(process.execPath, ['-e', code], {stdio:['ignore','ignore','ignore','ipc']})
async function dispose(process) {
  if (process.exitCode === null && process.signalCode === null) {
    const exited = once(process, 'exit')
    process.kill()
    await exited
  }
}

test('selects a free loopback port while another listener remains untouched', async () => {
  const occupied = createServer()
  occupied.listen(0, '127.0.0.1')
  await once(occupied, 'listening')
  try {
    const port = await reserveLoopbackPort()
    assert.notEqual(port, occupied.address().port)
    assert.equal(occupied.listening, true)
  } finally { await new Promise(resolve => occupied.close(resolve)) }
})

test('accepts only readiness from the spawned child for the selected port', async () => {
  const process = child('process.send({mockLoopbackReady:43210}); setInterval(()=>{},1000)')
  try { await waitForMockChild(process, 43210, 3000) } finally { await dispose(process) }
})

test('rejects a wrong port identity', async () => {
  const process = child('process.send({mockLoopbackReady:43211}); setInterval(()=>{},1000)')
  try { await assert.rejects(waitForMockChild(process,43210,3000), /identity mismatch/) } finally { await dispose(process) }
})

test('rejects child exit without readiness', async () => {
  const process = child('process.exit(1)')
  try { await assert.rejects(waitForMockChild(process,43210,3000), /exited before readiness/) } finally { await dispose(process) }
})

test('rejects timeout without readiness', async () => {
  const process = child('setInterval(()=>{},1000)')
  try { await assert.rejects(waitForMockChild(process,43210,100), /readiness timeout/) } finally { await dispose(process) }
})
