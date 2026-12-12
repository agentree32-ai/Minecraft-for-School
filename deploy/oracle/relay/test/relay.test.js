'use strict'
// End-to-end test of the relay: the website API (accounts, admin page) and the game connection
// with the same transport the browser client uses: raw Minecraft protocol bytes inside binary
// WebSocket frames. A minecraft-protocol server (1.21.4, offline mode) stands in for
// ViaProxy + the real server.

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
const mcDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-mcdata-'))

let backend
let relay
let base
let adminCookie
let aliceCookie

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

function wsStatus (url, origin = ORIGIN) {
  return new Promise(resolve => {
    const ws = new WebSocket(url, origin === null ? {} : { origin })
    ws.on('unexpected-response', (_req, res) => resolve(res.statusCode))
    ws.on('open', () => {
      resolve('opened')
      ws.close()
    })
    ws.on('error', () => {})
  })
}

// Calls the website API like the browser does (JSON, same-site Origin). `ip` is the address the
// proxy in front (Caddy) reports, so tests can act as different networks.
async function api (pathname, { method = 'GET', body, cookie, origin, ip = '10.0.0.1', json = true } = {}) {
  const headers = { 'X-Forwarded-For': ip }
  if (method === 'POST') {
    if (json) headers['Content-Type'] = 'application/json'
    headers.Origin = origin === undefined ? base : origin
  }
  if (cookie) headers.Cookie = cookie
  const res = await fetch(base + pathname, { method, headers, body: method === 'POST' ? JSON.stringify(body || {}) : undefined, redirect: 'manual' })
  return { status: res.status, headers: res.headers, json: await res.json().catch(() => null) }
}

function cookieFrom (res) {
  const header = res.headers.get('set-cookie')
  assert.ok(header, 'expected a Set-Cookie header')
  return header.split(';')[0]
}

async function signIn (name, password, ip) {
  const res = await api('/api/login', { method: 'POST', body: { name, password }, ip })
  assert.strictEqual(res.status, 200, `sign-in of ${name}: ${JSON.stringify(res.json)}`)
  return cookieFrom(res)
}

async function getTicketUrl (cookie) {
  const res = await api('/api/ticket', { method: 'POST', cookie })
  assert.strictEqual(res.status, 200)
  const params = new URL(res.json.url).searchParams
  return { wsUrl: params.get('ip'), params }
}

const whitelistNames = () => JSON.parse(fs.readFileSync(path.join(mcDataDir, 'whitelist.json'), 'utf8')).map(e => e.name)

test.before(async () => {
  backend = mcp.createServer({ 'online-mode': false, version: VERSION, port: 0, host: '127.0.0.1', motd: 'stand-in' })
  await new Promise(resolve => backend.on('listening', resolve))
  const backendPort = backend.socketServer.address().port

  Object.assign(process.env, {
    DATA_DIR: dataDir,
    MC_DATA_DIR: mcDataDir,
    SITE_URL: 'http://127.0.0.1:0',
    BACKEND_HOST: '127.0.0.1',
    BACKEND_PORT: String(backendPort),
    CLIENT_URL: 'https://mcraft.fun/',
    CLIENT_VERSION: VERSION,
    TRUST_PROXY: 'true',
    LIMIT_WRONG_PER_IP: '30',
    LIMIT_REQUESTS_PER_IP: '3'
  })
  delete process.env.RCON_PASSWORD // no Minecraft server console in this test
  delete process.env.RCON_PASSWORD_FILE
  const { Store } = require('../src/store')
  const seed = new Store(dataDir)
  await seed.create('Admin_1', 'admin-password', { admin: true })
  await seed.create('Alice_01', 'alice-password')
  await seed.create('Bob_02', 'bob-password')
  await seed.create('Carol_3', 'carol-password')

  relay = require('../src/server')
  await new Promise(resolve => relay.server.listen(0, '127.0.0.1', resolve))
  const port = relay.server.address().port
  base = `http://127.0.0.1:${port}`
  // the site URL is only known after listening; patch it for the links and origin checks
  relay.config.siteUrl = base
  relay.config.siteOrigin = base
  relay.config.wsUrl = `ws://127.0.0.1:${port}/mc`
  relay.config.allowedOrigins.add(base)

  adminCookie = await signIn('Admin_1', 'admin-password')
  aliceCookie = await signIn('Alice_01', 'alice-password')
})

