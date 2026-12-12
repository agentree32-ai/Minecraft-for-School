'use strict'
// Player accounts, kept in one small JSON file (relay-data/players.json).
//
//  * Passwords are stored only as scrypt hashes, never as text.
//  * New players ask for access on the website and stay "pending" until the admin approves
//    them, after checking in person that they own Minecraft Java Edition.
//  * "session" is a counter: raising it signs the player out everywhere (password change,
//    password reset, removal) and stops their game tickets.
//
// Files written by the old invite-link version (version 1) are converted automatically:
// those players stay approved but have no password until the admin gives them one.

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const { promisify } = require('node:util')

const scrypt = promisify(crypto.scrypt)

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/
const PASSWORD_MIN = 8
const PASSWORD_MAX = 128
const MAX_PENDING = 100
const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 }

class UserError extends Error {}

function checkName (name) {
  if (typeof name !== 'string' || !NAME_RE.test(name)) {
    throw new UserError('A Minecraft name is 3 to 16 characters: letters, numbers and _ only.')
  }
}

function checkPassword (password, name) {
  if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
    throw new UserError(`The password needs at least ${PASSWORD_MIN} characters.`)
  }
  if (password.length > PASSWORD_MAX) throw new UserError(`The password can have at most ${PASSWORD_MAX} characters.`)
  if (name && password.toLowerCase() === String(name).toLowerCase()) {
    throw new UserError('The password must not be the same as the Minecraft name.')
  }
}

async function hashPassword (password) {
  const salt = crypto.randomBytes(16)
  const key = await scrypt(password, salt, SCRYPT.keylen, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p })
  return ['scrypt', SCRYPT.N, SCRYPT.r, SCRYPT.p, salt.toString('base64'), key.toString('base64')].join('$')
}

let dummyHash = null
async function verifyPassword (password, stored) {
  // Unknown names and accounts without a password still cost one scrypt run, so the answer
  // time does not reveal which names exist.
  if (typeof stored !== 'string') {
    if (!dummyHash) dummyHash = await hashPassword(crypto.randomBytes(16).toString('hex'))
    await verifyPassword(String(password), dummyHash)
    return false
  }
  const [kind, N, r, p, salt, key] = stored.split('$')
  if (kind !== 'scrypt' || !salt || !key) return false
  const expected = Buffer.from(key, 'base64')
  const actual = await scrypt(String(password), Buffer.from(salt, 'base64'), expected.length, { N: Number(N), r: Number(r), p: Number(p) })
  return crypto.timingSafeEqual(actual, expected)
}

// A readable temporary password, e.g. "k7pm-3xqa-9vtd" (60 random bits).
function temporaryPassword () {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'
  const groups = []
  for (let g = 0; g < 3; g++) {
    let s = ''
    for (let i = 0; i < 4; i++) s += alphabet[crypto.randomInt(alphabet.length)]
    groups.push(s)
  }
  return groups.join('-')
}

function normalise (r) {
  if (!r || typeof r.name !== 'string' || !NAME_RE.test(r.name)) return null
  return {
    name: r.name,
    status: r.status === 'pending' ? 'pending' : 'approved', // version 1 records were all approved
    admin: r.admin === true,
    passwordHash: typeof r.passwordHash === 'string' ? r.passwordHash : null,
    session: Number.isInteger(r.session) ? r.session : 0,
    created: typeof r.created === 'string' ? r.created : new Date().toISOString(),
    ...(r.approved ? { approved: r.approved } : {}),
    ...(r.approvedBy ? { approvedBy: r.approvedBy } : {})
  }
}

class Store {
  constructor (dataDir) {
    this.file = path.join(dataDir, 'players.json')
    this.players = new Map() // lower-case name -> record
    this.mtimeMs = -1
    this.reload()
  }

  // Re-reads the file if it changed on disk (the "sg" admin command writes it from another process).
  reload () {
    let stat
    try {
      stat = fs.statSync(this.file)
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
      if (this.mtimeMs !== 0) this.setPlayers([])
      this.mtimeMs = 0
      return false
    }
    if (stat.mtimeMs === this.mtimeMs) return false
    const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'))
    this.setPlayers(Array.isArray(parsed.players) ? parsed.players : [])
    this.mtimeMs = stat.mtimeMs
    return true
  }

