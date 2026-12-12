'use strict'
// End-to-end test of the relay with the same transport the browser client uses:
// raw Minecraft protocol bytes inside binary WebSocket frames.
// A minecraft-protocol server (1.21.4, offline mode) stands in for ViaProxy + the real server.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Duplex } = require('node:stream')
const WebSocket = require('ws')
const mcp = require('minecraft-protocol')
const mc = require('../src/mcproto')

const VERSION = '1.21.4'
const ORIGIN = 'https://mcraft.fun'
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-relay-'))

let backend
let relay
let base
let code

// minecraft-protocol emits 'connect' for a provided stream before its handshake listener exists
// (the browser client patches this); connect on the next tick instead.
function createClient (stream, username) {
  return mcp.createClient({
    username,
    version: VERSION,
    auth: 'offline',
    connect: client => {
      client.setSocket(stream)
      setImmediate(() => client.emit('connect'))
    }
  })
}

function wsStream (url, origin = ORIGIN) {
  // Mirrors the browser client's getWebsocketStream(): binary frames in, binary frames out.
  const ws = new WebSocket(url, { origin })
  const stream = new Duplex({
    read () {},
    write (chunk, _enc, cb) {
      if (ws.readyState === ws.OPEN) ws.send(chunk, cb)
      else ws.once('open', () => ws.send(chunk, cb))
    }
  })
  ws.on('message', data => stream.push(Buffer.from(data)))
  ws.on('close', () => stream.push(null))
  ws.on('error', err => stream.destroy(err))
  return { ws, stream }
}

async function api (pathname, { method = 'GET', body, cookie, origin } = {}) {
  const headers = { 'Content-Type': 'application/json' }
  if (cookie) headers.Cookie = cookie
  if (origin) headers.Origin = origin
  const res = await fetch(base + pathname, { method, headers, body: body && JSON.stringify(body) })
  return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) }
}

async function getTicketUrl () {
  const res = await api('/api/ticket', { method: 'POST', cookie: `sg_invite=${code}`, origin: base })
  assert.strictEqual(res.status, 200)
  const params = new URL(res.json.url).searchParams
  return { wsUrl: params.get('ip'), params }
}

test.before(async () => {
  backend = mcp.createServer({ 'online-mode': false, version: VERSION, port: 0, host: '127.0.0.1', motd: 'stand-in' })
  await new Promise(resolve => backend.on('listening', resolve))
  const backendPort = backend.socketServer.address().port

  Object.assign(process.env, {
    DATA_DIR: dataDir,
    SITE_URL: 'http://127.0.0.1:0',
    BACKEND_HOST: '127.0.0.1',
    BACKEND_PORT: String(backendPort),
    CLIENT_URL: 'https://mcraft.fun/',
    CLIENT_VERSION: VERSION
  })
  const { Store } = require('../src/store')
  code = new Store(dataDir).add('Alice_01')

  relay = require('../src/server')
  await new Promise(resolve => relay.server.listen(0, '127.0.0.1', resolve))
  const port = relay.server.address().port
  base = `http://127.0.0.1:${port}`
  // the site URL is only known after listening; patch it for the links and origin checks
  relay.config.siteUrl = base
  relay.config.siteOrigin = base
  relay.config.wsUrl = `ws://127.0.0.1:${port}/mc`
  relay.config.allowedOrigins.add(base)
})

test.after(() => {
  relay.server.close()
  backend.close()
  fs.rmSync(dataDir, { recursive: true, force: true })
})

test('pages are served with a strict content security policy', async () => {
  const res = await fetch(base + '/')
  assert.strictEqual(res.status, 200)
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
  assert.match(await res.text(), /ScotchGambit/)
})

test('sign-in: wrong code refused, right code sets an HttpOnly cookie', async () => {
  assert.strictEqual((await api('/api/login', { method: 'POST', body: { code: 'x'.repeat(24) } })).status, 403)
  assert.strictEqual((await api('/api/me')).status, 401)
  const ok = await api('/api/login', { method: 'POST', body: { code } })
  assert.strictEqual(ok.status, 200)
  assert.strictEqual(ok.json.name, 'Alice_01')
  assert.match(ok.headers.get('set-cookie'), /sg_invite=.*HttpOnly; SameSite=Lax/)
  assert.strictEqual((await api('/api/me', { cookie: `sg_invite=${code}` })).json.name, 'Alice_01')
})

