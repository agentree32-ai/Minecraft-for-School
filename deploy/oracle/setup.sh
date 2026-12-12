#!/usr/bin/env bash
# ScotchGambit server setup for an Oracle Cloud Always Free Ubuntu 24.04 (aarch64) VM.
# Fresh server: run on the VM as the default 'ubuntu' user:  bash setup.sh <PUBLIC_IP>
# Safe to re-run. Already set up? Use update.sh instead (it keeps your settings and world).
set -euo pipefail
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DIR=/opt/scotchgambit

echo "== 1/4 System updates"
sudo apt-get update -y
sudo DEBIAN_FRONTEND=noninteractive apt-get upgrade -y

echo "== 2/4 Docker"
if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER"
fi

echo "== 3/4 Host firewall (Oracle Ubuntu images block most ports in iptables)"
for p in 25565 80 443; do
  if ! sudo iptables -C INPUT -p tcp -m state --state NEW --dport "$p" -j ACCEPT 2>/dev/null; then
    sudo iptables -I INPUT 5 -p tcp -m state --state NEW --dport "$p" -j ACCEPT
  fi
done
sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent
sudo netfilter-persistent save

echo "== 4/4 Files in $DIR"
NO_START=1 bash "$SRC/update.sh" "${1:-}"

cat <<MSG

Setup done. Now:
  1. Log out and back in (so the docker group applies).
  2. cd $DIR && nano .env
     Set MC_EULA=TRUE only if you accept the Minecraft EULA (https://aka.ms/MinecraftEULA).
  3. bash $SRC/update.sh
     This builds and starts everything: the Minecraft server and the website.
MSG
