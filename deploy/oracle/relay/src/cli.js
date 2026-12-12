#!/usr/bin/env node
'use strict'
// Admin command for the ScotchGambit relay. On the server run, for example:
//   docker compose exec relay sg admin      (create your own admin account)
//   docker compose exec relay sg list

const access = require('./access')
const { load } = require('./config')
const { Store, UserError, checkName, checkPassword, temporaryPassword } = require('./store')

const config = load()
const store = new Store(config.dataDir)

const HELP = `ScotchGambit player admin

  sg admin [Name]       create your own admin account, or give it a new password
  sg list               show the players, and the requests that wait for approval
  sg approve <Name>     approve a request and whitelist the player
  sg add <Name>         make an approved account with a temporary password
  sg password <Name>    give a player a new temporary password
  sg remove <Name>      remove a player or request (also kicks them from the game)
  sg online             show who is online right now
  sg fix-whitelist      write the whitelist entries of all approved players again

Players normally press "Request access" on the website, and you approve them on the
admin page: ${config.siteUrl}/admin
Only approve someone after checking that they own Minecraft Java Edition.`

// ---------- questions on the terminal ----------

let pipedLines = null
async function pipedInput () {
  if (pipedLines === null) {
    const chunks = []
    for await (const chunk of process.stdin) chunks.push(chunk)
    pipedLines = Buffer.concat(chunks).toString('utf8').split(/\r?\n/)
  }
  return pipedLines
}

// Asks a question. With hidden: true the answer is not shown while typing (for passwords).
async function ask (question, { hidden = false } = {}) {
  process.stdout.write(question)
  if (!process.stdin.isTTY) {
    const lines = await pipedInput()
    if (!lines.length) throw new UserError('No answer was given.')
    process.stdout.write('\n')
    return lines.shift()
  }
  return new Promise(resolve => {
    const input = process.stdin
    let value = ''
    const onData = chunk => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') return finish()
        if (ch === '\u0003' || ch === '\u0004') { // Ctrl+C or Ctrl+D: stop
          input.setRawMode(false)
          process.stdout.write('\nStopped.\n')
          process.exit(130)
        }
        if (ch === '\u001b') return // arrow keys and the like: ignore the rest
        if (ch === '\u007f' || ch === '\b') {
          if (value) {
            value = Array.from(value).slice(0, -1).join('')
            if (!hidden) process.stdout.write('\b \b')
          }
        } else if (ch >= ' ') {
          value += ch
          if (!hidden) process.stdout.write(ch)
        }
      }
    }
    function finish () {
      input.removeListener('data', onData)
      input.setRawMode(false)
      input.pause()
      process.stdout.write('\n')
      resolve(value)
    }
    input.setRawMode(true)
    input.setEncoding('utf8')
    input.on('data', onData)
    input.resume()
  })
}

async function askNewPassword (name) {
  for (;;) {
    const password = await ask('Choose a password for the website (at least 8 characters, typing stays invisible): ', { hidden: true })
    try {
      checkPassword(password, name)
    } catch (err) {
      if (!(err instanceof UserError) || !process.stdin.isTTY) throw err
      console.log(err.message)
      continue
    }
    const again = await ask('Type the same password again: ', { hidden: true })
    if (again === password) return password
    if (!process.stdin.isTTY) throw new UserError('The two passwords are different.')
    console.log('The two passwords are different. Try again.')
  }
}

// ---------- helpers ----------

function need (name, usage) {
  if (!name) throw new UserError(`Usage: ${usage}`)
  checkName(name)
  return name
}

async function whitelist (names) {
  const result = await access.grant(config, names)
  for (const e of result.entries) console.log(`  whitelisted ${e.name}`)
  const note = access.warning(result)
  if (note) console.log(`  ${note}`)
}

function day (iso) {
  return String(iso || '').slice(0, 10)
}

// ---------- commands ----------

