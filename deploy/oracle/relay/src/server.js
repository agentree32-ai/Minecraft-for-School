'use strict'
// ScotchGambit relay.
//
//  * Serves the website. Players sign in with their Minecraft name and a password. New players
//    press "Request access"; the admin approves them on /admin after checking that they own
//    Minecraft Java Edition. Only approved players can play.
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

const access = require('./access')
const { load } = require('./config')
const { Sessions } = require('./session')
const { NAME_RE, Store, UserError, temporaryPassword } = require('./store')
const mc = require('./mcproto')

const config = load()
const store = new Store(config.dataDir)
const sessions = new Sessions(config.dataDir, config.sessionTtlMs)

const PUBLIC_DIR = path.join(__dirname, '..', 'public')
const STATIC_FILES = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/admin': ['admin.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/admin.js': ['admin.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/favicon.svg': ['favicon.svg', 'image/svg+xml']
}
const COOKIE = 'sg_session'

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
    if (i <= 0) continue
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim())
    } catch {} // ignore broken cookies
  }
  return out
}

// The signed-in, approved player, or null.
function currentPlayer (req) {
  return sessions.check(parseCookies(req)[COOKIE], store)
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

function sessionCookie (value, maxAgeSeconds) {
  return `${COOKIE}=${value}; Path=/; Max-Age=${maxAgeSeconds}; HttpOnly; SameSite=Lax${config.cookieSecure ? '; Secure' : ''}`
}

function signInCookie (player) {
  return sessionCookie(sessions.issue(player), Math.floor(config.sessionTtlMs / 1000))
}

function readJson (req, limit = 4096) {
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

// Changes must come from this site's own pages: the browser's Origin (when it sends one) must be
// this site, and the body must be JSON, which other sites cannot send here without permission.
// (The sign-in cookie is SameSite=Lax as well.)
function badPost (req) {
  const origin = req.headers.origin
  if (origin && origin !== config.siteOrigin) return 'bad origin'
  if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] || '')) return 'expected JSON'
  return null
}

const text = value => (typeof value === 'string' ? value : '')

// ---------- rate limits ----------
// Only wrong passwords are counted. A whole school shares one public IP address, so players
// who type the right password are never blocked because of the others. Attempts are counted
// before the password is checked (and given back when it was right), so sending many at the
// same time does not get around the limit.

function limiter (max, windowMs) {
  const hits = new Map()
  return {
    blocked (key) {
      const e = hits.get(key)
      return !!e && Date.now() <= e.reset && e.count >= max
    },
    hit (key) {
      const now = Date.now()
      const e = hits.get(key)
      if (!e || now > e.reset) hits.set(key, { count: 1, reset: now + windowMs })
      else e.count++
    },
    undo (key) {
      const e = hits.get(key)
      if (e && e.count > 0) e.count--
    },
    clear (key) {
      hits.delete(key)
    },
    sweep () {
      const now = Date.now()
      for (const [k, e] of hits) if (now > e.reset) hits.delete(k)
    }
  }
}

const wrongByName = limiter(config.limits.wrongPerName, 15 * 60_000)
const wrongByIp = limiter(config.limits.wrongPerIp, 15 * 60_000)
const requestsByIp = limiter(config.limits.requestsPerIp, 60 * 60_000)
const nameKey = name => String(name).trim().toLowerCase().slice(0, 32)
const TOO_MANY = 'Too many wrong passwords. Wait 15 minutes, then try again.'

// Checks a password with the limits above. Returns the result of store.checkLogin, or null when blocked.
async function checkPasswordLimited (name, password, ip) {
  const key = nameKey(name)
  if (wrongByName.blocked(key) || wrongByIp.blocked(ip)) return null
  wrongByName.hit(key)
  wrongByIp.hit(ip)
  const result = await store.checkLogin(name, password)
  if (result.error !== 'wrong') {
    wrongByName.clear(key)
    wrongByIp.undo(ip)
  }
  return result
}

// ---------- tickets ----------

const tickets = new Map() // ticket -> { name, session, expires, ip }

