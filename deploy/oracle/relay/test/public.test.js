'use strict'
// Runs the website's browser scripts (public/app.js and public/admin.js) against a small
// stand-in for the browser. This catches mistakes that only show up when a script runs, such as
// a missing semicolon that turns 'use strict' into a function call and leaves the page stuck
// on "Loading…".

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const PUBLIC = path.join(__dirname, '..', 'public')
const settle = () => new Promise(resolve => setTimeout(resolve, 20))
const submitEvent = () => ({ preventDefault () { this.prevented = true } })

function makeElement (tag, id) {
  return {
    tagName: tag.toUpperCase(),
    id,
    hidden: false,
    disabled: false,
    textContent: '',
    value: '',
    className: '',
    type: '',
    children: [],
    listeners: {},
    addEventListener (type, fn) { this.listeners[type] = fn },
    append (...nodes) { this.children.push(...nodes) },
    replaceChildren (...nodes) { this.children = nodes },
    focus () {}
  }
}

function textOf (node) {
  if (typeof node === 'string') return node
  return node.textContent + node.children.map(textOf).join('')
}

function findButton (node, label) {
  if (typeof node === 'string') return null
  if (node.tagName === 'BUTTON' && node.textContent === label) return node
  for (const child of node.children) {
    const found = findButton(child, label)
    if (found) return found
  }
  return null
}

// routes: url -> [status, body] or (body) => [status, body]
function fakeBrowser (routes, { confirmAnswer = true, hash = '' } = {}) {
  const elements = new Map()
  const element = id => {
    if (!elements.has(id)) elements.set(id, makeElement('div', id))
    return elements.get(id)
  }
  const calls = []
  const posts = []
  const context = {
    document: { getElementById: element, createElement: tag => makeElement(tag), hidden: false },
    history: { replaceState: (_s, _t, url) => calls.push(['replaceState', url]) },
    location: { hash, pathname: '/', assign: url => calls.push(['assign', url]), reload: () => calls.push(['reload']) },
    confirm: question => {
      calls.push(['confirm', question])
      return confirmAnswer
    },
    setInterval: () => 0,
    fetch: async (url, options = {}) => {
      const body = options.body ? JSON.parse(options.body) : undefined
      calls.push(['fetch', options.method || 'GET', url])
      if (options.method === 'POST') posts.push({ url, body, contentType: options.headers && options.headers['Content-Type'] })
      const route = routes[url]
      const [status, data] = !route ? [404, {}] : typeof route === 'function' ? route(body) : route
      return { ok: status < 400, status, json: async () => data }
    }
  }
  return { context, element, calls, posts }
}

async function run (file, browser) {
  const code = fs.readFileSync(path.join(PUBLIC, file), 'utf8')
  vm.runInNewContext(code, browser.context, { filename: file }) // throws if the script breaks at once
  await settle()
}

const visible = (b, ids) => ids.filter(id => !b.element(id).hidden)
const START_SECTIONS = ['loading', 'signed-out', 'register', 'requested', 'signed-in']

test('start page: not signed in shows the sign-in form; a wrong password shows the error', async () => {
  let loginStatus = 401
  const b = fakeBrowser({
    '/api/me': [401, { error: 'not signed in' }],
    '/api/login': () => [loginStatus, loginStatus === 200 ? { name: 'Alice_01' } : { error: 'Wrong name or password.' }]
  }, { hash: '#oldinvitecode' })
  await run('app.js', b)
  assert.deepStrictEqual(visible(b, START_SECTIONS), ['signed-out'])
  assert.deepStrictEqual(b.calls[0], ['replaceState', '/']) // old invite code removed from the address bar

  b.element('login-name').value = ' Alice_01 '
  b.element('login-password').value = 'alice-password'
  const event = submitEvent()
  await b.element('login-form').listeners.submit(event)
  assert.ok(event.prevented)
  assert.deepStrictEqual(b.posts.at(-1), { url: '/api/login', body: { name: 'Alice_01', password: 'alice-password' }, contentType: 'application/json' })
  assert.strictEqual(b.element('login-error').hidden, false)
  assert.strictEqual(b.element('login-error').textContent, 'Wrong name or password.')
  assert.strictEqual(b.element('login-button').disabled, false)

  loginStatus = 200
  await b.element('login-form').listeners.submit(submitEvent())
  assert.deepStrictEqual(b.calls.at(-1), ['reload'])
})

