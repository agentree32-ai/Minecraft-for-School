#!/usr/bin/env bash
# ScotchGambit: install or update the server files in /opt/scotchgambit, including phase 2
# (play in the browser), then build and start everything.
# Keeps your .env settings, your world and your backups.
#
# Run it on the VM as the normal 'ubuntu' user (not with sudo), from the folder you copied:
#   bash ~/scotchgambit-phase2/update.sh <PUBLIC_IP>
# <PUBLIC_IP> is the server's public IP address from the Oracle console, or a domain name that
# points to it. Safe to run again, for example after copying newer files.
set -euo pipefail

SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR=/opt/scotchgambit
ENV_FILE="$DIR/.env"
STAMP="$(date +%Y%m%d-%H%M%S)"
WHERE_IP="Oracle console: Compute > Instances > your instance > Public IP address"

say()  { printf '\n== %s\n' "$*"; }
note() { printf '   %s\n' "$*"; }
die()  { printf '\nSTOPPED: %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -ne 0 ] || die "run this as the normal 'ubuntu' user, without sudo:  bash $0 <PUBLIC_IP>"
for f in docker-compose.yml Caddyfile .env.example relay/package.json relay/Dockerfile viaproxy/Dockerfile; do
  [ -e "$SRC/$f" ] || die "$SRC/$f is missing. Copy the whole folder to the server and run update.sh from there."
done

# Work out and check the server address first, so a wrong argument changes nothing.
env_get() { # KEY: prints the value of the last KEY= line, without quotes or a trailing comment
  local v
  v="$(grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -n 1 || true)"
  v="${v#*=}"; v="${v%$'\r'}"
  v="${v%%[[:space:]]#*}"
  v="${v%"${v##*[![:space:]]}"}"
  v="${v#\"}"; v="${v%\"}"; v="${v#\'}"; v="${v%\'}"
  printf '%s' "$v"
}
env_set() { # KEY VALUE: replaces the KEY= line(s), or adds one
  if grep -qE "^$1=" "$ENV_FILE"; then
    sed -i -E "s|^$1=.*|$1=$2|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
}

host="${1:-$(env_get SITE_HOST)}"
if [ -z "$host" ]; then
  host="$(curl -fsS --max-time 10 https://checkip.amazonaws.com 2>/dev/null | tr -d '[:space:]' || true)"
  [ -z "$host" ] || note "no address given; this server's public IP address seems to be $host"
fi
host="${host#http://}"; host="${host#https://}"; host="${host%%/*}"
host="$(printf '%s' "$host" | tr '[:upper:]' '[:lower:]')"
[ -n "$host" ] || die "give the server's public IP address:  bash $0 <PUBLIC_IP>   ($WHERE_IP)"
octet='(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])'
if [[ "$host" =~ ^($octet\.){3}$octet$ ]]; then
  if [[ "$host" =~ ^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2[0-9]|3[01])\.|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])\.) ]]; then
    die "$host is a private address. Use the PUBLIC IP address ($WHERE_IP), not the 10.x address Ubuntu shows."
  fi
elif ! [[ "$host" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]]; then
  die "\"$host\" is not an IPv4 address or a domain name. Use the public IP address ($WHERE_IP)."
fi

# ---------------------------------------------------------------------------------------------
say "1/5 Copying the files to $DIR"
if [ ! -d "$DIR" ]; then
  sudo mkdir -p "$DIR"
  sudo chown "$(id -u):$(id -g)" "$DIR"
fi
[ -w "$DIR" ] || die "$DIR is not writable for $(whoami). Fix it with:  sudo chown $(whoami): $DIR"

old_whitelist_off=0
if [ -f "$DIR/docker-compose.yml" ] && grep -qiE 'ENABLE_WHITELIST: *"?FALSE' "$DIR/docker-compose.yml"; then
  old_whitelist_off=1
fi

put_file() { # name: copy one file, keeping a dated copy of an older, different version
  local src="$SRC/$1" dst="$DIR/$1"
  [ "$src" -ef "$dst" ] && return 0
  if [ -f "$dst" ] && ! cmp -s "$src" "$dst"; then
    cp -p "$dst" "$dst.bak-$STAMP"
    note "kept your old $1 as $1.bak-$STAMP"
  fi
  cp "$src" "$dst"
}
put_dir() { # name: replace a program folder (they hold no data)
  local name="${1:?}"
  [ "$SRC/$name" -ef "$DIR/$name" ] && return 0
  rm -rf "${DIR:?}/$name.new"
  cp -r "$SRC/$name" "$DIR/$name.new"
  rm -rf "$DIR/$name.new/node_modules" "$DIR/$name.new/data"
  rm -rf "${DIR:?}/$name"
  mv "$DIR/$name.new" "$DIR/$name"
}
put_file docker-compose.yml
put_file Caddyfile
put_file .env.example
put_dir relay
put_dir viaproxy
note "ok"

# ---------------------------------------------------------------------------------------------
say "2/5 RCON password and data folders"
random_hex() { openssl rand -hex 24 2>/dev/null || od -An -N24 -tx1 /dev/urandom | tr -d ' \n'; }
mkdir -p "$DIR/secrets" "$DIR/relay-data" "$DIR/backups"
chmod 700 "$DIR/secrets"
if ! sudo test -s "$DIR/secrets/rcon_password"; then
  (umask 077; random_hex | tr -d '\n' > "$DIR/secrets/rcon_password")
  note "created a random RCON password (secrets/rcon_password), shared by the server, backups and relay"
