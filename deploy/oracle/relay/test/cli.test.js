'use strict'
// The "sg" admin command (src/cli.js), run as a separate process like "docker compose exec relay sg ...".

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { Store } = require('../src/store')

const CLI = path.join(__dirname, '..', 'src', 'cli.js')
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cli-'))
const mcDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sg-cli-mc-'))
test.after(() => {
  fs.rmSync(dataDir, { recursive: true, force: true })
  fs.rmSync(mcDataDir, { recursive: true, force: true })
})

function sg (args, input = '') {
  const env = { ...process.env, DATA_DIR: dataDir, MC_DATA_DIR: mcDataDir, SITE_URL: 'https://203.0.113.10' }
  delete env.RCON_PASSWORD
  delete env.RCON_PASSWORD_FILE
  const r = spawnSync(process.execPath, [CLI, ...args], { input, env, encoding: 'utf8', timeout: 20_000 })
  return { code: r.status, out: r.stdout + r.stderr }
}

const whitelisted = () => JSON.parse(fs.readFileSync(path.join(mcDataDir, 'whitelist.json'), 'utf8')).map(e => e.name)

test('sg admin creates the admin account (password typed twice) and whitelists it', async () => {
  assert.strictEqual(sg(['has-admin']).code, 1)

  const different = sg(['admin'], 'Boss_1\nboss-password\nother-password\n')
  assert.strictEqual(different.code, 1)
  assert.match(different.out, /different/)
  const short = sg(['admin', 'Boss_1'], 'short\nshort\n')
  assert.strictEqual(short.code, 1)
  assert.match(short.out, /at least 8/)
  assert.strictEqual(new Store(dataDir).list().length, 0)

  const ok = sg(['admin'], 'Boss_1\nboss-password\nboss-password\n')
  assert.strictEqual(ok.code, 0, ok.out)
  assert.match(ok.out, /Made the admin account Boss_1/)
  assert.match(ok.out, /https:\/\/203\.0\.113\.10\/admin/)
  assert.ok(!ok.out.includes('boss-password'))
  assert.strictEqual(sg(['has-admin']).code, 0)
  assert.ok(whitelisted().includes('Boss_1'))
  const boss = await new Store(dataDir).checkLogin('Boss_1', 'boss-password')
  assert.strictEqual(boss.player.admin, true)

  // running it again with the same name sets a new password (and signs out everywhere)
  const again = sg(['admin', 'boss_1'], 'boss-password-2\nboss-password-2\n')
  assert.strictEqual(again.code, 0, again.out)
  const store = new Store(dataDir)
  assert.ok((await store.checkLogin('Boss_1', 'boss-password-2')).player)
  assert.strictEqual(store.get('Boss_1').session, 1)
})

test('sg add, approve, password, list and remove', async () => {
  const add = sg(['add', 'Kid_1'])
  assert.strictEqual(add.code, 0, add.out)
  const temp = add.out.match(/Temporary password for Kid_1: {2}([a-z2-9-]{14})/)[1]
  assert.ok((await new Store(dataDir).checkLogin('Kid_1', temp)).player)
  assert.ok(whitelisted().includes('Kid_1'))
  assert.match(sg(['add', 'kid_1']).out, /already has an account/)

  await new Store(dataDir).register('Asker_2', 'asker-password')
  assert.match(sg(['add', 'Asker_2']).out, /sg approve Asker_2/)
  let list = sg(['list']).out
  assert.match(list, /Players \(2\):/)
  assert.match(list, /Waiting for approval \(1\):\n {2}Asker_2/)
  assert.strictEqual(sg(['approve', 'asker_2']).code, 0)
  assert.ok(whitelisted().includes('Asker_2'))
  list = sg(['list']).out
  assert.match(list, /Players \(3\):/)
  assert.match(list, /Waiting for approval \(0\):/)

  const reset = sg(['password', 'Kid_1'])
  const temp2 = reset.out.match(/New temporary password for Kid_1: {2}([a-z2-9-]{14})/)[1]
  assert.deepStrictEqual(await new Store(dataDir).checkLogin('Kid_1', temp), { error: 'wrong' })
  assert.ok((await new Store(dataDir).checkLogin('Kid_1', temp2)).player)

  const removed = sg(['remove', 'Kid_1'])
  assert.strictEqual(removed.code, 0, removed.out)
  assert.match(removed.out, /removed 1 whitelist entry/)
  assert.match(removed.out, /could not be reached/) // no Minecraft server in this test
  assert.ok(!whitelisted().includes('Kid_1'))
  assert.strictEqual(new Store(dataDir).get('Kid_1'), null)

  assert.strictEqual(sg(['remove', 'Kid_1']).code, 1)
  assert.strictEqual(sg(['approve']).code, 1)
  assert.strictEqual(sg(['add', 'bad name']).code, 1)
})

test('sg without a known command shows the help; unknown commands fail', () => {
  const help = sg([])
  assert.strictEqual(help.code, 0)
  assert.match(help.out, /sg admin \[Name\]/)
  assert.strictEqual(sg(['frobnicate']).code, 1)
  assert.match(sg(['online']).out, /Could not reach the Minecraft server/)
})
