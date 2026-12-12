# ScotchGambit on Oracle Cloud (Always Free): Windows guide

This guide sets up ScotchGambit from a **Windows 10/11 PC**:

* **Phase 1:** an **official, unmodified Minecraft 26.4 server** on a free Oracle Cloud ARM machine, tested with desktop Minecraft on your PC.
* **Phase 2:** a **website** where invited students press **Play** and join that server **in the browser**, for example on school MacBooks, without installing anything.

Your PC is only used to **set up and manage** the server. The server itself runs in Oracle's data centre.

**Already finished phase 1?** Go straight to [Phase 2](#phase-2-play-in-the-browser).

> **Offline mode.** The school network blocks Microsoft's login page, so the server runs in offline mode (`MC_ONLINE_MODE=FALSE`). Microsoft does not check players. Instead, **you personally verify that every player owns Minecraft Java Edition** before giving access (see [Licence checks](#licence-checks-offline-mode)). In offline mode anyone can claim any username, so the game port must **never be open to the whole internet**. Only you can reach it directly, from your own IP address. Browser players only come in through the ScotchGambit relay, which checks their invite and **fixes their in-game name**.

Oracle's offers and limits change. Check the current terms on Oracle's site. Figures here are from December 2026.

---

## Checklist

| Step | What | Where |
|---|---|---|
| 0 | Get the school's OK in writing; unzip the setup files | Your PC |
| A | Create the Oracle account (region: **Amsterdam**) | Browser |
| B | Create an SSH key | PowerShell |
| C | Create the free virtual machine | Oracle console |
| D | Open the network ports | Oracle console |
| E | Copy files, install, start the server | PowerShell → server |
| F | Join with desktop Minecraft (phase 1 test) | Minecraft on your PC |
| G | Install browser play (phase 2) on an existing server | PowerShell → server |
| H | Invite yourself and play in the browser | Browser |
| I | Test on a school MacBook | School |
| J | Invite students | Server |
| K | Report the results | Chat |

---

## Step 0: preparation

1. Get the school's approval **in writing**. A short email is enough.
2. Unzip the setup files, for example to `C:\ScotchGambit`. You should then have `C:\ScotchGambit\deploy\oracle\` containing `setup.sh`, `update.sh`, `docker-compose.yml`, `.env.example`, the folders `relay` and `viaproxy`, and this file.
3. Check that Windows has SSH. Open **PowerShell** (Start menu → type `PowerShell`) and run:

   ```powershell
   ssh -V
   ```

   If it prints a version (`OpenSSH_for_Windows…`), you're ready. If not, go to **Settings → System → Optional features → Add a feature → OpenSSH Client**, install it, and reopen PowerShell.

## Step A: create the Oracle account

1. In your browser, go to `oracle.com/cloud/free` and choose **Start for free**.
2. **Account type:** choose **Individual** if offered. If a company name is still required, enter your own name. For job title, enter something honest such as "Student" or "Teacher".
3. **Home region:** choose **Netherlands Northwest (Amsterdam)**. It is the closest to Belgium and keeps data in the EU. **It cannot be changed later.** Backup choice: **France Central (Paris)**.
4. **Phone:** use a real number, because Oracle texts a verification code to it.
5. **Card:** needed for identity verification only. Always Free resources are not charged.
6. Turn on **multi-factor authentication** when asked.

Notes:
* You must normally be **18 or older**, with the card in your own name. Otherwise a parent or teacher should create and own the account.
* Sign-up gives a **30-day trial with credit** *plus* **Always Free** resources. This guide uses **only Always Free** resources, so the server keeps running after 30 days.
* **Never share your password, card details or private key**, with anyone and not in a chat.

## Step B: create an SSH key (PowerShell)

The SSH key is how you log in to the server; Oracle's Ubuntu servers do not allow passwords.

```powershell
ssh-keygen -t ed25519 -f "$env:USERPROFILE\.ssh\scotchgambit_oracle"
```

Press **Enter** at the prompts, or type a passphrase for extra safety. Then display the **public** key and copy all of it, starting with `ssh-ed25519`:

```powershell
Get-Content "$env:USERPROFILE\.ssh\scotchgambit_oracle.pub"
```

* `scotchgambit_oracle.pub` = public key (the "lock"). This is what you give Oracle.
* `scotchgambit_oracle` = **private key** (the "key"). It stays on your PC. **Never share it.** Back it up somewhere safe, such as a USB stick, because losing it locks you out.

If you let Oracle generate the key instead, save the private key it offers and move it to `$env:USERPROFILE\.ssh\scotchgambit_oracle`, so the commands below work unchanged.

## Step C: create the free virtual machine

In the Oracle console: **☰ menu → Compute → Instances → Create instance**.

| Setting | Value |
|---|---|
| Name | `scotchgambit-test` |
| Image | **Change image → Ubuntu → Canonical Ubuntu 24.04** (the **aarch64** build) |
| Shape | **Change shape → Ampere → VM.Standard.A1.Flex**, set **4 OCPU** and **24 GB memory**. Check that it is marked **"Always Free-eligible"** |
| Networking | **Create new virtual cloud network** with a **public subnet**; **Assign a public IPv4 address: Yes** |
| Add SSH keys | **Paste public keys** → paste the key from step B |
| Boot volume | The default (about 47–50 GB) is enough; up to 200 GB in total is Always Free |

Click **Create**. After 1–2 minutes the instance shows **Running**. Copy its **Public IP address**; it is written `<PUBLIC_IP>` below.

**No public IP address?** If the public IPv4 switch was greyed out, open the instance → its **VNIC** → **IP administration** → edit the private IP → choose **Ephemeral public IP**.

**"Out of capacity"?** This is common for free ARM machines:
* change the **availability domain** (AD-1/2/3) in the placement section and try again;
* try again at another time of day;
* or upgrade the account to **Pay As You Go**. This is reported to help, and Always Free resources stay free. If you upgrade, set a **budget alert at €0** under Billing → Budgets.

## Step D: open the network ports

First find **your own public IP**: search "what is my IP" in your browser and write it down, for example `81.82.83.84`.

In the console: **☰ → Networking → Virtual cloud networks → (your VCN) → Security Lists → Default Security List → Add Ingress Rules**. Add these rules (leave **Source port range** empty):

| Source CIDR | IP protocol | Destination port | Purpose |
|---|---|---|---|
| `YOUR.IP.ADDRESS/32` | TCP | 22 | SSH. Then **delete** the existing 22 rule for `0.0.0.0/0` |
| `YOUR.IP.ADDRESS/32` | TCP | 25565 | Desktop Minecraft from **your own PC only**. **Never `0.0.0.0/0` in offline mode.** Browser players don't need it |
| `0.0.0.0/0` | TCP | 80 | The website's HTTPS certificate |
| `0.0.0.0/0` | TCP | 443 | The website and browser play |

If your home IP changes (some providers change it now and then), update the two `/32` rules, or you will be locked out of SSH.

The server also has its own firewall; the scripts open the same ports there.

## Step E: copy, install and start (PowerShell → server)

1. In PowerShell, go to the folder that **contains** `deploy`:

   ```powershell
   cd C:\ScotchGambit
   ```

2. Copy the setup files to the server, replacing `<PUBLIC_IP>`:

   ```powershell
   scp -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" -r deploy\oracle ubuntu@<PUBLIC_IP>:~/scotchgambit-setup
   ```

   The first time, answer **yes** to "Are you sure you want to continue connecting?".

3. Log in to the server:

   ```powershell
   ssh -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" ubuntu@<PUBLIC_IP>
   ```

   The prompt changes to something like `ubuntu@scotchgambit-test:~$`. From here on, commands run **on the server** (Linux).

4. Run the setup, which takes about 3–5 minutes:

   ```bash
   bash ~/scotchgambit-setup/setup.sh <PUBLIC_IP>
   ```

5. Log out and back in, so the Docker permissions apply:

   ```bash
   exit
   ```

   ```powershell
   ssh -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" ubuntu@<PUBLIC_IP>
   ```

6. Edit the settings:

   ```bash
   cd /opt/scotchgambit && nano .env
   ```

   * `MC_EULA=TRUE`: set this **only after reading and accepting** the Minecraft EULA at aka.ms/MinecraftEULA. Accepting it is your decision; the scripts never accept it for you.
   * Leave `MC_ONLINE_MODE=FALSE`.
   * Save with **Ctrl+O**, **Enter**, then exit with **Ctrl+X**.

7. Build and start everything (the Minecraft server and the website):

   ```bash
   bash ~/scotchgambit-setup/update.sh
   ```

   The first start downloads the official 26.4 server from Mojang and generates the world, which takes a few minutes. To watch it, run `docker compose logs -f mc` and wait for `Done (…)! For help, type "help"`, then press **Ctrl+C**. This only stops *watching* the log; the server keeps running.

## Step F: phase 1 test (your PC)

1. Put yourself on the allow-list, with your **exact** Minecraft username, capital letters included:

   ```bash
   cd /opt/scotchgambit && docker compose exec relay sg add YourMinecraftName
   ```

   This also prints your personal website link (used in step H).

   > Don't use `rcon-cli whitelist add` for this. On an offline-mode 26.4 server, that command stores the wrong player ID for names with capital letters, and the player is still refused. `sg add` writes the correct ID.

2. Open **Minecraft Java Edition 26.4** → **Multiplayer → Add Server** → Server Address: `<PUBLIC_IP>` → **Done** → **Join Server**.
3. Walk around, break and place blocks, and try a few minutes of normal play.
4. Measure server performance while you play:

   ```bash
   docker compose exec mc rcon-cli tick query
   ```

   Ticks **under 50 ms** = smooth. Also look in the log for `Can't keep up!`.

---

## Phase 2: play in the browser

### How it works

1. A student opens their personal invite link once: `https://<PUBLIC_IP>/join#…`. The ScotchGambit website remembers them (one cookie, no tracking).
2. They press **Play Minecraft**. The browser opens **minecraft-web-client** on **mcraft.fun**. This is an open-source Minecraft *client* that runs in the browser (MIT licence, by zardoy and contributors).
3. The client connects back to your server through `wss://<PUBLIC_IP>/mc` with a short-lived ticket.
4. On the server, the **relay** checks the ticket and sets the player's name (players can't pick another name). **ViaProxy** then translates between the client's Minecraft version (1.21.4) and 26.4, and the **official 26.4 server** runs the game.