function issueTicket (player) {
  const ticket = crypto.randomBytes(18).toString('base64url')
  tickets.set(ticket, { name: player.name, session: player.session, expires: Date.now() + config.ticketTtlMs, ip: null })
  return ticket
}

// May this player (still) play? Not if they were removed, are not approved, or were signed out
// everywhere since (a password change or reset raises "session").
function mayPlay (player, session) {
  return !!player && player.status === 'approved' && player.session === session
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
  if (!mayPlay(player, t.session)) {
    tickets.delete(ticket)
    return { error: 'player removed or signed out' }
  }
  if (config.ticketLockToFirstIp) {
    if (t.ip === null) t.ip = ip
    else if (t.ip !== ip) return { error: 'ticket used from another network' }
  }
  return { name: player.name, session: t.session }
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
  wrongByName.sweep()
  wrongByIp.sweep()
  requestsByIp.sweep()
}, 60_000).unref()

// ---------- player API ----------

async function login (req, res, body, ip) {
  const name = text(body.name).trim()
  const password = text(body.password)
  if (!name || !password) return send(res, 400, { error: 'Type your Minecraft name and your password.' })
  const result = await checkPasswordLimited(name, password, ip)
  if (!result) return send(res, 429, { error: TOO_MANY })
  if (result.error === 'wrong') {
    const known = store.get(name)
    log(`[web] wrong password for ${known ? known.name : 'an unknown name'}${config.logIps ? ' from ' + ip : ''}`)
    return send(res, 401, { error: 'Wrong name or password.' })
  }
  if (result.error === 'pending') {
    return send(res, 403, { pending: true, error: 'The admin has not approved your request yet. Ask them to, then sign in again.' })
  }
  log(`[web] ${result.player.name} signed in`)
  return send(res, 200, { name: result.player.name, admin: result.player.admin }, { 'Set-Cookie': signInCookie(result.player) })
}

async function register (req, res, body, ip) {
  if (requestsByIp.blocked(ip)) return send(res, 429, { error: 'Too many requests from this network. Try again in an hour.' })
  const record = await store.register(text(body.name).trim(), body.password)
  requestsByIp.hit(ip)
  log(`[web] ${record.name} asked for access`)
  return send(res, 200, { name: record.name, pending: true })
}

async function logout (req, res) {
  return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie('', 0) })
}

async function changePassword (req, res, body, ip) {
  const player = currentPlayer(req)
  if (!player) return send(res, 401, { error: 'Sign in first.' })
  const result = await checkPasswordLimited(player.name, text(body.current), ip)
  if (!result) return send(res, 429, { error: TOO_MANY })
  if (result.error) return send(res, 403, { error: 'Your current password is wrong.' })
  const updated = await store.setPassword(player.name, body.password)
  enforceAccess() // signs out everywhere else, including running games
  log(`[web] ${updated.name} changed their password`)
  // keep this browser signed in
  return send(res, 200, { ok: true }, { 'Set-Cookie': signInCookie(updated) })
}

async function ticket (req, res) {
  const player = currentPlayer(req)
  if (!player) return send(res, 401, { error: 'Sign in first.' })
  const t = issueTicket(player)
  log(`[web] ticket for ${player.name}`)
  return send(res, 200, { url: playUrl(player.name, t), name: player.name })
}

// ---------- admin API ----------

function currentAdmin (req, res) {
  const player = currentPlayer(req)
  if (!player) send(res, 401, { error: 'Sign in first.' })
  else if (!player.admin) send(res, 403, { error: 'Only the admin can do this.' })
  else return player
  return null
}

function adminOnly (action) {
  return async (req, res, body) => {
    const admin = currentAdmin(req, res)
    if (admin) return action(req, res, body, admin)
  }
}

function account (body) {
  const name = text(body.name)
  store.reload()
  const record = NAME_RE.test(name) ? store.get(name) : null
  if (!record) throw new UserError(`${name || 'That player'} has no account (any more). Press Refresh.`)
  return record
}

const isSelf = (record, admin) => record.name.toLowerCase() === admin.name.toLowerCase()