test('a whole class on one network can sign in; only wrong links are limited', async () => {
  // a school shares one public IP address: valid sign-ins must never be blocked
  for (let i = 0; i < 40; i++) {
    assert.strictEqual((await api('/api/login', { method: 'POST', origin: base, body: { code } })).status, 200)
  }
  const statuses = []
  for (let i = 0; i < 35; i++) {
    statuses.push((await api('/api/login', { method: 'POST', origin: base, body: { code: 'y'.repeat(24) } })).status)
  }
  const first429 = statuses.indexOf(429)
  assert.ok(first429 > 0 && first429 <= 30, `limited after ${first429} wrong links`)
  assert.ok(statuses.slice(0, first429).every(s => s === 403))
  assert.ok(statuses.slice(first429).every(s => s === 429))
  // a valid link still works from that network
  assert.strictEqual((await api('/api/login', { method: 'POST', origin: base, body: { code } })).status, 200)
})

test('tickets need the cookie and a same-site request', async () => {
  assert.strictEqual((await api('/api/ticket', { method: 'POST' })).status, 401)
  assert.strictEqual((await api('/api/ticket', { method: 'POST', cookie: `sg_invite=${code}`, origin: 'https://evil.example' })).status, 403)
  const { wsUrl, params } = await getTicketUrl()
  assert.match(wsUrl, /^ws:\/\/127\.0\.0\.1:\d+\/mc\?t=[\w-]{24}$/)
  assert.strictEqual(params.get('version'), VERSION)
  assert.strictEqual(params.get('username'), 'Alice_01')
  assert.strictEqual(params.get('lockConnect'), 'true')
})

test('a player who types another name still joins as their own name', async () => {
  const { wsUrl } = await getTicketUrl()
  const joined = new Promise(resolve => backend.once('playerJoin', resolve))
  const { stream } = wsStream(wsUrl + '&client_mcraft=')
  const client = createClient(stream, 'Notch')
  const serverSide = await joined
  assert.strictEqual(serverSide.username, 'Alice_01')
  assert.strictEqual(serverSide.uuid, mc.uuidToString(mc.offlineUuid('Alice_01')))

  // traffic in both directions after login (compression is on by now)
  const big = 'x'.repeat(5000)
  const gotChat = new Promise(resolve => client.on('system_chat', p => resolve(p)))
  serverSide.write('system_chat', { content: { type: 'string', value: big }, isActionBar: false })
  const chat = await gotChat
  assert.ok(JSON.stringify(chat).includes(big))
  client.end()
})

test('refuses: no ticket, unknown ticket, foreign origin, transfer intent, text frames', async () => {
  const expectFail = (url, origin) => new Promise(resolve => {
    const ws = new WebSocket(url, { origin })
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode))
    ws.on('open', () => resolve('opened'))
    ws.on('error', () => {})
  })
  const wsBase = relay.config.wsUrl
  assert.strictEqual(await expectFail(wsBase, ORIGIN), 401)
  assert.strictEqual(await expectFail(wsBase + '?t=nope', ORIGIN), 401)
  const { wsUrl } = await getTicketUrl()
  assert.strictEqual(await expectFail(wsUrl, 'https://evil.example'), 403)
  assert.strictEqual(await expectFail(wsUrl, undefined), 403)

  const closes = async (payload, binary = true) => {
    const ws = new WebSocket(wsUrl, { origin: ORIGIN })
    await new Promise(resolve => ws.on('open', resolve))
    const done = new Promise(resolve => ws.on('close', code => resolve(code)))
    ws.send(payload, { binary })
    return done
  }
  const portBuf = Buffer.alloc(2)
  const transfer = mc.frame(Buffer.concat([mc.writeVarInt(0), mc.writeVarInt(769), mc.writeString('x'), portBuf, mc.writeVarInt(3)]))
  assert.strictEqual(await closes(transfer), 1008)
  assert.strictEqual(await closes('hello', false), 1008)
  assert.strictEqual(await closes(Buffer.from([0xfe, 0x01])), 1008)
})

test('a removed player is disconnected and their ticket stops working', async () => {
  const { wsUrl } = await getTicketUrl()
  const joined = new Promise(resolve => backend.once('playerJoin', resolve))
  const { ws, stream } = wsStream(wsUrl)
  createClient(stream, 'Alice_01')
  await joined
  const closed = new Promise(resolve => ws.on('close', code => resolve(code)))
  const { Store } = require('../src/store')
  new Store(dataDir).remove('Alice_01')
  assert.strictEqual(await closed, 1008)
  const res = await new Promise(resolve => {
    const again = new WebSocket(wsUrl, { origin: ORIGIN })
    again.on('unexpected-response', (_req, r) => resolve(r.statusCode))
    again.on('open', () => resolve('opened'))
    again.on('error', () => {})
  })
  assert.strictEqual(res, 401)
})
