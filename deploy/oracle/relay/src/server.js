'use strict'
// ScotchGambit relay.
//
//  * Serves a small sign-in page. Each player gets a personal invite link from the admin.
//  * "Play" gives the player a ticket and opens the browser client (mcraft.fun by default)
//    pointed at wss://<this site>/mc?t=<ticket>.
//  * /mc is a WebSocket <-> TCP bridge to ViaProxy (and from there to the 26.4 server).
//    It only accepts valid tickets, only ever connects to the one configured backend,
//    and rewrites the player name in Login Start to the name that belongs to the ticket,
//    so nobody can join as someone else even though the server runs in offline mode.

const crypto = require('node:crypto')
const fs = require('node:fs')
const http = require('node:http')
const net = require('node:net')
const path = require('node:path')
const { WebSocketServer } = require('ws')

const { load } = require('./config')
const { Store } = require('./store')
const mc = require('./mcproto')

const config = load()
const store = new Store(config.dataDir)

const PUBLIC_DIR = path.join(__dirname, '..', 'public')
const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/join': ['join.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/join.js': ['join.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml']
}
const COOKIE = 'sg_invite'
const COOKIE_MAX_AGE = 365 * 24 * 3600

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
}

function log (...args) {
  console.log(new Date().toISOString(), ...args)
}

// ---------- helpers ----------

function clientIp (req) {
  let ip = req.socket.remoteAddress || ''
  if (config.trustProxy) {
    // Use the entry added by our own proxy (the last one): earlier entries come from the client.
    const xff = req.headers['x-forwarded-for']
    if (typeof xff === 'string' && xff.trim()) ip = xff.split(',').pop().trim()
  }
  return ip.replace(/^::ffff:/, '')
}

function parseCookies (req) {
  const out = {}
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=')
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
  }
  return out
}

function currentPlayer (req) {
  store.reload()
  return store.findByCode(parseCookies(req)[COOKIE])
}

function send (res, status, body, headers = {}) {
  const isJson = typeof body !== 'string' && !Buffer.isBuffer(body)
  const data = isJson ? JSON.stringify(body) : body
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    'Cache-Control': 'no-store',
    'Content-Type': isJson ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
    ...headers
  })
  res.end(data)
}

