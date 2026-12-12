'use strict'
const fs = require('node:fs')
const path = require('node:path')

const env = process.env

function bool (value, fallback) {
  if (value === undefined || value === '') return fallback
  return /^(1|true|yes|on)$/i.test(value)
}

function int (value, fallback) {
  const n = Number.parseInt(value, 10)
  return Number.isFinite(n) ? n : fallback
}

function trimSlash (url) {
  return url.replace(/\/+$/, '')
}

function readSecret (fileVar, valueVar) {
  const file = env[fileVar]
  if (file) {
    try {
      return fs.readFileSync(file, 'utf8').trim()
    } catch {
      return ''
    }
  }
  return env[valueVar] || ''
}

function load () {
  const siteUrl = trimSlash(env.SITE_URL || 'http://localhost:8080')
  const siteOrigin = new URL(siteUrl).origin
  const defaultClientOrigins = [
    'https://mcraft.fun',
    'https://s.mcraft.fun',
    'https://beta.mcraft.fun',
    'https://mcon.vercel.app'
  ]
  const extraOrigins = (env.ALLOWED_ORIGINS || '').split(',').map(s => trimSlash(s.trim())).filter(Boolean)
  const clientUrl = env.CLIENT_URL || 'https://mcraft.fun/'
  const allowedOrigins = new Set([siteOrigin, new URL(clientUrl).origin, ...defaultClientOrigins, ...extraOrigins])

  return {
    port: int(env.PORT, 8080),
    host: env.HOST || '0.0.0.0',
    siteUrl,
    siteOrigin,
    wsUrl: siteUrl.replace(/^http/, 'ws') + '/mc',
    clientUrl,
    clientVersion: env.CLIENT_VERSION || '1.21.4',
    backendHost: env.BACKEND_HOST || '127.0.0.1',
    backendPort: int(env.BACKEND_PORT, 25568),
    dataDir: env.DATA_DIR || path.join(__dirname, '..', 'data'),
    mcDataDir: env.MC_DATA_DIR || '',
    ticketTtlMs: int(env.TICKET_TTL_MIN, 180) * 60_000,
    sessionTtlMs: int(env.SESSION_HOURS, 12) * 3600_000,
    ticketLockToFirstIp: bool(env.TICKET_LOCK_TO_FIRST_IP, true),
    trustProxy: bool(env.TRUST_PROXY, false),
    cookieSecure: bool(env.COOKIE_SECURE, siteUrl.startsWith('https://')),
    allowedOrigins,
    maxConnectionsPerPlayer: int(env.MAX_CONNECTIONS_PER_PLAYER, 4),
    maxConnections: int(env.MAX_CONNECTIONS, 200),
    logIps: bool(env.LOG_IPS, false),
    limits: {
      // wrong passwords per Minecraft name and per network (IP address) in 15 minutes
      wrongPerName: int(env.LIMIT_WRONG_PER_NAME, 10),
      wrongPerIp: int(env.LIMIT_WRONG_PER_IP, 300),
      // access requests per network in one hour
      requestsPerIp: int(env.LIMIT_REQUESTS_PER_IP, 60)
    },
    rcon: {
      host: env.RCON_HOST || '127.0.0.1',
      port: int(env.RCON_PORT, 25575),
      password: readSecret('RCON_PASSWORD_FILE', 'RCON_PASSWORD')
    }
  }
}

module.exports = { load }