fi
# uid 1000 = the user the Minecraft server and the relay run as inside their containers
sudo chown 1000:1000 "$DIR/secrets/rcon_password" "$DIR/relay-data"
sudo chmod 600 "$DIR/secrets/rcon_password"
sudo chmod 700 "$DIR/relay-data"
note "ok"

# ---------------------------------------------------------------------------------------------
say "3/5 Settings in $ENV_FILE"
if [ ! -f "$ENV_FILE" ]; then
  cp "$SRC/.env.example" "$ENV_FILE"
  note "created .env from .env.example"
fi
# make sure the last line ends with a newline before adding lines
if [ -s "$ENV_FILE" ] && [ -n "$(tail -c1 "$ENV_FILE")" ]; then echo >> "$ENV_FILE"; fi

env_set SITE_HOST "$host"
note "SITE_HOST=$host"

profiles="$(env_get COMPOSE_PROFILES)"
case ",$profiles," in
  *,web,*) ;;
  *) env_set COMPOSE_PROFILES "${profiles:+$profiles,}web" ;;
esac
note "COMPOSE_PROFILES=$(env_get COMPOSE_PROFILES)  (starts the website, relay and ViaProxy)"

if [ -z "$(env_get MC_ENABLE_WHITELIST)" ]; then
  env_set MC_ENABLE_WHITELIST TRUE
  if [ "$old_whitelist_off" = 1 ]; then
    note "NOTE: your old docker-compose.yml had the whitelist turned off. It is ON again, because"
    note "approving players on the admin page now adds them to it automatically. To keep it off anyway"
    note "(not recommended), set MC_ENABLE_WHITELIST=FALSE in $ENV_FILE and run this script again."
  fi
fi

# ---------------------------------------------------------------------------------------------
say "4/5 Firewall on the server (ports 80 and 443 for the website)"
if command -v iptables >/dev/null; then
  changed=0
  for p in 80 443; do
    if ! sudo iptables -C INPUT -p tcp -m state --state NEW --dport "$p" -j ACCEPT 2>/dev/null; then
      sudo iptables -I INPUT 5 -p tcp -m state --state NEW --dport "$p" -j ACCEPT 2>/dev/null \
        || sudo iptables -I INPUT 1 -p tcp -m state --state NEW --dport "$p" -j ACCEPT
      changed=1
    fi
  done
  if [ "$changed" = 1 ] && command -v netfilter-persistent >/dev/null; then
    sudo netfilter-persistent save >/dev/null 2>&1 || true
  fi
fi
note "ok (Oracle's security list must also allow TCP 80 and 443 from 0.0.0.0/0)"

[ "${NO_START:-0}" = 1 ] && exit 0

# ---------------------------------------------------------------------------------------------
say "5/5 Building and starting (the first time takes a few minutes)"
eula="$(env_get MC_EULA)"
if [[ ! "$eula" =~ ^[Tt][Rr][Uu][Ee]$ ]]; then
  note "Not started: MC_EULA is not TRUE in $ENV_FILE."
  note "Read https://aka.ms/MinecraftEULA, set MC_EULA=TRUE only if you accept it, then run this again."
  exit 0
fi
if ! docker info >/dev/null 2>&1; then
  note "Docker can't be used from this login yet. Log out, log back in, and run this script again."
  exit 0
fi

cd "$DIR"
docker compose up -d --build
echo
docker compose ps

note "Waiting for the HTTPS certificate and the website (up to 3 minutes)..."
site_ok=0
for _ in $(seq 1 45); do
  # connect to this machine, but check the real certificate for $host
  if curl -fsS --max-time 5 --connect-to "::127.0.0.1:443" "https://$host/healthz" >/dev/null 2>&1; then
    site_ok=1
    break
  fi
  sleep 4
done

if [ "$site_ok" = 1 ]; then
  echo
  echo "The website is up: https://$host"
  # The game connection goes through ViaProxy: check that it accepts connections.
  vp_ok=0
  for _ in $(seq 1 30); do
    if docker compose exec -T viaproxy bash -c 'exec 3<>/dev/tcp/127.0.0.1/25568' >/dev/null 2>&1; then
      vp_ok=1
      break
    fi
    sleep 2
  done
  if [ "$vp_ok" = 0 ]; then
    note "WARNING: the game translator (ViaProxy) does not accept connections, so the game"
    note "can't connect yet. Send me the output of:  cd $DIR && docker compose logs --tail 40 viaproxy"
  fi
  if docker compose exec -T relay sg has-admin >/dev/null 2>&1; then
    note "Your admin account already exists."
  elif [ -t 0 ]; then
    say "Your own account for the website"
    note "You will be the admin: the one who approves new players."
    docker compose exec relay sg admin || note "Not finished. Do it later with:  cd $DIR && docker compose exec relay sg admin"
  else
    note "Make your own (admin) account with:  cd $DIR && docker compose exec relay sg admin"
  fi
  cat <<MSG

Next:
  1. Open https://$host in your browser, sign in with your Minecraft name and
     password, and press "Play Minecraft".
  2. Players open the same address and press "Request access". You approve them on
     https://$host/admin after checking that they own Minecraft Java Edition.
  Forgot your password? On this server run:  cd $DIR && docker compose exec relay sg admin
MSG
else
  cat <<MSG

Everything was started, but https://$host did not answer correctly yet.
Look at the website's log for the reason (Ctrl+C stops watching):
  cd $DIR && docker compose logs --tail 50 caddy relay
Common causes: TCP ports 80/443 are not open in Oracle's security list (from 0.0.0.0/0),
or SITE_HOST in .env is not this server's public IP address. Fix it, then run this script again.
MSG
fi
