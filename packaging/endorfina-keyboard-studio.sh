#!/usr/bin/bash
set -euo pipefail

APP_DIR="/usr/lib64/endorfina-keyboard-studio"
exec "${APP_DIR}/endorfina-keyboard-studio" --ozone-platform-hint=auto "$@"