test('start page: request access', async () => {
  const b = fakeBrowser({
    '/api/me': [401, {}],
    '/api/register': body => [200, { name: body.name, pending: true }]
  })
  await run('app.js', b)
  b.element('login-name').value = 'New_Kid '
  b.element('show-register').listeners.click()
  assert.deepStrictEqual(visible(b, START_SECTIONS), ['register'])
  assert.strictEqual(b.element('register-name').value, 'New_Kid')

  b.element('register-password').value = 'kid-password'
  b.element('register-again').value = 'kid-passwort'
  await b.element('register-form').listeners.submit(submitEvent())
  assert.match(b.element('register-error').textContent, /different/)
  assert.strictEqual(b.posts.length, 0)

  b.element('register-again').value = 'kid-password'
  await b.element('register-form').listeners.submit(submitEvent())
  assert.deepStrictEqual(b.posts.at(-1).body, { name: 'New_Kid', password: 'kid-password' })
  assert.deepStrictEqual(visible(b, START_SECTIONS), ['requested'])
  assert.strictEqual(b.element('requested-name').textContent, 'New_Kid')
  assert.strictEqual(b.element('register-password').value, '')
  b.element('requested-to-login').listeners.click()
  assert.deepStrictEqual(visible(b, START_SECTIONS), ['signed-out'])
})

test('start page: signed in shows the name, Play opens the game, the admin link only for admins', async () => {
  const b = fakeBrowser({
    '/api/me': [200, { name: 'Alice_01', admin: false }],
    '/api/ticket': [200, { url: 'https://mcraft.fun/?ip=wss%3A%2F%2Fexample%2Fmc' }]
  })
  await run('app.js', b)
  assert.deepStrictEqual(visible(b, START_SECTIONS), ['signed-in'])
  assert.strictEqual(b.element('player-name').textContent, 'Alice_01')
  assert.strictEqual(b.element('admin-link').hidden, true)
  await b.element('play').listeners.click()
  assert.deepStrictEqual(b.calls.at(-1), ['assign', 'https://mcraft.fun/?ip=wss%3A%2F%2Fexample%2Fmc'])

  const admin = fakeBrowser({ '/api/me': [200, { name: 'Admin_1', admin: true }] })
  await run('app.js', admin)
  assert.strictEqual(admin.element('admin-link').hidden, false)
})

test('start page: change password, and sign out', async () => {
  const b = fakeBrowser({
    '/api/me': [200, { name: 'Alice_01', admin: false }],
    '/api/password': [200, { ok: true }],
    '/api/logout': [200, { ok: true }]
  })
  await run('app.js', b)
  b.element('current-password').value = 'alice-password'
  b.element('new-password').value = 'alice-new-password'
  b.element('new-again').value = 'something else'
  await b.element('password-form').listeners.submit(submitEvent())
  assert.match(b.element('password-message').textContent, /different/)
  assert.strictEqual(b.posts.length, 0)

  b.element('new-again').value = 'alice-new-password'
  await b.element('password-form').listeners.submit(submitEvent())
  assert.deepStrictEqual(b.posts.at(-1).body, { current: 'alice-password', password: 'alice-new-password' })
  assert.strictEqual(b.element('password-message').className, 'ok')
  assert.strictEqual(b.element('new-password').value, '')

  await b.element('logout').listeners.click()
  assert.strictEqual(b.posts.at(-1).url, '/api/logout')
  assert.deepStrictEqual(b.calls.at(-1), ['reload'])
})

const STATE = {
  me: 'Admin_1',
  serverReachable: true,
  pending: [{ name: 'New_Kid', created: '2026-12-12T10:00:00.000Z' }],
  players: [
    { name: 'Admin_1', admin: true, operator: true, online: true, hasPassword: true, since: '2026-12-01T10:00:00.000Z' },
    { name: 'Alice_01', admin: false, operator: false, online: true, hasPassword: true, since: '2026-12-02T10:00:00.000Z' },
    { name: 'Old_One', admin: false, operator: false, online: false, hasPassword: false, since: '2026-12-03T10:00:00.000Z' }
  ]
}

