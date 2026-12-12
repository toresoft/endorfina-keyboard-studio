#!/usr/bin/env bash
# Launcher installato in /usr/bin dai pacchetti rpm e deb (APP_DIR dipende dal formato).
set -euo pipefail

APP_DIR="@APP_DIR@"
exec "${APP_DIR}/endorfina-keyboard-studio" --ozone-platform-hint=auto "$@"
