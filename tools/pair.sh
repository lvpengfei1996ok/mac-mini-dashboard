#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
if [ ! -s .runtime/panel-key ]; then
  echo '请先启动服务，等终端显示 Panel listening 后重试。' >&2
  exit 1
fi
host=${PANEL_HOST:-$(/usr/sbin/scutil --get LocalHostName).local}
swift tools/pair.swift "$host" "${PORT:-8787}"
echo '配对二维码已保存到 .runtime/pair.png，请只用自己的设备扫码。'
if [ "${1:-}" != "--no-open" ]; then
  open .runtime/pair.png
fi