test.after(() => {
  relay.server.close()
  backend.close()
  fs.rmSync(dataDir, { recursive: true, force: true })
  fs.rmSync(mcDataDir, { recursive: true, force: true })
})

test('pages are served with a strict content security policy; old invite links go to the start page', async () => {
  const res = await fetch(base + '/')
  assert.strictEqual(res.status, 200)
  assert.match(res.headers.get('content-security-policy'), /default-src 'none'/)
  assert.match(await res.text(), /Request access/)
  const admin = await fetch(base + '/admin')
  assert.strictEqual(admin.status, 200)
  assert.match(await admin.text(), /admin\.js/)
  assert.strictEqual((await fetch(base + '/admin.js')).status, 200)
  const join = await api('/join')
  assert.strictEqual(join.status, 302)
  assert.strictEqual(join.headers.get('location'), '/')
})

test('sign-in: wrong passwords and unknown names are refused; the right password sets a signed cookie', async () => {
  for (const body of [{ name: 'Alice_01', password: 'wrong-password' }, { name: 'Nobody_9', password: 'alice-password' }]) {
    const res = await api('/api/login', { method: 'POST', body })
    assert.strictEqual(res.status, 401)
    assert.strictEqual(res.json.error, 'Wrong name or password.')
  }
  assert.strictEqual((await api('/api/me')).status, 401)

  const ok = await api('/api/login', { method: 'POST', body: { name: ' alice_01 ', password: 'alice-password' } })
  assert.strictEqual(ok.status, 200)
  assert.deepStrictEqual(ok.json, { name: 'Alice_01', admin: false })
  assert.match(ok.headers.get('set-cookie'), /^sg_session=Alice_01\.\d+\.0\.[\w-]+; Path=\/; Max-Age=43200; HttpOnly; SameSite=Lax$/)
  const cookie = cookieFrom(ok)
  assert.deepStrictEqual((await api('/api/me', { cookie })).json, { name: 'Alice_01', admin: false })
  assert.deepStrictEqual((await api('/api/me', { cookie: adminCookie })).json, { name: 'Admin_1', admin: true })

  // a cookie cannot be changed into someone else's
  const forged = cookie.replace('Alice_01', 'Admin_1')
  assert.strictEqual((await api('/api/me', { cookie: forged })).status, 401)
  assert.strictEqual((await api('/api/me', { cookie: 'sg_session=%E0%A4%A' })).status, 401)

  // changes only from this site, and only as JSON
  assert.strictEqual((await api('/api/login', { method: 'POST', origin: 'https://evil.example', body: { name: 'Alice_01', password: 'alice-password' } })).status, 403)
  assert.strictEqual((await api('/api/login', { method: 'POST', json: false, body: { name: 'Alice_01', password: 'alice-password' } })).status, 403)

  const out = await api('/api/logout', { method: 'POST', cookie })
  assert.match(out.headers.get('set-cookie'), /^sg_session=; Path=\/; Max-Age=0/)
})

