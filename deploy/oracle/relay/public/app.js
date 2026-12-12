'use strict'
;(async () => {
  const $ = id => document.getElementById(id)
  const SECTIONS = ['loading', 'signed-out', 'register', 'requested', 'signed-in']

  function show (id) {
    for (const s of SECTIONS) $(s).hidden = s !== id
  }

  function message (id, text, kind = 'error') {
    const el = $(id)
    el.textContent = text
    el.className = kind
    el.hidden = !text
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
      return { ok: false, status: 0, data: { error: 'The website could not be reached. Check the internet connection.' } }
    }
  }

  // Old invite links ended in "#...": tidy the address bar.
  if (location.hash) history.replaceState(null, '', location.pathname)

  // ---- signed out: sign in, or ask for access ----

  $('login-form').addEventListener('submit', async event => {
    event.preventDefault()
    $('login-button').disabled = true
    message('login-error', '')
    const result = await post('/api/login', { name: $('login-name').value.trim(), password: $('login-password').value })
    if (result.ok) return location.reload()
    $('login-button').disabled = false
    message('login-error', result.data.error || 'Signing in did not work. Try again.')
  })

  $('show-register').addEventListener('click', () => {
    $('register-name').value = $('login-name').value.trim()
    show('register')
  })
  $('back-to-login').addEventListener('click', () => show('signed-out'))
  $('requested-to-login').addEventListener('click', () => show('signed-out'))

  $('register-form').addEventListener('submit', async event => {
    event.preventDefault()
    const password = $('register-password').value
    if (password !== $('register-again').value) return message('register-error', 'The two passwords are different.')
    $('register-button').disabled = true
    message('register-error', '')
    const result = await post('/api/register', { name: $('register-name').value.trim(), password })
    $('register-button').disabled = false
    if (!result.ok) return message('register-error', result.data.error || 'Sending the request did not work. Try again.')
    $('requested-name').textContent = result.data.name
    $('login-name').value = result.data.name
    $('register-password').value = ''
    $('register-again').value = ''
    show('requested')
  })

  let me = null
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' })
    if (res.ok) me = await res.json()
  } catch {}

  if (!me) return show('signed-out')

  // ---- signed in ----

  $('player-name').textContent = me.name
  $('not-you').textContent = me.name
  $('password-username').value = me.name
  $('admin-link').hidden = !me.admin
  show('signed-in')

  $('play').addEventListener('click', async () => {
    $('play').disabled = true
    message('play-error', '')
    const result = await post('/api/ticket')
    if (result.ok && result.data.url) return location.assign(result.data.url)
    if (result.status === 401) return location.reload() // signed out in the meantime
    $('play').disabled = false
    message('play-error', `Could not start the game: ${result.data.error || 'the server did not answer.'}`)
  })

  $('password-form').addEventListener('submit', async event => {
    event.preventDefault()
    const password = $('new-password').value
    if (password !== $('new-again').value) return message('password-message', 'The two new passwords are different.')
    $('password-button').disabled = true
    message('password-message', '')
    const result = await post('/api/password', { current: $('current-password').value, password })
    $('password-button').disabled = false
    if (!result.ok) return message('password-message', result.data.error || 'Changing the password did not work. Try again.')
    for (const id of ['current-password', 'new-password', 'new-again']) $(id).value = ''
    message('password-message', 'Password changed. You are signed out on all other computers.', 'ok')
  })

  $('logout').addEventListener('click', async () => {
    await post('/api/logout')
    location.reload()
  })
})()
