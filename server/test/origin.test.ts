// Only the app's own website may connect: checked for the API and for every socket, whatever the transport.

import { afterEach, describe, expect, it } from 'vitest'
import { io as connect, type Socket } from 'socket.io-client'
import { useTestServer } from './helpers.ts'

const APP = 'https://app.example'
const { url } = useTestServer({ clientOrigin: [APP] })

const sockets: Socket[] = []
afterEach(() => {
  for (const s of sockets.splice(0)) s.close()
})

/** Resolves true if a socket with this Origin header (or none) gets connected, false if it's refused. */
function connects(transport: 'websocket' | 'polling', origin?: string): Promise<boolean> {
  const s = connect(url(), {
    transports: [transport],
    forceNew: true,
    reconnection: false,
    extraHeaders: origin ? { origin } : {},
  })
  sockets.push(s)
  return new Promise((resolve) => {
    s.on('connect', () => resolve(true))
    s.on('connect_error', () => resolve(false))
  })
}

describe('allowed origins', () => {
  it('lets the app connect over WebSocket and over HTTP polling', async () => {
    expect(await connects('websocket', APP)).toBe(true)
    expect(await connects('polling', APP)).toBe(true)
  })

  it('refuses another website, even over a raw WebSocket (where CORS does not apply)', async () => {
    expect(await connects('websocket', 'https://evil.example')).toBe(false)
    expect(await connects('polling', 'https://evil.example')).toBe(false)
  })

  it('lets non-browser clients (no Origin header) connect', async () => {
    expect(await connects('websocket')).toBe(true)
  })

  it('gives the API permission only to the app', async () => {
    const ask = (origin: string) => fetch(`${url()}/api/boards`, { method: 'OPTIONS', headers: { Origin: origin } })
    expect((await ask(APP)).headers.get('access-control-allow-origin')).toBe(APP)
    expect((await ask('https://evil.example')).headers.get('access-control-allow-origin')).toBeNull()
  })
})
