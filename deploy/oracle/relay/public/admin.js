'use strict'
;(async () => {
  const $ = id => document.getElementById(id)
  const SECTIONS = ['loading', 'denied', 'panel']

  function show (id) {
    for (const s of SECTIONS) $(s).hidden = s !== id
  }

  function el (tag, props = {}, ...children) {
    const node = document.createElement(tag)
    Object.assign(node, props)
    node.append(...children)
    return node
  }

  function day (iso) {
    return String(iso || '').slice(0, 10)
  }

  // Sends JSON to the server. Returns { ok, status, data }.
  async function post (url, body = {}) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      })
      return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) }
    } catch {
      return { ok: false, status: 0, data: { error: 'The website could not be reached.' } }
    }
  }

  // Shows a message at the top. `parts` are strings or elements.
  function notice (kind, ...parts) {
    const box = $('notice')
    box.className = `notice ${kind}`
    box.replaceChildren(...parts.filter(Boolean))
    box.hidden = false
  }

  // Runs an admin action from a button. Returns the server's answer, or null.
  async function act (button, url, body, question) {
    if (question && !confirm(question)) return null
    button.disabled = true
    const result = await post(url, body)
    if (result.status === 401 || result.status === 403) {
      show('denied') // signed out in the meantime
      return null
    }
    if (!result.ok) {
      button.disabled = false
      notice('error', result.data.error || 'That did not work.')
      return null
    }
    return result.data
  }

  function actionButton (label, onClick, className = 'small') {
    const b = el('button', { type: 'button', className: `action ${className}`, textContent: label })
    b.addEventListener('click', () => onClick(b))
    return b
  }

  const warn = data => (data.warning ? el('span', { className: 'warning', textContent: ` ${data.warning}` }) : null)

  async function approve (b, name) {
    const data = await act(b, '/api/admin/approve', { name },
      `Approve ${name}?\n\nOnly approve after you have checked that ${name} owns Minecraft Java Edition.`)
    if (!data) return
    notice('ok', `Approved ${data.name}. They can now sign in and play.`, warn(data))
    await load()
  }

  async function turnDown (b, name) {
    const data = await act(b, '/api/admin/remove', { name }, `Turn down the request of ${name}?`)
    if (!data) return
    notice('ok', `Turned down the request of ${data.name}.`)
    await load()
  }

  async function remove (b, name) {
    const data = await act(b, '/api/admin/remove', { name },
      `Remove ${name}?\n\nThey are kicked from the game and can no longer sign in. You can approve them again later if they ask for access again.`)
    if (!data) return
    notice('ok', `Removed ${data.name}.`, warn(data))
    await load()
  }

  async function newPassword (b, name) {
    const data = await act(b, '/api/admin/password', { name },
      `Give ${name} a new password?\n\nTheir old password stops working and they are signed out everywhere.`)
    if (!data) return
    notice('ok', `New password for ${data.name}: `, el('code', { textContent: data.password }),
      '. Tell it to them in person, not in a chat. They can change it after signing in.')
    await load()
  }

  async function operator (b, name, op) {
    const question = op
      ? `Make ${name} an operator?\n\nOperators can use all game commands, such as /gamemode and /kick.`
      : `Take away operator rights from ${name}?`
    const data = await act(b, '/api/admin/operator', { name, op }, question)
    if (!data) return
    notice('ok', data.reply || `Done: ${data.name}.`)
    await load()
  }

  function render (state) {
    $('me').textContent = state.me

    $('pending').replaceChildren(...state.pending.map(p => el('li', {},
      el('span', { className: 'name', textContent: p.name }),
      el('span', { className: 'meta', textContent: `asked ${day(p.created)}` }),
      el('span', { className: 'actions' },
        actionButton('Approve', b => approve(b, p.name), 'small primary-small'),
        actionButton('Turn down', b => turnDown(b, p.name))))))
    $('no-pending').hidden = state.pending.length > 0

    $('players').replaceChildren(...state.players.map(p => {
      const self = p.name === state.me
      const badges = [
        self ? 'you' : '',
        p.admin ? 'admin' : '',
        p.operator ? 'operator' : '',
        p.online ? 'in the game' : '',
        p.hasPassword ? '' : 'no password yet'
      ].filter(Boolean).map(t => el('span', { className: 'badge', textContent: t }))
      const actions = []
      if (p.online) {
        actions.push(p.operator
          ? actionButton('Remove operator', b => operator(b, p.name, false))
          : actionButton('Make operator', b => operator(b, p.name, true)))
      }
      if (!self) {
        actions.push(actionButton('New password', b => newPassword(b, p.name)))
        actions.push(actionButton('Remove', b => remove(b, p.name), 'small danger'))
      }
      return el('li', {},
        el('span', { className: 'name', textContent: p.name }),
        ...badges,
        el('span', { className: 'actions' }, ...actions))
    }))

    const online = state.players.filter(p => p.online).length
    $('server').textContent = state.serverReachable
      ? `Minecraft server: running, ${online} player${online === 1 ? '' : 's'} in the game.`
      : 'The Minecraft server could not be reached. It may be starting up or stopped.'
  }

  let loading = false
  async function load () {
    if (loading) return
    loading = true
    try {
      const res = await fetch('/api/admin/state', { credentials: 'same-origin' })
      if (res.status === 401 || res.status === 403) return show('denied')
      if (!res.ok) throw new Error(`status ${res.status}`)
      render(await res.json())
      show('panel')
    } catch {
      notice('error', 'Could not load the list. Press Refresh to try again.')
      show('panel')
    } finally {
      loading = false
    }
  }

  $('refresh').addEventListener('click', () => load())
  setInterval(() => {
    if (!document.hidden) load()
  }, 20_000)
  await load()
})()
