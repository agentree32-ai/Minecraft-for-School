'use strict'
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const whitelist = require('../src/whitelist')

test('adds case-preserving offline UUIDs and replaces a wrong lower-case entry', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-wl-'))
  // what "whitelist add Notch" writes on an offline 26.4 server: the lower-case name's UUID
  fs.writeFileSync(path.join(dir, 'whitelist.json'), JSON.stringify([{ uuid: '42653081-a90e-3475-b3d6-3550cdb43f8e', name: 'notch' }, { uuid: '00000000-0000-3000-8000-000000000001', name: 'Other' }]))
  whitelist.add(dir, 'Notch')
  const entries = whitelist.read(dir)
  assert.deepStrictEqual(entries.find(e => e.name === 'Notch'), { uuid: 'b50ad385-829d-3141-a216-7e7d7539ba7f', name: 'Notch' })
  assert.strictEqual(entries.filter(e => e.name.toLowerCase() === 'notch').length, 1)
  assert.ok(entries.find(e => e.name === 'Other'))
  assert.strictEqual(whitelist.remove(dir, 'NOTCH'), 1)
  assert.deepStrictEqual(whitelist.read(dir).map(e => e.name), ['Other'])
  fs.rmSync(dir, { recursive: true, force: true })
})

test('creates the file when it does not exist yet', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-wl-'))
  whitelist.add(dir, 'Alice_01')
  assert.strictEqual(whitelist.read(dir).length, 1)
  fs.rmSync(dir, { recursive: true, force: true })
})