  setPlayers (records) {
    this.players = new Map()
    for (const raw of records) {
      const r = normalise(raw)
      if (r && !this.players.has(r.name.toLowerCase())) this.players.set(r.name.toLowerCase(), r)
    }
  }

  save () {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const records = this.list()
    const tmp = `${this.file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ version: 2, players: records }, null, 2) + '\n', { mode: 0o600 })
    fs.renameSync(tmp, this.file)
    this.mtimeMs = fs.statSync(this.file).mtimeMs
  }

  get (name) {
    return this.players.get(String(name).toLowerCase()) || null
  }

  list () {
    return [...this.players.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  hasAdmin () {
    return this.list().some(p => p.admin && p.status === 'approved' && p.passwordHash)
  }

  checkCanRegister (name) {
    this.reload()
    if (this.get(name)) throw new UserError('That name is already taken. If it is yours, ask the admin.')
    if (this.list().filter(p => p.status === 'pending').length >= MAX_PENDING) {
      throw new UserError('Too many requests are waiting already. Ask the admin.')
    }
  }

  // A new player asks for access on the website.
  async register (name, password) {
    checkName(name)
    checkPassword(password, name)
    this.checkCanRegister(name) // before the (slow) hashing
    const passwordHash = await hashPassword(password)
    this.checkCanRegister(name) // again: someone may have taken the name meanwhile
    const record = { name, status: 'pending', admin: false, passwordHash, session: 0, created: new Date().toISOString() }
    this.players.set(name.toLowerCase(), record)
    this.save()
    return record
  }

  // The admin creates an account directly (approved), e.g. their own.
  async create (name, password, { admin = false } = {}) {
    checkName(name)
    checkPassword(password, name)
    const passwordHash = await hashPassword(password)
    this.reload()
    if (this.get(name)) throw new UserError(`${this.get(name).name} already has an account.`)
    const now = new Date().toISOString()
    const record = { name, status: 'approved', admin, passwordHash, session: 0, created: now, approved: now }
    this.players.set(name.toLowerCase(), record)
    this.save()
    return record
  }

  approve (name, by) {
    this.reload()
    const record = this.get(name)
    if (!record) throw new UserError(`${name} has no account.`)
    if (record.status === 'approved') return record
    record.status = 'approved'
    record.approved = new Date().toISOString()
    if (by) record.approvedBy = by
    this.save()
    return record
  }

  remove (name) {
    this.reload()
    const record = this.get(name)
    if (!record) throw new UserError(`${name} has no account.`)
    this.players.delete(record.name.toLowerCase())
    this.save()
    return record
  }

  async setPassword (name, password) {
    this.reload()
    const record = this.get(name)
    if (!record) throw new UserError(`${name} has no account.`)
    checkPassword(password, record.name)
    const passwordHash = await hashPassword(password)
    this.reload()
    const current = this.get(name)
    if (!current) throw new UserError(`${name} has no account.`)
    current.passwordHash = passwordHash
    current.session += 1 // signs out everywhere and stops old game tickets
    this.save()
    return current
  }

  setAdmin (name, admin) {
    this.reload()
    const record = this.get(name)
    if (!record) throw new UserError(`${name} has no account.`)
    record.admin = admin
    if (admin && record.status !== 'approved') {
      record.status = 'approved'
      record.approved = new Date().toISOString()
    }
    this.save()
    return record
  }

  // Returns { player } when the name and password are right, otherwise { error }.
  async checkLogin (name, password) {
    this.reload()
    const record = typeof name === 'string' ? this.get(name.trim()) : null
    const ok = await verifyPassword(password, record ? record.passwordHash : null)
    if (!record || !ok) return { error: 'wrong' }
    if (record.status !== 'approved') return { error: 'pending', player: record }
    return { player: record }
  }
}

module.exports = {
  MAX_PENDING,
  NAME_RE,
  PASSWORD_MIN,
  Store,
  UserError,
  checkName,
  checkPassword,
  hashPassword,
  temporaryPassword,
  verifyPassword
}
