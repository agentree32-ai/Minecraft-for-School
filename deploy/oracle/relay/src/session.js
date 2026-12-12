'use strict'
// Signed sign-in cookies.
//
// The cookie holds "<name>.<issued>.<session>.<signature>". The signature (HMAC-SHA256 with a
// random key kept in relay-data/session.key) means nobody can make or change a cookie.
// "session" must still match the player's record, so a password change or reset, or removing
// the player, signs them out everywhere.

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { NAME_RE } = require('./store')

function loadKey (dataDir) {
  const file = path.join(dataDir, 'session.key')
  try {
    const key = fs.readFileSync(file)
    if (key.length >= 32) return key
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
  }
  fs.mkdirSync(dataDir, { recursive: true })
  const key = crypto.randomBytes(32)
  fs.writeFileSync(file, key, { mode: 0o600 })
  return key
}

class Sessions {
  constructor (dataDir, ttlMs) {
    this.key = loadKey(dataDir)
    this.ttlMs = ttlMs
  }

  sign (payload) {
    return crypto.createHmac('sha256', this.key).update(payload).digest('base64url')
  }

  issue (player) {
    const payload = `${player.name}.${Math.floor(Date.now() / 1000)}.${player.session}`
    return `${payload}.${this.sign(payload)}`
  }

  // Returns the (approved) player for a valid cookie, or null.
  check (token, store) {
    if (typeof token !== 'string' || token.length > 200) return null
    const parts = token.split('.')
    if (parts.length !== 4) return null
    const [name, issued, session, signature] = parts
    if (!NAME_RE.test(name) || !/^\d{1,12}$/.test(issued) || !/^\d{1,9}$/.test(session)) return null
    const expected = Buffer.from(this.sign(`${name}.${issued}.${session}`))
    const given = Buffer.from(signature)
    if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null
    if (Date.now() > Number(issued) * 1000 + this.ttlMs) return null
    store.reload()
    const player = store.get(name)
    if (!player || player.status !== 'approved' || player.session !== Number(session)) return null
    return player
  }
}

module.exports = { Sessions, loadKey }
