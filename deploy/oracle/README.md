# ScotchGambit on Oracle Cloud (Always Free): Windows guide

This guide sets up ScotchGambit from a **Windows 10/11 PC**:

* **Phase 1:** an **official, unmodified Minecraft 26.4 server** on a free Oracle Cloud ARM machine, tested with desktop Minecraft on your PC.
* **Phase 2:** a **website** where students sign in with their Minecraft name and a password, press **Play** and join that server **in the browser**, for example on school MacBooks, without installing anything. You approve every new player on an admin page.

Your PC is only used to **set up and manage** the server. The server itself runs in Oracle's data centre.

**Already finished phase 1?** Go straight to [Phase 2](#phase-2-play-in-the-browser).

> **Offline mode.** The school network blocks Microsoft's login page, so the server runs in offline mode (`MC_ONLINE_MODE=FALSE`). Microsoft does not check players. Instead, **you personally verify that every player owns Minecraft Java Edition** before giving access (see [Licence checks](#licence-checks-offline-mode)). In offline mode anyone can claim any username, so the game port must **never be open to the whole internet**. Only you can reach it directly, from your own IP address. Browser players only come in through the ScotchGambit website, which checks their password and **fixes their in-game name**.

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
| H | Sign in and play in the browser | Browser |
| I | Test on a school MacBook | School |
| J | Approve students | Browser |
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

   At the end it asks for **your Minecraft name** (exactly as in the game, capital letters included) and a **password for the website**, twice. Nothing appears on the screen while you type the password; that is normal. This makes your own account: you are the **admin**, and you are put on the server's allow-list.

   The first start downloads the official 26.4 server from Mojang and generates the world, which takes a few minutes. To watch it, run `docker compose logs -f mc` and wait for `Done (…)! For help, type "help"`, then press **Ctrl+C**. This only stops *watching* the log; the server keeps running.

## Step F: phase 1 test (your PC)

1. You are already on the allow-list (step E made your account). If you skipped that question, make your account now:

   ```bash
   cd /opt/scotchgambit && docker compose exec relay sg admin
   ```

   > Don't use `rcon-cli whitelist add` to add players. On an offline-mode 26.4 server, that command stores the wrong player ID for names with capital letters, and the player is still refused. The website's admin page (and `sg`) write the correct ID.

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

1. A student opens `https://<PUBLIC_IP>`, presses **Request access**, and types their Minecraft name and a password they make up for this website.
2. You check that they own Minecraft Java Edition, then press **Approve** on the admin page, `https://<PUBLIC_IP>/admin`.
3. The student signs in with their name and password and presses **Play Minecraft**. The browser opens **minecraft-web-client** on **mcraft.fun**. This is an open-source Minecraft *client* that runs in the browser (MIT licence, by zardoy and contributors).
4. The client connects back to your server through `wss://<PUBLIC_IP>/mc` with a short-lived ticket.
5. On the server, the **relay** checks the ticket and sets the player's name (players can't pick another name). **ViaProxy** then translates between the client's Minecraft version (1.21.4) and 26.4, and the **official 26.4 server** runs the game.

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
   * waits until `https://<PUBLIC_IP>` works with a real **Let's Encrypt** certificate. These certificates are valid for 6 days, and Caddy renews them automatically;
   * the first time, asks for **your Minecraft name** (exactly as in the game, capital letters included) and a **password for the website**, twice. Nothing appears on the screen while you type the password; that is normal. This is your own account, and you are the **admin**.

   The first run takes about 5 minutes. Continue when it ends with **The website is up** and the **Next** steps.

### Step H: sign in and play

1. Open `https://<PUBLIC_IP>` in Chrome, Edge or Safari. Sign in with your Minecraft name and the password from step G.
2. Press **Play Minecraft**. The game opens on mcraft.fun and connects to ScotchGambit. If it shows a server screen instead, press **Connect**, and don't change the address. The first load downloads the game client and textures and can take a minute.
3. To make yourself operator: while you are in the game, open the admin page in another tab (the **Admin page** link on the start page, or `https://<PUBLIC_IP>/admin`) and press **Make operator** next to your name.