test('request access: waits for the admin; after approval the player is whitelisted and can sign in', async () => {
  const refused = async (body, pattern) => {
    const res = await api('/api/register', { method: 'POST', body, ip: '10.0.0.2' })
    assert.strictEqual(res.status, 400, JSON.stringify(res.json))
    assert.match(res.json.error, pattern)
  }
  await refused({ name: 'New_Kid', password: 'short' }, /at least 8/)
  await refused({ name: 'bad name!', password: 'long-enough' }, /3 to 16 characters/)
  await refused({ name: 'Kid_Name_2', password: 'KID_NAME_2' }, /not be the same/)
  await refused({ name: 'alice_01', password: 'long-enough' }, /already taken/)

  const res = await api('/api/register', { method: 'POST', body: { name: 'New_Kid', password: 'kid-password' }, ip: '10.0.0.2' })
  assert.strictEqual(res.status, 200)
  assert.deepStrictEqual(res.json, { name: 'New_Kid', pending: true })
  await refused({ name: 'new_kid', password: 'other-password' }, /already taken/)

  const pending = await api('/api/login', { method: 'POST', body: { name: 'New_Kid', password: 'kid-password' } })
  assert.strictEqual(pending.status, 403)
  assert.strictEqual(pending.json.pending, true)
  assert.strictEqual(pending.headers.get('set-cookie'), null)

  // only the admin can see and approve requests
  assert.strictEqual((await api('/api/admin/state')).status, 401)
  assert.strictEqual((await api('/api/admin/state', { cookie: aliceCookie })).status, 403)
  assert.strictEqual((await api('/api/admin/approve', { method: 'POST', cookie: aliceCookie, body: { name: 'New_Kid' } })).status, 403)

  let state = (await api('/api/admin/state', { cookie: adminCookie })).json
  assert.strictEqual(state.me, 'Admin_1')
  assert.strictEqual(state.serverReachable, false)
  assert.deepStrictEqual(state.pending.map(p => p.name), ['New_Kid'])
  assert.ok(!state.players.some(p => p.name === 'New_Kid'))

  const approved = await api('/api/admin/approve', { method: 'POST', cookie: adminCookie, body: { name: 'new_kid' } })
  assert.strictEqual(approved.status, 200)
  assert.strictEqual(approved.json.name, 'New_Kid')
  assert.match(approved.json.warning, /could not be reached/) // no server console in this test
  assert.ok(whitelistNames().includes('New_Kid'))
  const entry = JSON.parse(fs.readFileSync(path.join(mcDataDir, 'whitelist.json'), 'utf8')).find(e => e.name === 'New_Kid')
  assert.strictEqual(entry.uuid, mc.uuidToString(mc.offlineUuid('New_Kid')))

  await signIn('New_Kid', 'kid-password')
  state = (await api('/api/admin/state', { cookie: adminCookie })).json
  assert.deepStrictEqual(state.pending, [])
  const kid = state.players.find(p => p.name === 'New_Kid')
  assert.deepStrictEqual({ ...kid, since: undefined }, { name: 'New_Kid', admin: false, operator: false, online: false, hasPassword: true, since: undefined })
})

test('the admin can turn down requests and remove players, but not their own account', async () => {
  assert.strictEqual((await api('/api/register', { method: 'POST', body: { name: 'Spam_1', password: 'spam-password' }, ip: '10.0.0.3' })).status, 200)
  const turnedDown = await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name: 'Spam_1' } })
  assert.strictEqual(turnedDown.status, 200)
  assert.strictEqual(turnedDown.json.warning, '')
  assert.strictEqual((await api('/api/login', { method: 'POST', body: { name: 'Spam_1', password: 'spam-password' } })).status, 401)

  const self = await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name: 'admin_1' } })
  assert.strictEqual(self.status, 400)
  assert.match(self.json.error, /your own account/)

  const kidCookie = await signIn('New_Kid', 'kid-password')
  const removed = await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name: 'New_Kid' } })
  assert.strictEqual(removed.status, 200)
  assert.ok(!whitelistNames().includes('New_Kid'))
  assert.strictEqual((await api('/api/me', { cookie: kidCookie })).status, 401)

  const gone = await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name: 'New_Kid' } })
  assert.strictEqual(gone.status, 400)
  assert.match(gone.json.error, /has no account/)
})

test('a new password from the admin signs the player out everywhere', async () => {
  const oldCookie = await signIn('Carol_3', 'carol-password')
  const { wsUrl } = await getTicketUrl(oldCookie)

  const res = await api('/api/admin/password', { method: 'POST', cookie: adminCookie, body: { name: 'Carol_3' } })
  assert.strictEqual(res.status, 200)
  assert.match(res.json.password, /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)

  assert.strictEqual((await api('/api/me', { cookie: oldCookie })).status, 401)
  assert.strictEqual(await wsStatus(wsUrl), 401)
  assert.strictEqual((await api('/api/login', { method: 'POST', body: { name: 'Carol_3', password: 'carol-password' } })).status, 401)
  await signIn('Carol_3', res.json.password)

  const own = await api('/api/admin/password', { method: 'POST', cookie: adminCookie, body: { name: 'Admin_1' } })
  assert.strictEqual(own.status, 400)

  // keep the password known for the next test
  await relay.store.setPassword('Carol_3', 'carol-password')
})