async function adminState (admin) {
  const online = await access.online(config) // null when the server can't be reached
  const onlineNow = new Set((online || []).map(n => n.toLowerCase()))
  const ops = access.operators(config)
  store.reload()
  const all = store.list()
  return {
    me: admin.name,
    serverReachable: online !== null,
    pending: all.filter(p => p.status === 'pending').map(p => ({ name: p.name, created: p.created })),
    players: all.filter(p => p.status === 'approved').map(p => ({
      name: p.name,
      admin: p.admin,
      operator: ops.has(p.name.toLowerCase()),
      online: onlineNow.has(p.name.toLowerCase()),
      hasPassword: !!p.passwordHash,
      since: p.approved || p.created
    }))
  }
}

async function approve (req, res, body, admin) {
  const record = store.approve(account(body).name, admin.name)
  const result = await access.grant(config, [record.name])
  log(`[admin] ${admin.name} approved ${record.name}`)
  return send(res, 200, { name: record.name, warning: access.warning(result) })
}

// Removes a player, or turns down a request.
async function remove (req, res, body, admin) {
  const record = account(body)
  if (isSelf(record, admin)) throw new UserError('You cannot remove your own account.')
  store.remove(record.name)
  enforceAccess()
  let warning = ''
  if (record.status === 'approved') warning = access.warning(await access.revoke(config, record.name))
  log(`[admin] ${admin.name} ${record.status === 'approved' ? 'removed' : 'turned down'} ${record.name}`)
  return send(res, 200, { name: record.name, warning })
}

async function newPassword (req, res, body, admin) {
  const record = account(body)
  if (isSelf(record, admin)) throw new UserError('Change your own password on the start page.')
  const password = temporaryPassword()
  await store.setPassword(record.name, password)
  wrongByName.clear(nameKey(record.name))
  enforceAccess()
  log(`[admin] ${admin.name} gave ${record.name} a new password`)
  return send(res, 200, { name: record.name, password })
}

async function operator (req, res, body, admin) {
  const record = account(body)
  if (record.status !== 'approved') throw new UserError(`${record.name} is not approved yet.`)
  const op = body.op !== false
  const result = await access.serverCommands(config, [`${op ? 'op' : 'deop'} ${record.name}`])
  if (!result.ok) return send(res, 503, { error: 'The Minecraft server could not be reached.' })
  log(`[admin] ${admin.name}: ${op ? 'op' : 'deop'} ${record.name}`)
  return send(res, 200, { name: record.name, reply: (result.replies[0] || '').trim() })
}

const POST_ROUTES = {
  '/api/login': login,
  '/api/register': register,
  '/api/logout': logout,
  '/api/password': changePassword,
  '/api/ticket': ticket,
  '/api/admin/approve': adminOnly(approve),
  '/api/admin/remove': adminOnly(remove),
  '/api/admin/password': adminOnly(newPassword),
  '/api/admin/operator': adminOnly(operator)
}

// ---------- HTTP ----------