Be honest with students and the school about these limits:

* The browser game is **not Mojang's game client**. It is an independent re-implementation. The world, the rules and the other players are on the real 26.4 server.
* It speaks Minecraft **1.21.4**. ViaProxy translates the difference, but blocks, items and mobs added after 1.21.4 show up as the nearest older equivalent or may be missing, and some newer features may not work.
* Textures and game files are downloaded by the browser **from mcraft.fun**. Your server never stores or serves Mojang's files.
* mcraft.fun is run by third parties and uses analytics. The Play link sent there contains the player's Minecraft name and a ticket that expires after 3 hours.

### Step G: install phase 2 on your existing server

1. Get the new files and unzip them with PowerShell. If you downloaded `scotchgambit-phase2.zip` to your Downloads folder:

   ```powershell
   Expand-Archive "$env:USERPROFILE\Downloads\scotchgambit-phase2.zip" "$env:USERPROFILE\Downloads\scotchgambit-phase2" -Force
   ```

   The folder `Downloads\scotchgambit-phase2` now contains `update.sh`, `relay`, `viaproxy` and this README. If you used GitHub's **Download ZIP** instead, use its `deploy\oracle` folder in the next step.

2. Copy the folder to the server. The first command removes an older copy, if there is one:

   ```powershell
   ssh -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" ubuntu@<PUBLIC_IP> "rm -rf ~/scotchgambit-phase2"
   ```

   ```powershell
   scp -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" -r "$env:USERPROFILE\Downloads\scotchgambit-phase2" ubuntu@<PUBLIC_IP>:~/scotchgambit-phase2
   ```