test('players can change their own password', async () => {
  const cookie = await signIn('Carol_3', 'carol-password')
  const wrong = await api('/api/password', { method: 'POST', cookie, body: { current: 'not-my-password', password: 'carol-new-password' } })
  assert.strictEqual(wrong.status, 403)
  const short = await api('/api/password', { method: 'POST', cookie, body: { current: 'carol-password', password: 'short' } })
  assert.strictEqual(short.status, 400)
  assert.strictEqual((await api('/api/password', { method: 'POST', body: { current: 'x', password: 'y' } })).status, 401)

  const ok = await api('/api/password', { method: 'POST', cookie, body: { current: 'carol-password', password: 'carol-new-password' } })
  assert.strictEqual(ok.status, 200)
  const newCookie = cookieFrom(ok)
  assert.strictEqual((await api('/api/me', { cookie })).status, 401) // signed out elsewhere
  assert.strictEqual((await api('/api/me', { cookie: newCookie })).json.name, 'Carol_3') // but not here
  await signIn('Carol_3', 'carol-new-password')
  await relay.store.setPassword('Carol_3', 'carol-password')
})

test('wrong passwords are limited per name, but a whole class on one network can still sign in', async () => {
  const ip = '10.1.1.1' // a school: everybody shares one address
  for (let i = 0; i < 10; i++) {
    assert.strictEqual((await api('/api/login', { method: 'POST', ip, body: { name: 'Bob_02', password: `guess-${i}-xx` } })).status, 401)
  }
  const blocked = await api('/api/login', { method: 'POST', ip, body: { name: 'Bob_02', password: 'bob-password' } })
  assert.strictEqual(blocked.status, 429)
  assert.match(blocked.json.error, /Wait 15 minutes/)
  assert.strictEqual((await api('/api/login', { method: 'POST', ip: '10.2.2.2', body: { name: 'bob_02', password: 'bob-password' } })).status, 429)

  // everyone else on that network still gets in, many times over
  for (let i = 0; i < 15; i++) await signIn(i % 2 ? 'Alice_01' : 'Carol_3', i % 2 ? 'alice-password' : 'carol-password', ip)

  // a new password from the admin lifts the block
  const res = await api('/api/admin/password', { method: 'POST', cookie: adminCookie, body: { name: 'Bob_02' } })
  await signIn('Bob_02', res.json.password, ip)
  await relay.store.setPassword('Bob_02', 'bob-password')
})

test('many wrong passwords from one network are limited (LIMIT_WRONG_PER_IP)', async () => {
  const ip = '10.9.9.9'
  const statuses = []
  for (let i = 0; i < 32; i++) {
    statuses.push((await api('/api/login', { method: 'POST', ip, body: { name: `Guess_${i}`, password: 'password1' } })).status)
  }
  assert.deepStrictEqual(statuses.slice(0, 30), Array(30).fill(401))
  assert.deepStrictEqual(statuses.slice(30), [429, 429])
  assert.strictEqual((await api('/api/login', { method: 'POST', ip, body: { name: 'Alice_01', password: 'alice-password' } })).status, 429)
  await signIn('Alice_01', 'alice-password', '10.9.9.10')
})

test('access requests are limited per network (LIMIT_REQUESTS_PER_IP)', async () => {
  const ip = '10.7.7.7'
  for (const name of ['Req_1', 'Req_2', 'Req_3']) {
    assert.strictEqual((await api('/api/register', { method: 'POST', ip, body: { name, password: 'request-password' } })).status, 200)
  }
  assert.strictEqual((await api('/api/register', { method: 'POST', ip, body: { name: 'Req_4', password: 'request-password' } })).status, 429)
  assert.strictEqual((await api('/api/register', { method: 'POST', ip: '10.7.7.8', body: { name: 'Req_4', password: 'request-password' } })).status, 200)
  for (const name of ['Req_1', 'Req_2', 'Req_3', 'Req_4']) {
    assert.strictEqual((await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name } })).status, 200)
  }
})

test('tickets need a signed-in player and a same-site request', async () => {
  assert.strictEqual((await api('/api/ticket', { method: 'POST' })).status, 401)
  assert.strictEqual((await api('/api/ticket', { method: 'POST', cookie: aliceCookie, origin: 'https://evil.example' })).status, 403)
  const { wsUrl, params } = await getTicketUrl(aliceCookie)
  assert.match(wsUrl, /^ws:\/\/127\.0\.0\.1:\d+\/mc\?t=[\w-]{24}$/)
  assert.strictEqual(params.get('version'), VERSION)
  assert.strictEqual(params.get('username'), 'Alice_01')
  assert.strictEqual(params.get('lockConnect'), 'true')
})

test('a player who types another name still joins as their own name', async () => {
  const { wsUrl } = await getTicketUrl(aliceCookie)
  const joined = new Promise(resolve => backend.once('playerJoin', resolve))
  const { ws, stream } = wsStream(wsUrl + '&client_mcraft=')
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
  ws.close()
})

