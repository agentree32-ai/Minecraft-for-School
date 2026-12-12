'use strict'
// Edits the Minecraft server's whitelist.json directly.
//
// Why not just "whitelist add <name>" over RCON? On an offline-mode 26.4 server that command
// looks the name up in lower case and stores the offline UUID of the lower-case name, but a
// player who logs in as "Steve" gets the offline UUID of "Steve". The whitelist compares UUIDs,
// so anyone with a capital letter in their name would be refused. Writing the entry ourselves
// with the right UUID and then running "whitelist reload" avoids that.

const fs = require('node:fs')
const path = require('node:path')
const { offlineUuid, uuidToString } = require('./mcproto')

function file (mcDataDir) {
  return path.join(mcDataDir, 'whitelist.json')
}

function read (mcDataDir) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file(mcDataDir), 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch (err) {
    if (err.code === 'ENOENT') return []
    throw new Error(`Cannot read ${file(mcDataDir)}: ${err.message}`)
  }
}

function write (mcDataDir, entries) {
  // Written in place (not renamed) so the file keeps its owner and any bind mount stays valid.
  fs.writeFileSync(file(mcDataDir), JSON.stringify(entries, null, 2) + '\n')
}

function sameName (a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase()
}

function entryFor (name) {
  return { uuid: uuidToString(offlineUuid(name)), name }
}

function add (mcDataDir, name) {
  const wanted = entryFor(name)
  const entries = read(mcDataDir).filter(e => !sameName(e.name, name) && e.uuid !== wanted.uuid)
  entries.push(wanted)
  write(mcDataDir, entries)
  return wanted
}

function remove (mcDataDir, name) {
  const uuid = uuidToString(offlineUuid(name))
  const before = read(mcDataDir)
  const after = before.filter(e => !sameName(e.name, name) && e.uuid !== uuid)
  write(mcDataDir, after)
  return before.length - after.length
}

module.exports = { add, entryFor, read, remove }
