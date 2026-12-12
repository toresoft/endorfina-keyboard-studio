#!/usr/bin/env bash
# Launcher per AppImage e archivio tar.gz: il binario è in un percorso relativo a questo script.
set -euo pipefail

HERE="$(dirname "$(readlink -f "$0")")"
FLAGS=(--ozone-platform-hint=auto)

# Senza installazione chrome-sandbox non può essere setuid: Chromium usa allora il sandbox basato
# sui namespace utente. Dove il sistema li vieta (es. Ubuntu 24.04 con AppArmor) serve --no-sandbox.
if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" = "1" ] \
  || [ "$(cat /proc/sys/kernel/unprivileged_userns_clone 2>/dev/null || echo 1)" = "0" ]; then
  FLAGS+=(--no-sandbox)
fi

exec "${HERE}/@REL_BIN@" "${FLAGS[@]}" "$@"
