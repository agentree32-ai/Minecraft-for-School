# ScotchGambit test server on Oracle Cloud (Always Free): Windows guide

This guide sets up **phase 1** of the ScotchGambit test from a **Windows 10/11 PC**: an **official, unmodified Minecraft 26.4 server** on a free Oracle Cloud ARM machine.

* Your PC is only used to **set up and manage** the server. The server itself runs in Oracle's data centre.
* **Phase 1** is proved by joining with **desktop Minecraft 26.4 on your PC**.
* **Phase 2** adds the browser relay and the browser client. It is done after phase 1 works.

> **Offline mode.** The school network blocks Microsoft's login page, so the server runs in offline mode (`MC_ONLINE_MODE=FALSE`). Microsoft does not check players. Instead, **you personally verify that every player owns Minecraft Java Edition** before giving access (see [Licence checks](#licence-checks-offline-mode)). In offline mode anyone can claim any username, so the server must **never be reachable directly from the internet**. Only you can reach it during phase 1, and only the ScotchGambit relay can reach it in phase 2.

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
| F | Join and test | Minecraft on your PC |
| G | Report the results | Chat |

---

## Step 0: preparation

1. Get the school's approval **in writing**. A short email is enough.
2. Unzip `scotchgambit-oracle-setup.zip`, for example to `C:\ScotchGambit`. You should then have `C:\ScotchGambit\deploy\oracle\` containing `setup.sh`, `docker-compose.yml`, `.env.example` and this file.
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

## Step C: create the free virtual machine

In the Oracle console: **☰ menu → Compute → Instances → Create instance**.

| Setting | Value |
|---|---|
| Name | `scotchgambit-test` |
| Image | **Change image → Ubuntu → Canonical Ubuntu 24.04** (the **aarch64** build) |
| Shape | **Change shape → Ampere → VM.Standard.A1.Flex**, set **4 OCPU** and **24 GB memory**. Check that it is marked **"Always Free-eligible"** |
| Networking | **Create new virtual cloud network** with a **public subnet**; **Assign a public IPv4 address: Yes** |
| Add SSH keys | **Paste public keys** → paste the key from step B |
| Boot volume | Leave the default (about 47–50 GB; Always Free covers up to 200 GB in total) |

Click **Create**. After 1–2 minutes the instance shows **Running**. Copy its **Public IP address**; it is written `<PUBLIC_IP>` below.

**"Out of capacity"?** This is common for free ARM machines:
* change the **availability domain** (AD-1/2/3) in the placement section and try again;
* try again at another time of day;
* or upgrade the account to **Pay As You Go**. This is reported to help, and Always Free resources stay free. If you upgrade, set a **budget alert at €0** under Billing → Budgets.

## Step D: open the network ports

First find **your own public IP**: search "what is my IP" in your browser and write it down, for example `81.82.83.84`.

In the console: **☰ → Networking → Virtual cloud networks → (your VCN) → Security Lists → Default Security List → Add Ingress Rules**. Add these rules:

| Source CIDR | IP protocol | Destination port | Purpose |
|---|---|---|---|
| `YOUR.IP.ADDRESS/32` | TCP | 22 | SSH. Then **delete** the existing 22 rule for `0.0.0.0/0` |
| `YOUR.IP.ADDRESS/32` | TCP | 25565 | Minecraft, **phase 1 test only.** **Never `0.0.0.0/0` in offline mode.** Remove after phase 1 |
| `0.0.0.0/0` | TCP | 80 | Phase 2 (HTTPS certificate) |
| `0.0.0.0/0` | TCP | 443 | Phase 2 (browser relay) |

If your home IP changes (some providers change it now and then), update the two `/32` rules, or you will be locked out of SSH.

The server also has its own firewall; `setup.sh` opens the same ports there.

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
   bash ~/scotchgambit-setup/setup.sh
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

   * `MC_WHITELIST=YourMinecraftName`
   * `MC_EULA=TRUE`: set this **only after reading and accepting** the Minecraft EULA at aka.ms/MinecraftEULA. Accepting it is your decision; the scripts never accept it for you.
   * Leave `MC_ONLINE_MODE=FALSE`.
   * Save with **Ctrl+O**, **Enter**, then exit with **Ctrl+X**.

7. Start the server and watch the log:

   ```bash
   docker compose up -d && docker compose logs -f mc
   ```

   The first start downloads the official 26.4 server from Mojang and generates the world, which takes a few minutes. Wait for `Done (…)! For help, type "help"`, then press **Ctrl+C**. This only stops *watching* the log; the server keeps running.

## Step F: phase 1 test (your PC)

1. Open **Minecraft Java Edition 26.4** → **Multiplayer → Add Server** → Server Address: `<PUBLIC_IP>` → **Done** → **Join Server**.
2. Walk around, break and place blocks, and try a few minutes of normal play.
3. If you are refused with "not white-listed", add yourself on the server:

   ```bash
   docker exec scotchgambit-mc rcon-cli whitelist add YourMinecraftName
   ```

4. Measure server performance while you play:

   ```bash
   docker exec scotchgambit-mc rcon-cli tick query
   ```

   Ticks **under 50 ms** = smooth. Also look in the log for `Can't keep up!`.

