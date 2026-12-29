#!/bin/bash
set -euo pipefail

# MongoDB exige une clé interne pour un replica set avec authentification.
# Le volume est propre à cette instance. Ne jamais régénérer une clé existante.
key=/data/db/.doniso-rs-key
if [[ ! -s "$key" ]]; then
  umask 077
  openssl rand -base64 756 > "$key.tmp"
  chown mongodb:mongodb "$key.tmp"
  chmod 400 "$key.tmp"
  mv "$key.tmp" "$key"
fi
exec /usr/local/bin/docker-entrypoint.sh mongod --replSet rs0 --keyFile "$key" --bind_ip_all
