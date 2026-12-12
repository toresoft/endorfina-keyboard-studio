#!/usr/bin/env bash
# Installa la regola udev che dà accesso alle tastiere Endorfy senza root (richiede sudo).
set -euo pipefail

HERE="$(dirname "$(readlink -f "$0")")"
sudo install -m 0644 "${HERE}/udev/@UDEV_RULE_NAME@" /etc/udev/rules.d/@UDEV_RULE_NAME@
sudo udevadm control --reload-rules
sudo udevadm trigger --subsystem-match=hidraw
sudo udevadm trigger --subsystem-match=usb --attr-match=idVendor=3299
echo "Regola udev installata: ricollega la tastiera se l'app non la vede ancora."
