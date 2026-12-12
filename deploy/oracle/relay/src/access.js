'use strict'
// Gives or takes away access on the Minecraft server: the whitelist file plus console (RCON)
// commands. Used by the admin page and by the "sg" command.

const fs = require('node:fs')
const path = require('node:path')
const { rcon } = require('./rcon')
const whitelist = require('./whitelist')
const { NAME_RE } = require('./store')

async function serverCommands (config, commands) {
  try {
    return { ok: true, replies: await rcon(config.rcon, commands) }
  } catch (err) {
    return { ok: false, replies: [], error: err.message }
  }
}

// Whitelists players (with the right offline UUIDs) and tells the server to reload the list.
// Returns { written, reloaded, entries, error }.
async function grant (config, names) {
  if (!config.mcDataDir) return { written: false, reloaded: false, entries: [], error: 'MC_DATA_DIR is not set' }
  let entries
  try {
    entries = names.map(name => whitelist.add(config.mcDataDir, name))
  } catch (err) {
    return { written: false, reloaded: false, entries: [], error: err.message }
  }
  const result = await serverCommands(config, ['whitelist reload'])
  return { written: true, reloaded: result.ok, entries, error: result.error }
}

// Takes a player off the whitelist and kicks them if they are online.
async function revoke (config, name) {
  if (!NAME_RE.test(name)) throw new Error('bad name')
  let removed = 0
  let written = true
  let error
  if (config.mcDataDir) {
    try {
      removed = whitelist.remove(config.mcDataDir, name)
    } catch (err) {
      written = false
      error = err.message
    }
  }
  const result = await serverCommands(config, ['whitelist reload', `kick ${name} Removed by the admin`])
  return { written, removed, reloaded: result.ok, error: error || result.error }
}

// A short note for the admin when a change could not be applied completely, else ''.
function warning (result) {
  if (result.written === false) return `The whitelist could not be changed (${result.error}). Run "sg fix-whitelist" on the server.`
  if (!result.reloaded) return 'The Minecraft server could not be reached just now, so this takes effect when it next starts.'
  return ''
}

// Names of the players online now, or null if the server can't be reached.
async function online (config) {
  const result = await serverCommands(config, ['list'])
  if (!result.ok) return null
  // "There are 2 of a max of 20 players online: Alice_01, Bob"
  const text = result.replies[0] || ''
  const colon = text.indexOf(':')
  if (colon < 0) return []
  return text.slice(colon + 1).split(',').map(s => s.trim()).filter(s => NAME_RE.test(s))
}

// Lower-case names of the server operators (from ops.json).
function operators (config) {
  if (!config.mcDataDir) return new Set()
  try {
    const list = JSON.parse(fs.readFileSync(path.join(config.mcDataDir, 'ops.json'), 'utf8'))
    return new Set((Array.isArray(list) ? list : []).map(e => String(e && e.name).toLowerCase()))
  } catch {
    return new Set()
  }
}

module.exports = { grant, online, operators, revoke, serverCommands, warning }