function cookieHeader (value, maxAge) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${config.cookieSecure ? '; Secure' : ''}`
}

function readJson (req, limit = 2048) {
  return new Promise((resolve, reject) => {
    let size = 0
    const chunks = []
    req.on('data', chunk => {
      size += chunk.length
      if (size > limit) {
        reject(new Error('too large'))
        req.destroy()
      } else chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {})
      } catch {
        reject(new Error('bad json'))
      }
    })
    req.on('error', reject)
  })
}

// Same-site check for state-changing requests (the cookie is SameSite=Lax as well).
function sameOrigin (req) {
  const origin = req.headers.origin
  return !origin || origin === config.siteOrigin
}

// Counts WRONG invite links per network. A whole school shares one public IP address, so valid
// sign-ins are never counted or blocked. (Guessing a code is hopeless anyway: 144 random bits.)
const failures = new Map()
function tooManyFailures (key, max = 30) {
  const entry = failures.get(key)
  return !!entry && Date.now() <= entry.reset && entry.count >= max
}
function recordFailure (key, windowMs = 10 * 60_000) {
  const now = Date.now()
  const entry = failures.get(key)
  if (!entry || now > entry.reset) failures.set(key, { count: 1, reset: now + windowMs })
  else entry.count++
}

// ---------- tickets ----------

const tickets = new Map() // ticket -> { name, expires, ip }

function issueTicket (name) {
  const ticket = crypto.randomBytes(18).toString('base64url')
  tickets.set(ticket, { name, expires: Date.now() + config.ticketTtlMs, ip: null })
  return ticket
}

function checkTicket (ticket, ip) {
  if (typeof ticket !== 'string') return { error: 'missing ticket' }
  const t = tickets.get(ticket)
  if (!t) return { error: 'unknown ticket' }
  if (Date.now() > t.expires) {
    tickets.delete(ticket)
    return { error: 'expired ticket' }
  }
  store.reload()
  const player = store.get(t.name)
  if (!player) {
    tickets.delete(ticket)
    return { error: 'player removed' }
  }
  if (config.ticketLockToFirstIp) {
    if (t.ip === null) t.ip = ip
    else if (t.ip !== ip) return { error: 'ticket used from another network' }
  }
  return { name: player.name }
}

function playUrl (name, ticket) {
  const params = new URLSearchParams({
    ip: `${config.wsUrl}?t=${ticket}`,
    version: config.clientVersion,
    username: name,
    name: 'ScotchGambit',
    lockConnect: 'true',
    autoConnect: 'true'
  })
  const base = config.clientUrl.includes('?') ? config.clientUrl + '&' : config.clientUrl + '?'
  return base + params.toString()
}

setInterval(() => {
  const now = Date.now()
  for (const [k, t] of tickets) if (now > t.expires) tickets.delete(k)
  for (const [k, f] of failures) if (now > f.reset) failures.delete(k)
}, 60_000).unref()

// ---------- HTTP ----------

async function handle (req, res) {
  const url = new URL(req.url, 'http://x')
  const ip = clientIp(req)

  if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'ok')

  if (req.method === 'GET' && STATIC_FILES[url.pathname]) {
    const [file, type] = STATIC_FILES[url.pathname]
    return fs.readFile(path.join(PUBLIC_DIR, file), (err, data) => {
      if (err) return send(res, 500, 'missing file')
      send(res, 200, data, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
    })
  }

  if (url.pathname === '/api/me' && req.method === 'GET') {
    const player = currentPlayer(req)
    return player ? send(res, 200, { name: player.name }) : send(res, 401, { error: 'not signed in' })
  }

  if (url.pathname === '/api/login' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'bad origin' })
    let body
    try {
      body = await readJson(req)
    } catch {
      return send(res, 400, { error: 'bad request' })
    }
    store.reload()
    const player = store.findByCode(body && body.code)
    if (!player) {
      if (tooManyFailures(ip)) return send(res, 429, { error: 'Too many wrong links from this network. Wait 10 minutes.' })
      recordFailure(ip)
      log('[web] sign-in with an invalid invite code', config.logIps ? ip : '')
      return send(res, 403, { error: 'This invite link is not valid (any more).' })
    }
    log(`[web] ${player.name} signed in`)
    return send(res, 200, { name: player.name }, { 'Set-Cookie': cookieHeader(body.code, COOKIE_MAX_AGE) })
  }

  if (url.pathname === '/api/logout' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'bad origin' })
    return send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader('', 0) })
  }

  if (url.pathname === '/api/ticket' && req.method === 'POST') {
    if (!sameOrigin(req)) return send(res, 403, { error: 'bad origin' })
    const player = currentPlayer(req)
    if (!player) return send(res, 401, { error: 'not signed in' })
    const ticket = issueTicket(player.name)
    log(`[web] ticket for ${player.name}`)
    return send(res, 200, { url: playUrl(player.name, ticket), name: player.name })
  }

  send(res, 404, 'not found')
}

// ---------- WebSocket <-> TCP bridge ----------

const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024, perMessageDeflate: false })
const active = new Map() // lower-case name -> Set<ws>
let connectionCount = 0

function rejectUpgrade (socket, status, message) {
  socket.end(`HTTP/1.1 ${status} ${http.STATUS_CODES[status]}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(message)}\r\n\r\n${message}`)
}

function onUpgrade (req, socket, head) {
  socket.on('error', () => {})
  const url = new URL(req.url, 'http://x')
  if (url.pathname !== '/mc') return rejectUpgrade(socket, 404, 'not found')
  const origin = req.headers.origin
  if (!origin || !config.allowedOrigins.has(origin)) {
    log(`[relay] refused: origin ${origin || '(none)'} is not allowed`)
    return rejectUpgrade(socket, 403, 'origin not allowed')
  }
  const ip = clientIp(req)
  const result = checkTicket(url.searchParams.get('t'), ip)
  if (result.error) {
    log(`[relay] refused: ${result.error}`)
    return rejectUpgrade(socket, 401, result.error)
  }
  const key = result.name.toLowerCase()
  if ((active.get(key)?.size || 0) >= config.maxConnectionsPerPlayer || connectionCount >= config.maxConnections) {
    return rejectUpgrade(socket, 429, 'too many connections')
  }
  wss.handleUpgrade(req, socket, head, ws => bridge(ws, result.name, ip))
}

function bridge (ws, name, ip) {
  const key = name.toLowerCase()
  ws.sgName = name
  if (!active.has(key)) active.set(key, new Set())
  active.get(key).add(ws)
  connectionCount++
  const started = Date.now()
  let state = 'handshake' // -> 'login' -> 'pipe'
  let intent = 0
  let protocol = 0
  let pending = Buffer.alloc(0)
  const head = [] // validated frames waiting to be sent to the backend
  let closed = false
  let drainTimer = null
  let pausedForWs = false

  const backend = net.connect({ host: config.backendHost, port: config.backendPort })
  backend.setNoDelay(true)

  const handshakeTimer = setTimeout(() => fail('no handshake within 15 s'), 15_000)

  function fail (reason) {
    if (closed) return
    log(`[relay] ${name}: closing (${reason})`)
    shutdown(1008, reason.slice(0, 120))
  }

  function shutdown (code = 1000, reason = '') {
    if (closed) return
    closed = true
    clearTimeout(handshakeTimer)
    clearInterval(drainTimer)
    active.get(key)?.delete(ws)
    if (active.get(key)?.size === 0) active.delete(key)
    connectionCount--
    backend.destroy()
    if (ws.readyState === ws.OPEN || ws.readyState === ws.CONNECTING) ws.close(code, reason)
    if (intent === mc.INTENT.LOGIN && state === 'pipe') {
      log(`[relay] ${name} left after ${Math.round((Date.now() - started) / 60_000)} min`)
    }
  }

  function toBackend (data) {
    if (!backend.write(data)) ws.pause()
  }

  // Reads Handshake and Login Start from `pending`; returns when it needs more bytes.
  function processPending () {
    if (state === 'handshake') {
      if (pending[0] === 0xfe) return fail('legacy ping is not supported')
      const f = mc.readFrame(pending)
      if (!f) return
      const hs = mc.parseHandshake(f.frame)
      intent = hs.intent
      protocol = hs.protocol
      if (hs.intent === mc.INTENT.STATUS) {
        state = 'pipe'
        clearTimeout(handshakeTimer)
        toBackend(pending)
        pending = Buffer.alloc(0)
        return
      }
      if (hs.intent !== mc.INTENT.LOGIN) return fail(`connection intent ${hs.intent} is not allowed`)
      head.push(pending.subarray(0, f.size))
      pending = pending.subarray(f.size)
      state = 'login'
    }
    if (state === 'login') {
      const f = mc.readFrame(pending)
      if (!f) return
      const ls = mc.parseLoginStart(f.frame)
      head.push(mc.buildLoginStart(name, ls.rest, protocol))
      head.push(pending.subarray(f.size))
      pending = Buffer.alloc(0)
      state = 'pipe'
      clearTimeout(handshakeTimer)
      toBackend(Buffer.concat(head))
      head.length = 0
      const typed = ls.name === name ? '' : ` (typed "${ls.name}")`
      log(`[relay] ${name} joining with protocol ${protocol}${typed}${config.logIps ? ' from ' + ip : ''}`)
    }
  }

  ws.on('message', (data, isBinary) => {
    if (closed) return
    if (!isBinary) return fail('text frames are not allowed')
    const chunk = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data)
    if (state === 'pipe') return toBackend(chunk)
    pending = Buffer.concat([pending, chunk])
    if (pending.length > 4 * mc.MAX_FRAME) return fail('handshake is too large')
    try {
      processPending()
    } catch (err) {
      fail(err instanceof mc.ProtocolError ? err.message : 'bad handshake')
    }
  })

  // Backend -> browser, with simple back-pressure so a slow browser cannot make us buffer without limit.
  const HIGH = 8 * 1024 * 1024
  const LOW = 1024 * 1024
  drainTimer = setInterval(() => {
    if (pausedForWs && ws.bufferedAmount < LOW) {
      pausedForWs = false
      backend.resume()
    }
  }, 50)

  backend.on('data', chunk => {
    if (ws.readyState !== ws.OPEN) return
    ws.send(chunk, { binary: true })
    if (!pausedForWs && ws.bufferedAmount > HIGH) {
      pausedForWs = true
      backend.pause()
    }
  })
  backend.on('drain', () => ws.resume())
  backend.on('error', err => fail(`server connection error: ${err.code || err.message}`))
  backend.on('close', () => shutdown(1000, 'server closed the connection'))
  ws.on('close', () => shutdown())
  ws.on('error', () => shutdown())
}

// Disconnect players who were removed by the admin.
setInterval(() => {
  try {
    if (!store.reload()) return
  } catch (err) {
    log('[relay] could not read players.json:', err.message)
    return
  }
  for (const [key, set] of active) {
    if (!store.get(key)) {
      const shown = [...set][0]?.sgName || key
      for (const ws of set) ws.close(1008, 'removed by admin')
      log(`[relay] ${shown}: removed by admin, disconnected`)
    }
  }
}, 2000).unref()

// ---------- start ----------

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    log('[web] error:', err.message)
    if (!res.headersSent) send(res, 500, 'error')
  })
})
server.on('upgrade', onUpgrade)
server.headersTimeout = 20_000
server.requestTimeout = 30_000

if (require.main === module) {
  server.listen(config.port, config.host, () => {
    log(`[relay] listening on ${config.host}:${config.port}`)
    log(`[relay] site ${config.siteUrl}, client ${config.clientUrl} (${config.clientVersion}), backend ${config.backendHost}:${config.backendPort}`)
    log(`[relay] ${store.list().length} invited player(s)`)
  })
  const stop = () => {
    log('[relay] shutting down')
    for (const set of active.values()) for (const ws of set) ws.close(1001, 'server restarting')
    server.close(() => process.exit(0))
    setTimeout(() => process.exit(0), 3000).unref()
  }
  process.on('SIGTERM', stop)
  process.on('SIGINT', stop)
}

module.exports = { server, store, config, tickets }
