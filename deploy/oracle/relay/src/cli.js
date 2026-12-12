#!/usr/bin/env node
'use strict'
// Admin command for the ScotchGambit relay. On the server run, for example:
//   docker compose exec relay sg add Steve
//   docker compose exec relay sg list

const { load } = require('./config')
const { Store } = require('./store')
const { rcon } = require('./rcon')
const whitelist = require('./whitelist')

const config = load()
const store = new Store(config.dataDir)

const HELP = `ScotchGambit player admin

  sg add <MinecraftName>     invite a player and whitelist them (prints their personal link)
  sg reset <MinecraftName>   make a new link (the old link stops working)
  sg remove <MinecraftName>  remove a player, take them off the whitelist and kick them
  sg list                    show invited players
  sg online                  show who is online right now
  sg fix-whitelist           re-write the whitelist entries of all invited players

Only invite someone after you have checked that they own Minecraft Java Edition.
Send each link privately to that player only: the link is their key.`

function link (code) {
  return `${config.siteUrl}/join#${code}`
}

async function serverCommands (commands, { quiet = false } = {}) {
  try {
    const replies = await rcon(config.rcon, commands)
    if (!quiet) for (const r of replies) if (r.trim()) console.log(`  server: ${r.trim()}`)
    return true
  } catch (err) {
    console.log(`  (could not reach the Minecraft server: ${err.message})`)
    return false
  }
}

async function whitelistAdd (names) {
  if (!config.mcDataDir) {
    console.log('  (MC_DATA_DIR is not set, so the whitelist was not changed)')
    return
  }
  for (const name of names) {
    const entry = whitelist.add(config.mcDataDir, name)
    console.log(`  whitelisted ${entry.name} (${entry.uuid})`)
  }
  if (await serverCommands(['whitelist reload'], { quiet: true })) console.log('  server whitelist reloaded')
  else console.log('  The change applies when the Minecraft server next starts.')
}

async function main () {
  const [cmd, name] = process.argv.slice(2)
  switch (cmd) {
    case 'add': {
      if (!name) throw new Error('Usage: sg add <MinecraftName>')
      const code = store.add(name)
      const player = store.get(name)
      console.log(`Invited ${player.name}.`)
      await whitelistAdd([player.name])
      console.log(`\nPersonal link for ${player.name} (send it to them only):\n\n  ${link(code)}\n`)
      break
    }
    case 'reset': {
      if (!name) throw new Error('Usage: sg reset <MinecraftName>')
      const code = store.reset(name)
      const player = store.get(name)
      console.log(`New link for ${player.name}. Their old link no longer works.\n\n  ${link(code)}\n`)
      break
    }
    case 'remove': {
      if (!name) throw new Error('Usage: sg remove <MinecraftName>')
      const player = store.remove(name)
      console.log(`Removed ${player.name}. Their link no longer works.`)
      if (config.mcDataDir) {
        const n = whitelist.remove(config.mcDataDir, player.name)
        console.log(`  removed ${n} whitelist entr${n === 1 ? 'y' : 'ies'}`)
      }
      await serverCommands(['whitelist reload', `kick ${player.name} Removed by the admin`])
      break
    }
    case 'list': {
      const players = store.list()
      if (!players.length) console.log('No players invited yet. Use: sg add <MinecraftName>')
      for (const p of players) console.log(`${p.name.padEnd(17)} invited ${p.created.slice(0, 10)}${p.reset ? `, new link ${p.reset.slice(0, 10)}` : ''}`)
      break
    }
    case 'online': {
      await serverCommands(['list'])
      break
    }
    case 'fix-whitelist': {
      const players = store.list()
      if (!players.length) console.log('No players invited yet.')
      else await whitelistAdd(players.map(p => p.name))
      break
    }
    default:
      console.log(HELP)
      if (cmd && cmd !== 'help' && cmd !== '--help') process.exitCode = 1
  }
}

main().catch(err => {
  console.error(err.message)
  process.exitCode = 1
})