async function adminCommand (nameArg) {
  let name = nameArg
  if (!name) {
    console.log('Your own account for the website. You will be the admin.')
    name = (await ask('Your Minecraft name (exactly as in the game): ')).trim()
  }
  checkName(name)
  const password = await askNewPassword(name)
  store.reload()
  let record = store.get(name)
  if (record) {
    await store.setPassword(record.name, password)
    record = store.setAdmin(record.name, true)
    console.log(`${record.name} is an admin and has the new password.`)
  } else {
    record = await store.create(name, password, { admin: true })
    console.log(`Made the admin account ${record.name}.`)
  }
  await whitelist([record.name])
  console.log(`\nSign in on ${config.siteUrl} as ${record.name} with that password.`)
  console.log(`New players press "Request access" there. You approve them on ${config.siteUrl}/admin`)
}

async function main () {
  const [cmd, arg] = process.argv.slice(2)
  switch (cmd) {
    case 'admin':
      return adminCommand(arg)

    case 'has-admin': // used by update.sh
      if (!store.hasAdmin()) process.exitCode = 1
      return

    case 'list': {
      const all = store.list()
      const players = all.filter(p => p.status === 'approved')
      const pending = all.filter(p => p.status === 'pending')
      console.log(`Players (${players.length}):`)
      for (const p of players) {
        const notes = [p.admin ? 'admin' : '', p.passwordHash ? '' : `no password yet: sg password ${p.name}`].filter(Boolean)
        console.log(`  ${p.name.padEnd(17)} since ${day(p.approved || p.created)}${notes.length ? `  (${notes.join(', ')})` : ''}`)
      }
      console.log(`Waiting for approval (${pending.length}):`)
      for (const p of pending) console.log(`  ${p.name.padEnd(17)} asked ${day(p.created)}`)
      if (!store.hasAdmin()) console.log('\nThere is no admin account yet. Make yours with:  sg admin')
      return
    }

    case 'approve': {
      const name = need(arg, 'sg approve <MinecraftName>')
      const record = store.approve(name, 'sg')
      console.log(`Approved ${record.name}.`)
      await whitelist([record.name])
      return
    }

    case 'add': {
      const name = need(arg, 'sg add <MinecraftName>')
      const existing = store.get(name)
      if (existing && existing.status === 'pending') throw new UserError(`${existing.name} already asked for access. Approve them with:  sg approve ${existing.name}`)
      if (existing) throw new UserError(`${existing.name} already has an account. For a new password use:  sg password ${existing.name}`)
      const password = temporaryPassword()
      const record = await store.create(name, password)
      console.log(`Made an account for ${record.name}.`)
      await whitelist([record.name])
      console.log(`\nTemporary password for ${record.name}:  ${password}`)
      console.log(`Tell it to them in person. They sign in on ${config.siteUrl} and can change it there.`)
      return
    }

    case 'password': {
      const name = need(arg, 'sg password <MinecraftName>')
      const password = temporaryPassword()
      const record = await store.setPassword(name, password)
      console.log(`New temporary password for ${record.name}:  ${password}`)
      console.log('Their old password stops working, and they are signed out everywhere.')
      return
    }

    case 'remove': {
      const name = need(arg, 'sg remove <MinecraftName>')
      const record = store.remove(name)
      if (record.status === 'pending') {
        console.log(`Turned down the request of ${record.name}.`)
        return
      }
      console.log(`Removed ${record.name}. They can no longer sign in or play.`)
      const result = await access.revoke(config, record.name)
      console.log(`  removed ${result.removed} whitelist entr${result.removed === 1 ? 'y' : 'ies'}`)
      const note = access.warning(result)
      if (note) console.log(`  ${note}`)
      return
    }

    case 'online': {
      const names = await access.online(config)
      if (names === null) console.log('Could not reach the Minecraft server.')
      else console.log(names.length ? `Online now: ${names.join(', ')}` : 'Nobody is online.')
      return
    }

    case 'fix-whitelist': {
      const players = store.list().filter(p => p.status === 'approved')
      if (!players.length) console.log('There are no approved players yet.')
      else await whitelist(players.map(p => p.name))
      return
    }

    default:
      console.log(HELP)
      if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1
  }
}

main().catch(err => {
  console.error(err instanceof UserError ? err.message : `Error: ${err.message}`)
  process.exitCode = 1
})
