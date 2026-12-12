'use strict'
;(async () => {
  const $ = id => document.getElementById(id)

  function show (id) {
    for (const s of ['loading', 'signed-out', 'signed-in']) $(s).hidden = s !== id
  }

  let me = null
  try {
    const res = await fetch('/api/me', { credentials: 'same-origin' })
    if (res.ok) me = await res.json()
  } catch {}

  if (!me) return show('signed-out')

  $('player-name').textContent = me.name
  $('not-you').textContent = me.name
  show('signed-in')

  $('play').addEventListener('click', async () => {
    const button = $('play')
    const error = $('play-error')
    button.disabled = true
    error.hidden = true
    try {
      const res = await fetch('/api/ticket', { method: 'POST', credentials: 'same-origin' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok || !data.url) throw new Error(data.error || 'The server did not answer.')
      location.assign(data.url)
    } catch (err) {
      error.textContent = `Could not start the game: ${err.message}`
      error.hidden = false
      button.disabled = false
    }
  })

  $('logout').addEventListener('click', async () => {
    await fetch('/api/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {})
    location.reload()
  })
})()
