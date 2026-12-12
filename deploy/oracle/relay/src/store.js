'use strict'
// The list of invited players, kept in one small JSON file.
// Only a SHA-256 hash of each invite code is stored, never the code itself.

const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const NAME_RE = /^[A-Za-z0-9_]{3,16}$/

function hashCode (code) {
  return crypto.createHash('sha256').update(String(code), 'utf8').digest('hex')
}

function newCode () {
  return crypto.randomBytes(18).toString('base64url') // 24 characters, 144 bits
}

class Store {
  constructor (dataDir) {
    this.file = path.join(dataDir, 'players.json')
    this.players = new Map() // lower-case name -> record
    this.byHash = new Map() // code hash -> record
    this.mtimeMs = -1
    this.reload()
  }

  // Re-reads the file if it changed on disk (the admin command writes it from another process).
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
    this.byHash = new Map()
    for (const r of records) {
      if (!r || !NAME_RE.test(r.name) || typeof r.codeHash !== 'string') continue
      this.players.set(r.name.toLowerCase(), r)
      this.byHash.set(r.codeHash, r)
    }
  }

  save () {
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    const records = [...this.players.values()].sort((a, b) => a.name.localeCompare(b.name))
    const tmp = `${this.file}.${process.pid}.tmp`
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, players: records }, null, 2) + '\n', { mode: 0o600 })
    fs.renameSync(tmp, this.file)
    this.mtimeMs = fs.statSync(this.file).mtimeMs
    this.setPlayers(records)
  }

  findByCode (code) {
    if (typeof code !== 'string' || code.length < 16 || code.length > 64) return null
    return this.byHash.get(hashCode(code)) || null
  }

  get (name) {
    return this.players.get(String(name).toLowerCase()) || null
  }

  list () {
    return [...this.players.values()].sort((a, b) => a.name.localeCompare(b.name))
  }

  add (name) {
    if (!NAME_RE.test(name)) throw new Error('A Minecraft name is 3-16 characters: letters, numbers and _ only.')
    if (this.get(name)) throw new Error(`${this.get(name).name} is already on the list. Use "reset" for a new link.`)
    const code = newCode()
    this.players.set(name.toLowerCase(), { name, codeHash: hashCode(code), created: new Date().toISOString() })
    this.save()
    return code
  }

  reset (name) {
    const record = this.get(name)
    if (!record) throw new Error(`${name} is not on the list.`)
    const code = newCode()
    record.codeHash = hashCode(code)
    record.reset = new Date().toISOString()
    this.save()
    return code
  }

  remove (name) {
    const record = this.get(name)
    if (!record) throw new Error(`${name} is not on the list.`)
    this.players.delete(name.toLowerCase())
    this.save()
    return record
  }
}

module.exports = { NAME_RE, Store, hashCode, newCode }