If something goes wrong:

| What you see | What to do |
|---|---|
| A certificate warning on `https://<PUBLIC_IP>` | Don't click through. Send me the output of `docker compose logs --tail 50 caddy` |
| "Wrong name or password" | Check the name. Forgot your password? On the server run `cd /opt/scotchgambit && docker compose exec relay sg admin` and choose a new one |
| "Too many wrong passwords" | Wait 15 minutes, then try again |
| The game can't connect, or keeps loading | Send me the output of `docker compose logs --tail 50 relay viaproxy` |
| Kicked with "not white-listed" | Run `docker compose exec relay sg fix-whitelist`, then try again |

### Step I: test on a school MacBook

Before inviting students, try it once on a school MacBook, **on the school network**:

1. Open `https://<PUBLIC_IP>` and sign in. Some school filters block websites that are a bare IP address. If yours does, use a domain name (see [Using a domain name](#using-a-domain-name-optional)).
2. Press **Play Minecraft**. If the school blocks **mcraft.fun**, the game can't load. Ask the school's IT, in writing, to allow `mcraft.fun` (the game client) and your server's address.
3. Play for a few minutes and note how smooth it feels.

### Step J: approve students

1. Give students the address `https://<PUBLIC_IP>`. They press **Request access** and type their **exact** Minecraft name and a password they make up. Tell them not to use the password of their Microsoft account.
2. Check their licence in person (see [Licence checks](#licence-checks-offline-mode)).
3. Open the admin page, `https://<PUBLIC_IP>/admin`, and press **Approve** next to their name. They can now sign in and play. If the name is not exactly the name in their launcher, press **Turn down** and ask them to request again with the right name.

On the admin page you can also:
* **New password:** for a student who forgot theirs. The page shows a temporary password once; tell it to the student in person. They can change it after signing in (**Change password** on the start page).
* **Remove:** takes a player off the server at once (they are kicked and can no longer sign in).
* **Make operator:** gives a player who is in the game all game commands. Only for people you trust.

Students stay signed in for 12 hours (a school day); after that they sign in again.

The same can be done with commands on the server, in `/opt/scotchgambit`:

| Task | Command |
|---|---|
| List players and requests | `docker compose exec relay sg list` |
| Who is online now | `docker compose exec relay sg online` |
| Approve a request | `docker compose exec relay sg approve <Name>` |
| New temporary password | `docker compose exec relay sg password <Name>` |
| Remove a player or request | `docker compose exec relay sg remove <Name>` |
| Your own account (new password) | `docker compose exec relay sg admin` |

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

3. Tell everyone the new address. Accounts and passwords stay the same; everyone just signs in once more on the new address.

---

## Step K: report back

Tell me in chat:
* whether `update.sh` ended with **The website is up**;
* whether you could play in the browser, how smooth it felt, and the `tick query` result;
* what happened on the school MacBook, on the school network;
* any error messages, pasted in full.

**Never paste** passwords (including the website passwords), private keys or card details.

---

## Licence checks (offline mode)

Before giving anyone access:
1. Ask the student to show you, **in person**, the Minecraft Launcher **signed in with Java Edition owned**, or their profile at minecraft.net.
2. Check that the name in their request on the admin page is **exactly** the name in their launcher, capital letters included.
3. Record only what you need: Minecraft username, date, "licence seen: yes". **Do not** collect emails, Microsoft passwords, screenshots of payment details or other personal data.
4. Press **Approve** on the admin page, which also adds them to the allow-list.
5. Remove access when someone leaves or can no longer show a licence: **Remove** on the admin page.

Under GDPR in Belgium, children under **13** need parental consent for online accounts. Keep that in mind before approving younger students.

## Privacy

* **What your server stores:**
  * `relay-data/players.json`: Minecraft names, a scrambled (hashed with scrypt) form of each password, and dates. Passwords themselves are never stored, so nobody can read them, not even you;
  * `relay-data/session.key`: a random key that signs the sign-in cookies;
  * the Minecraft server's own files: allow-list, world, and logs with names and chat;
  * the backups.

  No emails are stored. The relay does not log IP addresses, and the Minecraft server only sees ViaProxy's internal address. The website (Caddy) keeps no access log, although its error messages can include an IP address. Container logs are capped at 30 MB per service.
* **Cookie:** one cookie (`sg_session`) that keeps a player signed in for 12 hours. It is needed for the site to work and is not used for tracking.
* **Third party:** mcraft.fun receives the player's Minecraft name and ticket in the Play link, plus normal web traffic such as their IP address, and uses analytics. Mention this in the privacy notice for students and parents.

## Everyday commands

These are run on the server, after logging in with `ssh` from PowerShell:

| Task | Command |
|---|---|
| Go to the server folder | `cd /opt/scotchgambit` |
| Is everything running? | `docker compose ps` |
| Watch the game log | `docker compose logs -f mc` (Ctrl+C to stop watching) |
| Watch the website logs | `docker compose logs -f caddy relay viaproxy` |
| Players | The admin page `https://<PUBLIC_IP>/admin`, or `docker compose exec relay sg list` (also `approve`, `password`, `remove`, `online`, `admin`) |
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
* **Public IP address:** if it ever changes, run `update.sh` with the new address and tell everyone the new address.
* **Memory:** the Minecraft server gets 6 GB (`MC_MEMORY`) and ViaProxy up to 1 GB, out of 24 GB.
* **Idle reclamation:** Oracle may reclaim Always Free servers that stay almost idle for about a week. Use it regularly, or upgrade to Pay As You Go (with a €0 budget alert). **Check Oracle's current policy.**
* **Security:**
  * keep port 25565 limited to your own IP, or closed;
  * keep the allow-list on;
  * approve only players whose licence you have seen, and give temporary passwords in person;
  * keep your private key and your admin password safe;
  * install updates regularly.

## Test status

Tested before delivery, in a test environment rather than on Oracle:
* **Relay and accounts:** 41 automated tests passed. They cover:
  * sign-in with name and password: wrong passwords, unknown names, forged cookies;
  * requests that wait for approval, approving, turning down, removing, new passwords and changing your own password;
  * a password reset or removal signing the player out everywhere, including a running game;
  * limits on wrong passwords per name and per network, while a whole class on one network can still sign in;
  * only the admin can use the admin page;
  * tickets, forcing each player's name, and refusing wrong origins, missing tickets and other traffic;
  * the `sg` command, including converting the player list of the old invite-link version;
  * the website's own page scripts.

  An earlier version of the relay reached a real Minecraft 26.4 server through the same connection code, which has not changed since.
* **Website pages:** checked in a real browser (Chromium), light and dark, and at phone width:
  * Request access, then sign-in refused until approved;
  * the admin approving on the admin page;
  * the student signing in and **Play Minecraft** opening the game with the right settings;
  * a new password from the admin signing the student out, and changing a password;
  * a student who opens `/admin` sees nothing of it.
* **Admin account in a terminal:** `sg admin` was run in a real terminal, also through `docker exec`: the password stays invisible while typing, and the account works.
* **Website front door:** the Caddy configuration was checked, and HTTPS on a bare IP address was tested with a local test certificate. This caught a bug that would have broken `https://<PUBLIC_IP>`; it is fixed.
* **Containers:** the relay and ViaProxy containers build. The relay container ran with the same file permissions as on the server.

**Not tested yet.** These are first tried on your server, so please report the results:
* the Let's Encrypt certificate for the IP address;
* ViaProxy translating between 1.21.4 and 26.4 during play;
* the mcraft.fun browser client with this relay;
* school MacBooks on the school network.