## Step G: report back

Tell me in chat:
* whether the server started and you could join;
* how laggy it felt, and the `tick query` result;
* the region you chose;
* any error messages, pasted in full.

**Never paste** passwords, your private key or card details.

Then we do **phase 2**:
* the relay on port 443 with a free HTTPS certificate, which only lets in approved ScotchGambit accounts and **fixes each player's in-game name**;
* the browser client;
* the version-bridging proxy;
* closing port 25565.

---

## Licence checks (offline mode)

Before giving anyone access:
1. Ask the student to show you, **in person**, the Minecraft Launcher **signed in with Java Edition owned**, or their profile at minecraft.net.
2. Record only what you need: ScotchGambit username, Minecraft username, date, "licence seen: yes". **Do not** collect emails, passwords, screenshots of payment details or other personal data.
3. Add them to the allow-list:

   ```bash
   docker exec scotchgambit-mc rcon-cli whitelist add <minecraft-username>
   ```

4. Remove access when someone leaves or can no longer show a licence:

   ```bash
   docker exec scotchgambit-mc rcon-cli whitelist remove <minecraft-username>
   ```

Under GDPR in Belgium, children under **13** need parental consent for online accounts. Keep that in mind before creating ScotchGambit accounts for younger students.

## Everyday commands

These are run on the server, after logging in with `ssh` from PowerShell:

| Task | Command |
|---|---|
| Go to the server folder | `cd /opt/scotchgambit` |
| Is it running? | `docker compose ps` |
| Watch the log | `docker compose logs -f mc` (Ctrl+C to stop watching) |
| Stop / start | `docker compose stop` / `docker compose start` |
| Server console command | `docker exec scotchgambit-mc rcon-cli <command>` |
| Update the system | `sudo apt-get update && sudo apt-get upgrade -y` |
| Update the server images | `docker compose pull && docker compose up -d` |
| Log out of the server | `exit` |

## Operating notes

* **Backups:** automatic every 6 hours into `/opt/scotchgambit/backups`, kept for 7 days. To copy the newest backups to your PC, run this in PowerShell:

  ```powershell
  scp -i "$env:USERPROFILE\.ssh\scotchgambit_oracle" -r ubuntu@<PUBLIC_IP>:/opt/scotchgambit/backups C:\ScotchGambit\backups
  ```

* **Memory:** the server gets 6 GB (`MC_MEMORY`) out of 24 GB, leaving room for more worlds later.
* **Idle reclamation:** Oracle may reclaim Always Free servers that stay almost idle for about a week. Use it regularly, or upgrade to Pay As You Go (with a €0 budget alert). **Check Oracle's current policy.**
* **Security:**
  * keep port 25565 limited to your IP, then closed after phase 1;
  * keep the allow-list on;
  * keep your private key safe;
  * install updates regularly.