async function handle (req, res) {
  const url = new URL(req.url, 'http://x')

  if (req.method === 'GET' && url.pathname === '/healthz') return send(res, 200, 'ok')

  if (req.method === 'GET' && STATIC_FILES[url.pathname]) {
    const [file, type] = STATIC_FILES[url.pathname]
    return fs.readFile(path.join(PUBLIC_DIR, file), (err, data) => {
      if (err) return send(res, 500, 'missing file')
      send(res, 200, data, { 'Content-Type': type, 'Cache-Control': 'no-cache' })
    })
  }

  // Old invite links (/join#...) are not used any more: show the sign-in page instead.
  if (req.method === 'GET' && url.pathname === '/join') return send(res, 302, 'see /', { Location: '/' })

  if (req.method === 'GET' && url.pathname === '/api/me') {
    const player = currentPlayer(req)
    return player ? send(res, 200, { name: player.name, admin: player.admin }) : send(res, 401, { error: 'not signed in' })
  }

  if (req.method === 'GET' && url.pathname === '/api/admin/state') {
    const admin = currentAdmin(req, res)
    if (admin) send(res, 200, await adminState(admin))
    return
  }

  const action = POST_ROUTES[url.pathname]
  if (req.method === 'POST' && action) {
    const problem = badPost(req)
    if (problem) return send(res, 403, { error: problem })
    let body
    try {
      body = await readJson(req)
    } catch {
      return send(res, 400, { error: 'bad request' })
    }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return send(res, 400, { error: 'bad request' })
    try {
      return await action(req, res, body, clientIp(req))
    } catch (err) {
      if (err instanceof UserError) return send(res, 400, { error: err.message })
      throw err
    }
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
  wss.handleUpgrade(req, socket, head, ws => bridge(ws, result.name, result.session, ip))
}

function bridge (ws, name, session, ip) {
  const key = name.toLowerCase()
  ws.sgName = name
  ws.sgSession = session
  if (!active.has(key)) active.set(key, new Set())
  active.get(key).add(ws)
  connectionCount++
  const started = Date.now()
  let state = 'handshake' // -> 'login' -> 'pipe'
  let intent = 0
  let protocol = 0
  let pending = Buffer.alloc(0)
  const head = [] // validated frames waiting to be sent to the backend
  const filter = new mc.EmptyPacketFilter() // game connections only, see mcproto.js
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
  ws.sgShutdown = shutdown

  function toBackend (data) {
    if (!backend.write(data)) ws.pause()
  }

  // Game traffic after Login Start: drop the empty packets the browser client sends by mistake.
  function gameToBackend (data) {
    const before = filter.dropped
    const out = filter.push(data)
    if (before === 0 && filter.dropped > 0) log(`[relay] ${name}: ignoring empty packets from the game`)
    if (out.length) toBackend(out)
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
      const after = pending.subarray(f.size)
      pending = Buffer.alloc(0)
      state = 'pipe'
      clearTimeout(handshakeTimer)
      toBackend(Buffer.concat(head))
      head.length = 0
      const typed = ls.name === name ? '' : ` (typed "${ls.name}")`
      log(`[relay] ${name} joining with protocol ${protocol}${typed}${config.logIps ? ' from ' + ip : ''}`)
      if (after.length) gameToBackend(after)
    }
  }

  ws.on('message', (data, isBinary) => {
    if (closed) return
    if (!isBinary) return fail('text frames are not allowed')
    const chunk = Array.isArray(data) ? Buffer.concat(data) : Buffer.from(data)
    if (state === 'pipe') {
      if (intent !== mc.INTENT.LOGIN) return toBackend(chunk)
      try {
        return gameToBackend(chunk)
      } catch (err) {
        return fail(err instanceof mc.ProtocolError ? err.message : 'bad game data')
      }
    }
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

// Disconnects players who were removed, or signed out everywhere (password changed or reset).
function enforceAccess () {
  for (const [key, set] of active) {
    const player = store.get(key)
    for (const ws of set) {
      if (mayPlay(player, ws.sgSession)) continue
      const reason = player ? 'signed out (new password)' : 'removed by admin'
      log(`[relay] ${ws.sgName}: ${reason}, disconnected`)
      ws.sgShutdown(1008, reason)
    }
  }
}

// The "sg" command changes players.json from another process: check for that regularly.
setInterval(() => {
  try {
    store.reload()
  } catch (err) {
    log('[relay] could not read players.json:', err.message)
    return
  }
  enforceAccess()
}, 2000).unref()

// ---------- start ----------

const server = http.createServer((req, res) => {
  handle(req, res).catch(err => {
    log('[web] error:', err.message)
    if (!res.headersSent) send(res, 500, { error: 'Something went wrong on the server.' })
  })
})
server.on('upgrade', onUpgrade)
server.headersTimeout = 20_000
server.requestTimeout = 30_000

if (require.main === module) {
  server.listen(config.port, config.host, () => {
    const all = store.list()
    log(`[relay] listening on ${config.host}:${config.port}`)
    log(`[relay] site ${config.siteUrl}, client ${config.clientUrl} (${config.clientVersion}), backend ${config.backendHost}:${config.backendPort}`)
    log(`[relay] ${all.filter(p => p.status === 'approved').length} player(s), ${all.filter(p => p.status === 'pending').length} waiting for approval`)
    if (!store.hasAdmin()) log('[relay] no admin account yet: run  docker compose exec relay sg admin')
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

module.exports = { server, store, config, tickets, sessions }
