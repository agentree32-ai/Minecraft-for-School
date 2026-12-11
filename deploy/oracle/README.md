# ScotchGambit test server on Oracle Cloud (Always Free)

This sets up **phase 1** of the route E test: an **official, unmodified Minecraft 26.4 server** on a free Oracle Cloud ARM machine.

**Offline mode.** The school network blocks Microsoft's login page, so the server runs in offline mode (`MC_ONLINE_MODE=FALSE`). Microsoft does not check players. Instead **the admin personally verifies that every player owns Minecraft Java Edition** before granting access (see *Licence checks*). In offline mode anyone can claim any username, so the server must **never be reachable directly from the internet**. Only you can reach it during phase 1, and only the ScotchGambit relay can reach it in phase 2.

* Phase 1 is proved by connecting with **your desktop Minecraft 26.4**.
* Phase 2 adds the browser relay and client. It is done after phase 1 works.

Oracle's free-tier terms change. Check the current limits on Oracle's site. The figures below were correct to the best of our knowledge in December 2026.

---

## Step A: create the Oracle account (you)

1. Go to `oracle.com/cloud/free` and sign up for **Oracle Cloud Free Tier**.
2. **Home region:** pick the one nearest the school. **It cannot be changed later**, and free machines can only be created there.
3. A payment card is needed for identity verification. Always Free resources are not charged.
4. Turn on multi-factor authentication. **Never share your password, keys or card details**, including in a chat.

## Step B: create an SSH key (on your Mac)

```bash
ssh-keygen -t ed25519 -f ~/.ssh/scotchgambit_oracle
```

Copy the *public* key (`~/.ssh/scotchgambit_oracle.pub`) when asked in step C. The private key never leaves your Mac.

## Step C: create the free virtual machine

In the Oracle console, go to **Compute → Instances → Create instance**:

| Setting | Value |
|---|---|
| Name | `scotchgambit-test` |
| Image | **Canonical Ubuntu 24.04** (aarch64) |
| Shape | **Ampere → VM.Standard.A1.Flex**, **4 OCPU, 24 GB memory** (the whole Always Free allowance) |
| Networking | Create a new VCN with a public subnet; **assign a public IPv4 address** |
| SSH keys | Paste the public key from step B |
| Boot volume | Default (about 47–50 GB). Always Free covers up to 200 GB of block storage in total |

If you see **"Out of capacity"**, try another availability domain or try again later. This is common for free ARM machines.

## Step D: open the network ports

In the console, go to **Networking → Virtual cloud networks → (your VCN) → Security Lists → Default → Add ingress rules**:

| Source | Protocol / port | Purpose |
|---|---|---|
| Your own IP `/32` (already open to all by default; narrowing it is safer) | TCP 22 | SSH |
| **Your own IP `/32` only** | TCP 25565 | Minecraft, phase 1 desktop test only. **Never `0.0.0.0/0` in offline mode.** Remove after phase 1 |
| `0.0.0.0/0` | TCP 80, 443 | Browser relay with HTTPS (phase 2) |

Oracle's Ubuntu images also have a **host firewall** that blocks these ports. `setup.sh` opens them.

## Step E: install and start the server

From your Mac:

```bash
scp -i ~/.ssh/scotchgambit_oracle -r deploy/oracle ubuntu@<PUBLIC_IP>:~/scotchgambit-setup
```

```bash
ssh -i ~/.ssh/scotchgambit_oracle ubuntu@<PUBLIC_IP>
```

On the VM:

```bash
bash ~/scotchgambit-setup/setup.sh
```

Log out and back in, then:

```bash
cd /opt/scotchgambit && nano .env
```

* Set `MC_WHITELIST` to your Minecraft username.
* Set `MC_EULA=TRUE` **only after you have read and accepted** the Minecraft EULA (aka.ms/MinecraftEULA). Accepting the EULA is your decision; ScotchGambit's scripts never accept it for you.

```bash
docker compose up -d && docker compose logs -f mc
```

Wait for `Done (…)! For help, type "help"`. The first start downloads the official 26.4 server from Mojang and generates the world, which takes a few minutes.

## Step F: phase 1 test

1. On a computer with Minecraft Java 26.4, go to **Multiplayer → Add server** and enter `<PUBLIC_IP>`.
2. Join, walk around, break and place blocks.
3. Note the in-game lag and the server's TPS. To read the TPS, run `docker exec scotchgambit-mc rcon-cli tick query` (if the command exists in 26.4) or watch the logs for "Can't keep up".

## Step G: report back

Tell me in chat (no passwords):
* whether the server started and you could join;
* rough lag or TPS observations;
* which Oracle region you chose.

Then we do **phase 2**:
* the relay (WebSocket on 443 with a free HTTPS certificate);
* the browser client;
* the version-bridging proxy, with **Microsoft authentication kept on**.

---

## Licence checks (offline mode)

Before giving anyone access:
1. Ask the student to show you, in person, the **Minecraft Launcher signed in with Java Edition owned** (for example the profile page at minecraft.net).
2. Record only what you need: their ScotchGambit username, their Minecraft username, the date and "licence seen: yes". **Do not** collect screenshots of emails, passwords or payment details.
3. Then add them to the allow-list (and later approve their ScotchGambit account).
4. Remove access if someone leaves or can no longer show a licence.

If the `WHITELIST` setting does not let someone in (offline-mode UUIDs differ from online ones), add them from the server console:

```bash
docker exec scotchgambit-mc rcon-cli whitelist add <minecraft-username>
```

## Operating notes

* **Backups:** every 6 h into `/opt/scotchgambit/backups`, kept for 7 days.
* **Stop or start:** `docker compose stop` / `docker compose start` in `/opt/scotchgambit`.
* **Memory:** the server gets 6 GB (`MC_MEMORY`). The machine has 24 GB, so several worlds can run later.
* **Idle reclamation:** Oracle may reclaim Always Free instances that stay almost idle for a week. Upgrading the account to "Pay As You Go" is reported to stop this while still using free resources. **Check Oracle's current policy**, and set a budget alert at €0 if you upgrade.
* **Security:** keep the allow-list on, keep online mode on, and update with `sudo apt-get upgrade` plus `docker compose pull && docker compose up -d`.