3. Log in and run the update:

   ```powershell
   ssh -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" ubuntu@<PUBLIC_IP>
   ```

   ```bash
   bash ~/scotchgambit-phase2/update.sh <PUBLIC_IP>
   ```

   Use the **public** IP address, not the `10.0.x.x` address that Ubuntu shows when you log in. The script:
   * copies the new files to `/opt/scotchgambit`. Your old `docker-compose.yml` is kept as `docker-compose.yml.bak-<date>`;
   * keeps your `.env`, your world and your backups, and adds `SITE_HOST`, `COMPOSE_PROFILES=web` and `MC_ENABLE_WHITELIST=TRUE` to `.env`;
   * creates a random console (RCON) password in `secrets/rcon_password`, shared by the server, the backups and the relay. This also fixes the automatic backups (see [Operating notes](#operating-notes));
   * builds and starts the website (Caddy), the relay and ViaProxy. The Minecraft server restarts once, which takes about a minute; the world is kept;
   * waits until `https://<PUBLIC_IP>` works with a real **Let's Encrypt** certificate. These certificates are valid for 6 days, and Caddy renews them automatically.

   The first run takes about 5 minutes. Continue when it ends with **The website is up**.

### Step H: invite yourself and play

1. On the server, make your invite (skip this if you already did it in step F):

   ```bash
   cd /opt/scotchgambit && docker compose exec relay sg add YourMinecraftName
   ```

   It prints your personal link: `https://<PUBLIC_IP>/join#…`. To see it again later, make a new one with `sg reset YourMinecraftName`.

2. Open the link in Chrome, Edge or Safari. The page signs you in and shows **Play Minecraft**.
3. Press **Play Minecraft**. The game opens on mcraft.fun and connects to ScotchGambit. If it shows a server screen instead, press **Connect**, and don't change the address. The first load downloads the game client and textures and can take a minute.
4. To make yourself operator, run this **while you are online** in the game:

   ```bash
   docker compose exec mc rcon-cli op YourMinecraftName
   ```

If something goes wrong:

| What you see | What to do |
|---|---|
| A certificate warning on `https://<PUBLIC_IP>` | Don't click through. Send me the output of `docker compose logs --tail 50 caddy` |
| "This invite link is not valid (any more)" | Make a new link: `docker compose exec relay sg reset YourMinecraftName` |
| The game can't connect, or keeps loading | Send me the output of `docker compose logs --tail 50 relay viaproxy` |
| Kicked with "not white-listed" | Run `docker compose exec relay sg fix-whitelist`, then try again |

### Step I: test on a school MacBook

Before inviting students, try it once on a school MacBook, **on the school network**:

1. Open your personal link. Some school filters block websites that are a bare IP address. If yours does, use a domain name (see [Using a domain name](#using-a-domain-name-optional)).
2. Press **Play Minecraft**. If the school blocks **mcraft.fun**, the game can't load. Ask the school's IT, in writing, to allow `mcraft.fun` (the game client) and your server's address.
3. Play for a few minutes and note how smooth it feels.

### Step J: invite students

1. Check their licence in person first (see [Licence checks](#licence-checks-offline-mode)).
2. Make their invite, with their exact Minecraft username:

   ```bash
   docker compose exec relay sg add TheirMinecraftName
   ```

3. Send the printed link **to that student only**, for example by school email. Anyone with the link plays as that student. If a link leaks, run `sg reset` for a new one, and the old link stops working.
4. The student opens the link once. Their browser then remembers them for a year, unless its data is cleared; in that case they open the link again.

Managing players (on the server, in `/opt/scotchgambit`):

| Task | Command |
|---|---|
| List invited players | `docker compose exec relay sg list` |
| Who is online now | `docker compose exec relay sg online` |
| New link for a player | `docker compose exec relay sg reset <Name>` |
| Remove a player (whitelist + kick) | `docker compose exec relay sg remove <Name>` |

By default at most **20** players can be online at once. For a bigger class, set `MC_MAX_PLAYERS=30` in `.env` and run `docker compose up -d`. A free 4-core server has limits, so check `tick query` with many players online.

### Port 25565 after phase 2

Browser players don't use port 25565. Delete the 25565 rule in Oracle's security list, unless you still want to join from home with desktop Minecraft; in that case keep it limited to your own IP (`/32`).

### Using a domain name (optional)

If the school blocks the bare IP address, or you'd like a nicer address:

1. Register a domain name with any registrar, and create an **A record** pointing to `<PUBLIC_IP>`, for example `play.yourdomain.be`.
2. When the name works (it can take up to an hour), run on the server:

   ```bash
   bash ~/scotchgambit-phase2/update.sh play.yourdomain.be
   ```

3. Old links still contain the IP address. Send everyone a new link with `sg reset <Name>`.

---

## Step K: report back

Tell me in chat:
* whether `update.sh` ended with **The website is up**;
* whether you could play in the browser, how smooth it felt, and the `tick query` result;
* what happened on the school MacBook, on the school network;
* any error messages, pasted in full.

**Never paste** passwords, private keys, invite links or card details.

---

## Licence checks (offline mode)

Before giving anyone access:
1. Ask the student to show you, **in person**, the Minecraft Launcher **signed in with Java Edition owned**, or their profile at minecraft.net.
2. Record only what you need: Minecraft username, date, "licence seen: yes". **Do not** collect emails, passwords, screenshots of payment details or other personal data.
3. Invite them, which also adds them to the allow-list:

   ```bash
   docker compose exec relay sg add <minecraft-username>
   ```

4. Remove access when someone leaves or can no longer show a licence:

   ```bash
   docker compose exec relay sg remove <minecraft-username>
   ```

Under GDPR in Belgium, children under **13** need parental consent for online accounts. Keep that in mind before inviting younger students.

## Privacy

* **What your server stores:**
  * `relay-data/players.json`: Minecraft names, a scrambled (hashed) form of each invite code, and dates;
  * the Minecraft server's own files: allow-list, world, and logs with names and chat;
  * the backups.

  No emails or passwords are stored. The relay does not log IP addresses, and the Minecraft server only sees ViaProxy's internal address. The website (Caddy) keeps no access log, although its error messages can include an IP address. Container logs are capped at 30 MB per service.
* **Cookie:** one cookie (`sg_invite`) that remembers the invite. It is needed for the site to work and is not used for tracking.
* **Third party:** mcraft.fun receives the player's Minecraft name and ticket in the Play link, plus normal web traffic such as their IP address, and uses analytics. Mention this in the privacy notice for students and parents.

## Everyday commands

These are run on the server, after logging in with `ssh` from PowerShell:

| Task | Command |
|---|---|
| Go to the server folder | `cd /opt/scotchgambit` |
| Is everything running? | `docker compose ps` |
| Watch the game log | `docker compose logs -f mc` (Ctrl+C to stop watching) |
| Watch the website logs | `docker compose logs -f caddy relay viaproxy` |
| Players | `docker compose exec relay sg list` (also `add`, `reset`, `remove`, `online`) |
| Server console command | `docker compose exec mc rcon-cli <command>` |
| Stop / start everything | `docker compose stop` / `docker compose start` |
| Update the system | `sudo apt-get update && sudo apt-get upgrade -y` |
| Update the server images | `docker compose pull && docker compose up -d --build` |
| Install newer ScotchGambit files | Copy the new folder (step G, 1–2), then `bash ~/scotchgambit-phase2/update.sh` |
| Log out of the server | `exit` |

## Operating notes

* **Backups:** automatic every 6 hours into `/opt/scotchgambit/backups`, kept for 7 days.
  * **Fixed in phase 2:** before, the backup container could not log in to the server console (RCON), so the automatic backups probably failed.
  * About 10 minutes after the update, check that it works with `docker compose logs backup` and `ls -lh /opt/scotchgambit/backups`.
  * To copy the backups to your PC, run this in PowerShell:

  ```powershell
  scp -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" -r ubuntu@<PUBLIC_IP>:/opt/scotchgambit/backups C:\ScotchGambit\backups
  ```

* **Certificates:** Caddy renews the 6-day certificate automatically, so ports 80 and 443 must stay open.
* **Public IP address:** if it ever changes, run `update.sh` with the new address and send everyone a new link (`sg reset`).
* **Memory:** the Minecraft server gets 6 GB (`MC_MEMORY`) and ViaProxy up to 1 GB, out of 24 GB.
* **Idle reclamation:** Oracle may reclaim Always Free servers that stay almost idle for about a week. Use it regularly, or upgrade to Pay As You Go (with a €0 budget alert). **Check Oracle's current policy.**
* **Security:**
  * keep port 25565 limited to your own IP, or closed;
  * keep the allow-list on;
  * send invite links privately;
  * keep your private key safe;
  * install updates regularly.

## Test status

Tested before delivery, in a test environment rather than on Oracle:
* **Relay:** 19 automated tests passed. They cover:
  * sign-in, including a whole class on one network;
  * tickets;
  * forcing each player's name;
  * refusing wrong origins, missing tickets and other traffic;
  * removing players;
  * the website's own page scripts.

  A connection through the relay also reached a real Minecraft 26.4 server.
* **Website pages:** checked in a real browser (Chromium):
  * the invite link signs you in;
  * **Play Minecraft** opens the game with the right settings;
  * wrong and incomplete links, and signing out.

  This check was added after the first version got stuck on "Loading…" (a missing semicolon), which is now fixed.
* **Website front door:** the Caddy configuration was checked, and HTTPS on a bare IP address was tested with a local test certificate. This caught a bug that would have broken `https://<PUBLIC_IP>`; it is fixed.
* **Containers:** the relay and ViaProxy containers build. The relay container ran with the same file permissions as on the server.

**Not tested yet.** These are first tried on your server, so please report the results:
* the Let's Encrypt certificate for the IP address;
* ViaProxy translating between 1.21.4 and 26.4 during play;
* the mcraft.fun browser client with this relay;
* school MacBooks on the school network.
