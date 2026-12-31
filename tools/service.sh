#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
label=local.shanshi.mac-mini-dashboard
target="$HOME/Library/LaunchAgents/$label.plist"
domain="gui/$(id -u)"
case "${1:-status}" in
 install)
  mkdir -p "$HOME/Library/LaunchAgents" .runtime
  if [ -e "$target" ] && ! grep -Fqs "$PWD/server.js" "$target"; then echo '存在其他同名服务，已停止安装'; exit 1; fi
  if [ ! -x .runtime/sensors ] || [ ! -f .runtime/sampler.node ] || [ tools/sensors.c -nt .runtime/sampler.node ] || [ tools/sampler.h -nt .runtime/sampler.node ]; then
   sh tools/build-sensors.sh || echo '传感器编译失败，将继续启动基础面板。'
  fi
  cat > "$target" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>ProgramArguments</key><array><string>$(command -v node)</string><string>$PWD/server.js</string></array>
<key>WorkingDirectory</key><string>$PWD</string>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><true/>
<key>ThrottleInterval</key><integer>15</integer>
<key>StandardOutPath</key><string>$PWD/.runtime/server.log</string>
<key>StandardErrorPath</key><string>$PWD/.runtime/errors.log</string>
</dict></plist>
XML
  plutil -lint "$target"
  launchctl bootout "$domain/$label" 2>/dev/null || true
  launchctl bootstrap "$domain" "$target";;
 restart) launchctl kickstart -k "$domain/$label";;
 stop) launchctl bootout "$domain/$label";;
 status) launchctl print "$domain/$label";;
 *) echo 'install | restart | stop | status';exit 1;;
esac
