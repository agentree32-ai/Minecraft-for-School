'use strict'
// Signed sign-in cookies.

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { Sessions } = require('../src/session')
const { Store } = require('../src/store')

test('sign-in cookies: signed, tied to the session counter, and they expire', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-session-'))
  test.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const store = new Store(dir)
  await store.create('Steve_1', 'steve-password')
  const sessions = new Sessions(dir, 60_000)

  const keyFile = path.join(dir, 'session.key')
  assert.strictEqual(fs.statSync(keyFile).mode & 0o777, 0o600)
  assert.deepStrictEqual(new Sessions(dir, 60_000).key, sessions.key, 'the key survives a restart')

  const token = sessions.issue(store.get('Steve_1'))
  assert.match(token, /^Steve_1\.\d+\.0\.[\w-]{43}$/)
  assert.strictEqual(sessions.check(token, store).name, 'Steve_1')

  for (const bad of [undefined, '', 'x', token + 'x', token.replace('Steve_1', 'Alex_22'), token.replace('.0.', '.1.'), 'a.b.c.d']) {
    assert.strictEqual(sessions.check(bad, store), null, String(bad))
  }

  // too old
  const old = `Steve_1.${Math.floor(Date.now() / 1000) - 120}.0`
  assert.strictEqual(sessions.check(`${old}.${sessions.sign(old)}`, store), null)

  // another key (another server) does not accept it
  const otherDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-session-'))
  test.after(() => fs.rmSync(otherDir, { recursive: true, force: true }))
  assert.strictEqual(new Sessions(otherDir, 60_000).check(token, store), null)

  // a new password or removal ends it
  await store.setPassword('Steve_1', 'steve-new-password')
  assert.strictEqual(sessions.check(token, store), null)
  const fresh = sessions.issue(store.get('Steve_1'))
  assert.strictEqual(sessions.check(fresh, store).name, 'Steve_1')
  store.remove('Steve_1')
  assert.strictEqual(sessions.check(fresh, store), null)
})
