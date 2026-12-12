'use strict'
// Minimal Source RCON client, used by the admin command to update the server's whitelist.

const net = require('node:net')

const TYPE_AUTH = 3
const TYPE_COMMAND = 2

function packet (id, type, body) {
  const payload = Buffer.from(body, 'utf8')
  const buf = Buffer.alloc(14 + payload.length)
  buf.writeInt32LE(10 + payload.length, 0)
  buf.writeInt32LE(id, 4)
  buf.writeInt32LE(type, 8)
  payload.copy(buf, 12)
  return buf // ends with two zero bytes
}

function rcon ({ host, port, password }, commands, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (!password) return reject(new Error('No RCON password is configured.'))
    const socket = net.connect({ host, port })
    const replies = []
    let buffer = Buffer.alloc(0)
    let step = 0 // 0 = waiting for auth, then one step per command
    const timer = setTimeout(() => finish(new Error(`RCON timed out (${host}:${port}).`)), timeoutMs)

    function finish (err, value) {
      clearTimeout(timer)
      socket.destroy()
      if (err) reject(err)
      else resolve(value)
    }

    socket.on('connect', () => socket.write(packet(1, TYPE_AUTH, password)))
    socket.on('error', err => finish(new Error(`Cannot reach the Minecraft server over RCON (${err.code || err.message}).`)))
    socket.on('data', chunk => {
      buffer = Buffer.concat([buffer, chunk])
      while (buffer.length >= 4) {
        const len = buffer.readInt32LE(0)
        if (len < 10 || len > 1 << 20) return finish(new Error('Bad RCON reply.'))
        if (buffer.length < 4 + len) return
        const id = buffer.readInt32LE(4)
        const type = buffer.readInt32LE(8)
        const body = buffer.toString('utf8', 12, 4 + len - 2)
        buffer = buffer.subarray(4 + len)
        if (step === 0) {
          if (type !== 2) continue // some servers send an empty value packet first
          if (id === -1) return finish(new Error('RCON password was rejected.'))
          step = 1
        } else {
          replies.push(body)
          step++
        }
        if (step > commands.length) return finish(null, replies)
        socket.write(packet(step + 1, TYPE_COMMAND, commands[step - 1]))
      }
    })
  })
}

module.exports = { rcon }