// Splits raw bytes into frame bodies (only the length prefixes are read).
function frameBodies (buf) {
  const out = []
  let o = 0
  while (o < buf.length) {
    const len = mc.readVarInt(buf, o)
    if (!len || o + len.size + len.value > buf.length) break
    out.push(buf.subarray(o + len.size, o + len.size + len.value))
    o += len.size + len.value
  }
  return out
}
const isEmptyPacket = body => body.length === 1 && body[0] === 0x00

test('the empty packet the browser client sends during login never reaches the server', async () => {
  // The browser client's protocol library writes a packet that does not exist in the login phase
  // as the frame 01 00. ViaProxy cannot read that and kicked the player (the stand-in server here
  // happens to ignore it, so the test looks at the bytes the server receives).
  const { wsUrl } = await getTicketUrl(aliceCookie)
  const received = []
  backend.once('connection', serverClient => serverClient.socket.on('data', d => received.push(Buffer.from(d))))
  const joined = new Promise(resolve => backend.once('playerJoin', resolve))
  const { ws, stream } = wsStream(wsUrl + '&client_mcraft=')
  const sent = []
  const write = stream._write.bind(stream)
  stream._write = (chunk, enc, cb) => { sent.push(Buffer.from(chunk)); write(chunk, enc, cb) }
  const client = createClient(stream, 'Alice_01')
  client.once('connect', () => setImmediate(() => client.write('settings', {})))
  const serverSide = await joined
  assert.strictEqual(serverSide.username, 'Alice_01')
  assert.ok(frameBodies(Buffer.concat(sent)).some(isEmptyPacket), 'the client should have sent the empty packet')
  const atServer = frameBodies(Buffer.concat(received))
  assert.ok(atServer.length >= 3, 'handshake, Login Start and later packets reached the server')
  assert.ok(!atServer.some(isEmptyPacket), 'the empty packet must not reach the server')
  client.end()
  ws.close()
})

test('refuses: no ticket, unknown ticket, foreign origin, transfer intent, text frames', async () => {
  const wsBase = relay.config.wsUrl
  assert.strictEqual(await wsStatus(wsBase), 401)
  assert.strictEqual(await wsStatus(wsBase + '?t=nope'), 401)
  const { wsUrl } = await getTicketUrl(aliceCookie)
  assert.strictEqual(await wsStatus(wsUrl, 'https://evil.example'), 403)
  assert.strictEqual(await wsStatus(wsUrl, null), 403) // no Origin at all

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

async function joinGame (cookie, name) {
  const { wsUrl } = await getTicketUrl(cookie)
  const joined = new Promise(resolve => backend.once('playerJoin', resolve))
  const { ws, stream } = wsStream(wsUrl)
  createClient(stream, name)
  await joined
  return { ws, wsUrl, closed: new Promise(resolve => ws.on('close', code => resolve(code))) }
}

test('a new password from the admin also ends a running game', async () => {
  const cookie = await signIn('Carol_3', 'carol-password')
  const game = await joinGame(cookie, 'Carol_3')
  const res = await api('/api/admin/password', { method: 'POST', cookie: adminCookie, body: { name: 'Carol_3' } })
  assert.strictEqual(res.status, 200)
  assert.strictEqual(await game.closed, 1008)
  assert.strictEqual(await wsStatus(game.wsUrl), 401)
})

test('a player removed on the admin page is disconnected at once', async () => {
  const cookie = await signIn('Bob_02', 'bob-password')
  const game = await joinGame(cookie, 'Bob_02')
  assert.strictEqual((await api('/api/admin/remove', { method: 'POST', cookie: adminCookie, body: { name: 'Bob_02' } })).status, 200)
  assert.strictEqual(await game.closed, 1008)
  assert.strictEqual(await wsStatus(game.wsUrl), 401)
})

test('a player removed with the "sg" command (another process) is disconnected too', async () => {
  const game = await joinGame(aliceCookie, 'Alice_01')
  const { Store } = require('../src/store')
  new Store(dataDir).remove('Alice_01')
  assert.strictEqual(await game.closed, 1008)
  assert.strictEqual(await wsStatus(game.wsUrl), 401)
  assert.strictEqual((await api('/api/me', { cookie: aliceCookie })).status, 401)
})
