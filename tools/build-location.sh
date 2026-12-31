#!/bin/sh
set -eu
umask 077
cd "$(dirname "$0")/.."
app="面板定位.app/Contents"
mkdir -p "$app/MacOS" .runtime
cat > "$app/Info.plist" <<'XML'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>local.shanshi.mac-mini-dashboard.location</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleName</key><string>面板定位</string>
<key>CFBundleExecutable</key><string>Locator</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>LSUIElement</key><true/>
<key>NSLocationUsageDescription</key><string>为同一局域网的 iPad 面板获取本地天气，仅保存约 5 公里精度的位置，使用 Open-Meteo 获取预报。</string>
<key>NSLocationWhenInUseUsageDescription</key><string>为 iPad 面板获取所在城市的天气，仅使用粗略位置。</string>
</dict></plist>
XML
clang -Wno-deprecated-declarations -fobjc-arc -framework Cocoa -framework CoreLocation tools/location.m -o "$app/MacOS/Locator"
codesign -s - --force "面板定位.app"
