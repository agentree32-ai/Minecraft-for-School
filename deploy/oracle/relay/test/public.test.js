'use strict'
// Runs the website's browser scripts (public/*.js) against a tiny stand-in for the browser.
// This catches mistakes that only show up when a script runs, such as a missing semicolon
// that turns 'use strict' into a function call and leaves the page stuck on "Loading…".

const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')

const PUBLIC = path.join(__dirname, '..', 'public')
const settle = () => new Promise(resolve => setTimeout(resolve, 20))

function fakeBrowser ({ hash = '', signedIn = false, loginOk = true } = {}) {
  const elements = new Map()
  const element = id => {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: false,
        disabled: false,
        textContent: '',
        listeners: {},
        addEventListener (type, fn) { this.listeners[type] = fn }
      })
    }
    return elements.get(id)
  }
  const calls = []
  const reply = (status, body) => ({ ok: status < 400, status, json: async () => body })
  const context = {
    document: { getElementById: element },
    history: { replaceState: (_s, _t, url) => calls.push(['replaceState', url]) },
    location: {
      hash,
      assign: url => calls.push(['assign', url]),
      replace: url => calls.push(['replace', url]),
      reload: () => calls.push(['reload'])
    },
    fetch: async (url, options = {}) => {
      calls.push(['fetch', options.method || 'GET', url])
      if (url === '/api/me') return signedIn ? reply(200, { name: 'Alice_01' }) : reply(401, { error: 'not signed in' })
      if (url === '/api/login') return loginOk ? reply(200, { name: 'Alice_01' }) : reply(403, { error: 'This invite link is not valid (any more).' })
      if (url === '/api/ticket') return reply(200, { url: 'https://mcraft.fun/?ip=wss%3A%2F%2Fexample%2Fmc' })
      if (url === '/api/logout') return reply(200, { ok: true })
      return reply(404, {})
    }
  }
  return { context, element, calls }
}

function run (file, browser) {
  const code = fs.readFileSync(path.join(PUBLIC, file), 'utf8')
  vm.runInNewContext(code, browser.context, { filename: file }) // throws if the script breaks at once
}

test('start page: not signed in shows the invite-only text', async () => {
  const b = fakeBrowser()
  run('app.js', b)
  await settle()
  assert.strictEqual(b.element('loading').hidden, true)
  assert.strictEqual(b.element('signed-out').hidden, false)
  assert.strictEqual(b.element('signed-in').hidden, true)
})

test('start page: signed in shows the name, and Play opens the game link', async () => {
  const b = fakeBrowser({ signedIn: true })
  run('app.js', b)
  await settle()
  assert.strictEqual(b.element('signed-in').hidden, false)
  assert.strictEqual(b.element('player-name').textContent, 'Alice_01')
  await b.element('play').listeners.click()
  assert.deepStrictEqual(b.calls.at(-1), ['assign', 'https://mcraft.fun/?ip=wss%3A%2F%2Fexample%2Fmc'])
})

test('invite page: a valid link signs in and goes to the start page', async () => {
  const b = fakeBrowser({ hash: '#abcdefghijklmnopqrstuvwx' })
  run('join.js', b)
  await settle()
  assert.deepStrictEqual(b.calls[0], ['replaceState', '/join'])
  assert.deepStrictEqual(b.calls[1], ['fetch', 'POST', '/api/login'])
  assert.deepStrictEqual(b.calls.at(-1), ['replace', '/'])
})

test('invite page: a wrong or incomplete link shows an error', async () => {
  const wrong = fakeBrowser({ hash: '#abcdefghijklmnopqrstuvwx', loginOk: false })
  run('join.js', wrong)
  await settle()
  assert.strictEqual(wrong.element('error').hidden, false)
  assert.match(wrong.element('error').textContent, /not valid/)

  const incomplete = fakeBrowser({ hash: '' })
  run('join.js', incomplete)
  await settle()
  assert.match(incomplete.element('error').textContent, /incomplete/)
})
