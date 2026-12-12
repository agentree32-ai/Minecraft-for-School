'use strict'
// The invite code is in the part of the link after "#", which browsers never send to any server.
// It is posted once to /api/login, which sets a sign-in cookie; then the code is removed from the address bar.
;(async () => {
  const code = location.hash.slice(1)
  history.replaceState(null, '', '/join')
  const status = document.getElementById('status')
  const error = document.getElementById('error')
  const again = document.getElementById('again')

  function showError (message) {
    status.hidden = true
    error.textContent = message
    error.hidden = false
    again.hidden = false
  }

  if (!code) return showError('This link is incomplete. Copy the whole invite link, including everything after the # sign.')

  try {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
      credentials: 'same-origin'
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) return showError(data.error || 'Signing in failed. Ask the admin for a new link.')
    location.replace('/')
  } catch {
    showError('Could not reach the server. Check your internet connection and open the link again.')
  }
})()
