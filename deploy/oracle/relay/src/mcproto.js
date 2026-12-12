'use strict'
// Just enough of the Minecraft Java protocol to read the first two packets a client sends
// (Handshake and Login Start) and to rewrite the player name. After that only frame lengths
// are read, to drop the empty packets the browser client sends by mistake (EmptyPacketFilter).
// These two packets are always sent before compression and encryption are switched on, so they
// can be read as plain length-prefixed frames.

const crypto = require('node:crypto')

const MAX_FRAME = 2048 // Handshake and Login Start are tiny; anything bigger is not a real client

// Returns { value, size } or null when more bytes are needed.
function readVarInt (buf, offset = 0) {
  let value = 0
  let shift = 0
  let pos = offset
  for (;;) {
    if (pos >= buf.length) return null
    const byte = buf[pos++]
    value |= (byte & 0x7f) << shift
    if ((byte & 0x80) === 0) break
    shift += 7
    if (shift >= 35) throw new ProtocolError('VarInt is too long')
  }
  return { value: value | 0, size: pos - offset }
}

function writeVarInt (value) {
  const bytes = []
  let v = value >>> 0
  do {
    let byte = v & 0x7f
    v >>>= 7
    if (v !== 0) byte |= 0x80
    bytes.push(byte)
  } while (v !== 0)
  return Buffer.from(bytes)
}

function readString (buf, offset, maxChars) {
  const len = readVarInt(buf, offset)
  if (!len) throw new ProtocolError('String length is truncated')
  if (len.value < 0 || len.value > maxChars * 3) throw new ProtocolError('String is too long')
  const start = offset + len.size
  const end = start + len.value
  if (end > buf.length) throw new ProtocolError('String is truncated')
  const value = buf.toString('utf8', start, end)
  if ([...value].length > maxChars) throw new ProtocolError('String has too many characters')
  return { value, size: len.size + len.value }
}

function writeString (str) {
  const bytes = Buffer.from(str, 'utf8')
  return Buffer.concat([writeVarInt(bytes.length), bytes])
}

// Reads one length-prefixed frame from the start of buf.
// Returns { frame, size } (size includes the length prefix) or null when incomplete.
function readFrame (buf) {
  const len = readVarInt(buf, 0)
  if (!len) {
    if (buf.length >= 3) throw new ProtocolError('Frame length is invalid')
    return null
  }
  if (len.value < 1 || len.value > MAX_FRAME) throw new ProtocolError('Frame length is out of range')
  const total = len.size + len.value
  if (buf.length < total) return null
  return { frame: buf.subarray(len.size, total), size: total }
}

function frame (body) {
  return Buffer.concat([writeVarInt(body.length), body])
}

const INTENT = { STATUS: 1, LOGIN: 2, TRANSFER: 3 }

function parseHandshake (body) {
  let o = 0
  const id = readVarInt(body, o)
  if (!id || id.value !== 0x00) throw new ProtocolError('First packet is not a handshake')
  o += id.size
  const protocol = readVarInt(body, o)
  if (!protocol) throw new ProtocolError('Handshake is truncated')
  o += protocol.size
  const address = readString(body, o, 255)
  o += address.size
  if (o + 2 > body.length) throw new ProtocolError('Handshake is truncated')
  const port = body.readUInt16BE(o)
  o += 2
  const intent = readVarInt(body, o)
  if (!intent) throw new ProtocolError('Handshake is truncated')
  o += intent.size
  if (o !== body.length) throw new ProtocolError('Handshake has extra bytes')
  return { protocol: protocol.value, address: address.value, port, intent: intent.value }
}

function parseLoginStart (body) {
  let o = 0
  const id = readVarInt(body, o)
  if (!id || id.value !== 0x00) throw new ProtocolError('Second packet is not Login Start')
  o += id.size
  const name = readString(body, o, 16)
  o += name.size
  return { name: name.value, rest: body.subarray(o) }
}

// The UUID an offline-mode server gives a player: a version-3 (MD5) UUID of "OfflinePlayer:<name>".
function offlineUuid (name) {
  const md5 = crypto.createHash('md5').update('OfflinePlayer:' + name, 'utf8').digest()
  md5[6] = (md5[6] & 0x0f) | 0x30
  md5[8] = (md5[8] & 0x3f) | 0x80
  return md5
}

function uuidToString (buf) {
  const h = buf.toString('hex')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

// 1.20.2 (protocol 764) and later send exactly: name, then a 16-byte UUID.
const PROTOCOL_LOGIN_NAME_UUID = 764

// Builds a Login Start frame that carries `name` instead of whatever the client typed.
function buildLoginStart (name, rest, protocol) {
  let tail = rest
  if (protocol >= PROTOCOL_LOGIN_NAME_UUID && rest.length === 16) tail = offlineUuid(name)
  return frame(Buffer.concat([writeVarInt(0x00), writeString(name), tail]))
}

// The largest frame the game itself allows (a 3-byte length).
const MAX_GAME_FRAME = 2097151

// Removes the empty packets the browser client sometimes sends, and passes everything else on
// with frame boundaries unchanged.
//
// Why: the client's protocol library turns a packet it cannot send in the current phase (for
// example a settings packet while the login is still running) into a frame holding one 0x00 byte.
// No real packet looks like that once a player is logging in: uncompressed it would be packet 0
// with nothing in it, and compressed it would be a frame without a packet. ViaProxy cannot read
// it and disconnects the player ("IndexOutOfBoundsException ... C2SLoginHelloPacket").
//
// This only reads frame lengths, which is possible because these connections are never encrypted
// (the server runs in offline mode). Do not use it on status connections: there, 01 00 is the
// real status request.
class EmptyPacketFilter {
  constructor () {
    this.rest = Buffer.alloc(0) // start of a frame that has not fully arrived yet
    this.dropped = 0
  }

  // Returns the complete frames in rest + chunk, minus empty ones, as one Buffer (may be empty).
  push (chunk) {
    const data = this.rest.length ? Buffer.concat([this.rest, chunk]) : chunk
    const keep = []
    let pos = 0 // start of the next frame to look at
    let from = 0 // start of the bytes not yet put into `keep`
    for (;;) {
      const len = readVarInt(data, pos)
      if (!len) {
        if (data.length - pos >= 3) throw new ProtocolError('Frame length is invalid')
        break
      }
      if (len.value < 0 || len.value > MAX_GAME_FRAME) throw new ProtocolError('Frame length is out of range')
      const end = pos + len.size + len.value
      if (end > data.length) break
      if (len.value === 1 && data[pos + len.size] === 0x00) {
        if (pos > from) keep.push(data.subarray(from, pos))
        from = end
        this.dropped++
      }
      pos = end
    }
    if (pos > from) keep.push(data.subarray(from, pos))
    this.rest = Buffer.from(data.subarray(pos)) // a copy, so the big chunk can be freed
    return keep.length === 1 ? keep[0] : Buffer.concat(keep)
  }
}

class ProtocolError extends Error {}

module.exports = {
  EmptyPacketFilter,
  INTENT,
  MAX_FRAME,
  PROTOCOL_LOGIN_NAME_UUID,
  ProtocolError,
  buildLoginStart,
  frame,
  offlineUuid,
  parseHandshake,
  parseLoginStart,
  readFrame,
  readString,
  readVarInt,
  uuidToString,
  writeString,
  writeVarInt
}
