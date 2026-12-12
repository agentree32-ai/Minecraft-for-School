'use strict'
const test = require('node:test')
const assert = require('node:assert')
const mc = require('../src/mcproto')

function handshake (protocol, address, port, intent) {
  const portBuf = Buffer.alloc(2)
  portBuf.writeUInt16BE(port)
  return mc.frame(Buffer.concat([mc.writeVarInt(0), mc.writeVarInt(protocol), mc.writeString(address), portBuf, mc.writeVarInt(intent)]))
}

test('VarInt round trip, including negative and 5-byte values', () => {
  for (const v of [0, 1, 127, 128, 255, 25565, 2097151, 2147483647, -1, -2147483648]) {
    const enc = mc.writeVarInt(v)
    assert.deepStrictEqual(mc.readVarInt(enc, 0), { value: v, size: enc.length })
  }
  assert.strictEqual(mc.readVarInt(Buffer.from([0x80]), 0), null)
  assert.throws(() => mc.readVarInt(Buffer.from([0x80, 0x80, 0x80, 0x80, 0x80, 0x01]), 0), mc.ProtocolError)
})

test('parses a handshake frame and waits for more bytes when split', () => {
  const hs = handshake(769, 'play.example', 443, 2)
  assert.strictEqual(mc.readFrame(hs.subarray(0, 5)), null)
  const f = mc.readFrame(hs)
  assert.strictEqual(f.size, hs.length)
  assert.deepStrictEqual(mc.parseHandshake(f.frame), { protocol: 769, address: 'play.example', port: 443, intent: 2 })
})

test('rejects oversized frames and junk', () => {
  assert.throws(() => mc.readFrame(Buffer.concat([mc.writeVarInt(100000), Buffer.alloc(10)])), mc.ProtocolError)
  assert.throws(() => mc.parseHandshake(Buffer.from([0x05, 0x00])), mc.ProtocolError)
})

test('rewrites Login Start name and UUID (1.20.2+ layout)', () => {
  const typedUuid = Buffer.alloc(16, 0xab)
  const original = Buffer.concat([mc.writeVarInt(0), mc.writeString('Hacker'), typedUuid])
  const parsed = mc.parseLoginStart(original)
  assert.strictEqual(parsed.name, 'Hacker')
  const rewritten = mc.readFrame(mc.buildLoginStart('Alice_01', parsed.rest, 769)).frame
  const again = mc.parseLoginStart(rewritten)
  assert.strictEqual(again.name, 'Alice_01')
  assert.deepStrictEqual(again.rest, mc.offlineUuid('Alice_01'))
})

test('keeps the tail of older Login Start layouts', () => {
  const tail = Buffer.from([0x01, ...Buffer.alloc(16, 7)]) // 1.19.3-1.20.1: has-UUID flag + UUID
  const rewritten = mc.readFrame(mc.buildLoginStart('Bob', tail, 761)).frame
  assert.deepStrictEqual(mc.parseLoginStart(rewritten).rest, tail)
})

test('offline UUID matches the well-known value for Notch', () => {
  assert.strictEqual(mc.uuidToString(mc.offlineUuid('Notch')), 'b50ad385-829d-3141-a216-7e7d7539ba7f')
})

test('drops the empty packets the browser client sends by mistake, keeps every other frame', () => {
  const empty = Buffer.from([0x01, 0x00])
  const ack = Buffer.from([0x02, 0x00, 0x03]) // compressed Login Acknowledged: must stay
  const big = mc.frame(Buffer.alloc(300, 0x05)) // two-byte length prefix
  const status = Buffer.from([0x01, 0x05]) // one byte, but not 0x00: must stay
  const f = new mc.EmptyPacketFilter()
  assert.deepStrictEqual(f.push(Buffer.concat([empty, ack, empty, big, empty])), Buffer.concat([ack, big]))
  assert.strictEqual(f.dropped, 3)
  assert.deepStrictEqual(f.push(status), status)

  // frames split across chunks at every possible point come out whole and in order
  const stream = Buffer.concat([ack, empty, big, empty, status])
  for (let cut = 0; cut <= stream.length; cut++) {
    const g = new mc.EmptyPacketFilter()
    const out = Buffer.concat([g.push(stream.subarray(0, cut)), g.push(stream.subarray(cut))])
    assert.deepStrictEqual(out, Buffer.concat([ack, big, status]), `cut at ${cut}`)
    assert.strictEqual(g.dropped, 2)
  }

  // the library really does produce 01 00 for a packet sent in the wrong phase (see relay.test.js);
  // a broken length is refused rather than passed on
  assert.throws(() => new mc.EmptyPacketFilter().push(Buffer.from([0xff, 0xff, 0xff, 0xff])), mc.ProtocolError)
  assert.throws(() => new mc.EmptyPacketFilter().push(mc.writeVarInt(3_000_000)), mc.ProtocolError)
})