test('admin page: someone who is not the admin sees a short note only', async () => {
  const b = fakeBrowser({ '/api/admin/state': [403, { error: 'Only the admin can do this.' }] })
  await run('admin.js', b)
  assert.deepStrictEqual(visible(b, ['loading', 'denied', 'panel']), ['denied'])
})

test('admin page: shows requests and players; Approve asks first, then approves', async () => {
  let state = STATE
  const b = fakeBrowser({
    '/api/admin/state': () => [200, state],
    '/api/admin/approve': body => [200, { name: body.name, warning: '' }]
  })
  await run('admin.js', b)
  assert.deepStrictEqual(visible(b, ['loading', 'denied', 'panel']), ['panel'])
  assert.strictEqual(b.element('me').textContent, 'Admin_1')
  assert.strictEqual(b.element('no-pending').hidden, true)
  assert.strictEqual(b.element('pending').children.length, 1)
  assert.match(textOf(b.element('pending')), /New_Kid.*asked 2026-12-12/)

  const rows = b.element('players').children
  assert.strictEqual(rows.length, 3)
  assert.match(textOf(rows[0]), /Admin_1youadminoperatorin the game/)
  assert.strictEqual(findButton(rows[0], 'Remove'), null, 'the admin cannot remove themselves')
  assert.ok(findButton(rows[0], 'Remove operator'))
  assert.ok(findButton(rows[1], 'Make operator'))
  assert.ok(findButton(rows[1], 'Remove'))
  assert.match(textOf(rows[2]), /no password yet/)
  assert.strictEqual(findButton(rows[2], 'Make operator'), null, 'operator buttons only while in the game')
  assert.match(b.element('server').textContent, /running, 2 players in the game/)

  state = { ...STATE, pending: [], players: [...STATE.players, { name: 'New_Kid', admin: false, operator: false, online: false, hasPassword: true, since: '2026-12-12T11:00:00.000Z' }] }
  await findButton(b.element('pending'), 'Approve').listeners.click()
  await settle()
  assert.match(b.calls.find(c => c[0] === 'confirm')[1], /owns Minecraft Java Edition/)
  assert.deepStrictEqual(b.posts.at(-1).body, { name: 'New_Kid' })
  assert.match(textOf(b.element('notice')), /Approved New_Kid/)
  assert.strictEqual(b.element('no-pending').hidden, false)
  assert.strictEqual(b.element('players').children.length, 4)
})

test('admin page: nothing happens when the question is answered with Cancel', async () => {
  const b = fakeBrowser({ '/api/admin/state': [200, STATE] }, { confirmAnswer: false })
  await run('admin.js', b)
  await findButton(b.element('players').children[1], 'Remove').listeners.click()
  assert.strictEqual(b.posts.length, 0)
})

test('admin page: New password shows the temporary password', async () => {
  const b = fakeBrowser({
    '/api/admin/state': [200, STATE],
    '/api/admin/password': body => [200, { name: body.name, password: 'abcd-efgh-jkmn' }],
    '/api/admin/remove': [400, { error: 'Old_One has no account (any more). Press Refresh.' }]
  })
  await run('admin.js', b)
  await findButton(b.element('players').children[1], 'New password').listeners.click()
  await settle()
  const notice = b.element('notice')
  assert.match(notice.className, /ok/)
  assert.match(textOf(notice), /New password for Alice_01: abcd-efgh-jkmn\. Tell it to them in person/)
  assert.ok(notice.children.some(c => c.tagName === 'CODE' && c.textContent === 'abcd-efgh-jkmn'))

  // errors from the server are shown too
  const remove = findButton(b.element('players').children[2], 'Remove')
  await remove.listeners.click()
  assert.match(b.element('notice').className, /error/)
  assert.match(textOf(b.element('notice')), /has no account/)
  assert.strictEqual(remove.disabled, false)
})
