#!/usr/bin/env bash
# ScotchGambit test server setup for an Oracle Cloud Always Free Ubuntu 24.04 (aarch64) VM.
# Run on the VM as the default 'ubuntu' user:  bash setup.sh
# Safe to re-run.
set -euo pipefail
DIR=/opt/scotchgambit

echo "== 1/5 System updates"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y

echo "== 2/5 Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "== 3/5 Host firewall (Oracle Ubuntu images block most ports in iptables)"
for p in 25565 80 443; do
  if ! sudo iptables -C INPUT -p tcp --dport "$p" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 5 -p tcp -m state --state NEW --dport "$p" -j ACCEPT
  fi
done
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
sudo netfilter-persistent save

echo "== 4/5 Files in $DIR"
sudo mkdir -p "$DIR"
sudo chown "$USER":"$USER" "$DIR"
cp -n "$(dirname "$0")/docker-compose.yml" "$DIR/" 2>/dev/null || true
cp -n "$(dirname "$0")/.env.example" "$DIR/.env" 2>/dev/null || true

echo "== 5/5 Next steps"
cat <<MSG
Setup done. Now:
  1. Log out and back in (so the docker group applies).
  2. cd $DIR && nano .env   -> set MC_WHITELIST to your Minecraft username,
     and MC_EULA=TRUE only if you accept the Minecraft EULA (https://aka.ms/MinecraftEULA).
  3. docker compose up -d && docker compose logs -f mc
     Wait for: Done (...)! For help, type "help"
MSG
