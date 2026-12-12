'use strict'
// Player accounts: passwords, requests, approval, sign-out everywhere, and the conversion of
// players.json files written by the old invite-link version.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Store, UserError, checkPassword, hashPassword, temporaryPassword, verifyPassword } = require('../src/store')

function tempDir () {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-store-'))
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  return dir
}

test('passwords are stored as scrypt hashes and checked correctly', async () => {
  const hash = await hashPassword('correct horse')
  assert.match(hash, /^scrypt\$16384\$8\$1\$[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+$/)
  assert.ok(!hash.includes('correct horse'))
  assert.notStrictEqual(hash, await hashPassword('correct horse')) // random salt
  assert.strictEqual(await verifyPassword('correct horse', hash), true)
  assert.strictEqual(await verifyPassword('correct horsE', hash), false)
  assert.strictEqual(await verifyPassword('anything', null), false)
  assert.strictEqual(await verifyPassword('anything', 'garbage'), false)
})

test('password rules', () => {
  assert.throws(() => checkPassword('short', 'Steve'), /at least 8/)
  assert.throws(() => checkPassword('x'.repeat(129), 'Steve'), /at most 128/)
  assert.throws(() => checkPassword('Steve_123', 'steve_123'), /not be the same/)
  assert.throws(() => checkPassword(undefined, 'Steve'), UserError)
  checkPassword('long enough', 'Steve')
  assert.match(temporaryPassword(), /^[a-z2-9]{4}-[a-z2-9]{4}-[a-z2-9]{4}$/)
})

test('requests wait for approval; names are unique without regard to capitals', async () => {
  const dir = tempDir()
  const store = new Store(dir)
  await store.register('Steve_1', 'steve-password')
  assert.strictEqual(store.get('steve_1').status, 'pending')
  await assert.rejects(store.register('STEVE_1', 'other-password'), /already taken/)
  await assert.rejects(store.register('has space', 'other-password'), /3 to 16 characters/)

  const pending = await store.checkLogin('steve_1', 'steve-password')
  assert.strictEqual(pending.error, 'pending')
  assert.deepStrictEqual(await store.checkLogin('Steve_1', 'wrong-password'), { error: 'wrong' })
  assert.deepStrictEqual(await store.checkLogin('Nobody', 'steve-password'), { error: 'wrong' })

  store.approve('STEVE_1', 'Admin_1')
  const ok = await store.checkLogin(' Steve_1 ', 'steve-password')
  assert.strictEqual(ok.player.name, 'Steve_1')
  assert.strictEqual(ok.player.approvedBy, 'Admin_1')

  // another process (the "sg" command) sees the same data
  const other = new Store(dir)
  assert.strictEqual(other.get('Steve_1').status, 'approved')
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'players.json'), 'utf8'))
  assert.strictEqual(saved.version, 2)
  assert.ok(!JSON.stringify(saved).includes('steve-password'))
  assert.strictEqual(fs.statSync(path.join(dir, 'players.json')).mode & 0o777, 0o600)
})

test('a new password signs out everywhere (session counter)', async () => {
  const store = new Store(tempDir())
  await store.create('Alex_2', 'alex-password')
  assert.strictEqual(store.get('Alex_2').session, 0)
  await store.setPassword('alex_2', 'alex-new-password')
  assert.strictEqual(store.get('Alex_2').session, 1)
  assert.deepStrictEqual(await store.checkLogin('Alex_2', 'alex-password'), { error: 'wrong' })
  assert.ok((await store.checkLogin('Alex_2', 'alex-new-password')).player)
})

test('admins: hasAdmin needs an approved admin with a password', async () => {
  const store = new Store(tempDir())
  assert.strictEqual(store.hasAdmin(), false)
  await store.register('Teacher_1', 'teacher-password')
  store.setAdmin('Teacher_1', true) // also approves
  assert.strictEqual(store.get('Teacher_1').status, 'approved')
  assert.strictEqual(store.hasAdmin(), true)
  store.remove('Teacher_1')
  assert.strictEqual(store.hasAdmin(), false)
})

test('players.json from the invite-link version is converted: players stay approved, without a password', async () => {
  const dir = tempDir()
  fs.writeFileSync(path.join(dir, 'players.json'), JSON.stringify({
    version: 1,
    players: [
      { name: 'Old_Player', code: 'a'.repeat(24), created: '2026-12-01T10:00:00.000Z' },
      { name: 'old_player', code: 'b'.repeat(24), created: '2026-12-02T10:00:00.000Z' },
      { name: 'bad name', code: 'c'.repeat(24) }
    ]
  }))
  const store = new Store(dir)
  assert.deepStrictEqual(store.list().map(p => p.name), ['Old_Player'])
  const old = store.get('old_player')
  assert.strictEqual(old.status, 'approved')
  assert.strictEqual(old.passwordHash, null)
  assert.strictEqual(old.admin, false)
  assert.deepStrictEqual(await store.checkLogin('Old_Player', ''), { error: 'wrong' })
  assert.strictEqual(store.hasAdmin(), false)

  // "sg admin" with that name makes it the admin account
  await store.setPassword('Old_Player', 'old-player-password')
  store.setAdmin('Old_Player', true)
  assert.ok((await store.checkLogin('Old_Player', 'old-player-password')).player.admin)
  const saved = fs.readFileSync(path.join(dir, 'players.json'), 'utf8')
  assert.ok(!saved.includes('aaaaaaaa'), 'old invite codes are dropped')
})
