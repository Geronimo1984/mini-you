#!/bin/zsh
# Собрать игру и desktop/build/mini-you.app. Установка — скопировать приложение в «Программы».
set -e
cd "$(dirname "$0")"
export PATH="$HOME/.local/node/bin:$PATH"
# VITE_TEST=1 — тестовая сборка для хозяйки: бесконечные монеты и всё открыто. Для других — MINI_TEST=0 ./build.sh
(cd .. && VITE_TEST="${MINI_TEST:-1}" npm run build)
APP="build/mini-you.app"
rm -rf build && mkdir -p "$APP/Contents/MacOS" "$APP/Contents/Resources" build/icon.iconset
swiftc -O main.swift -target "$(uname -m)-apple-macos13.3" -o "$APP/Contents/MacOS/mini-ty" &
P1=$!
swiftc icon.swift -o build/icon-tool && build/icon-tool icons/icon-1024.png build/icon.iconset
wait $P1
iconutil -c icns build/icon.iconset -o "$APP/Contents/Resources/icon.icns"
cp Info.plist "$APP/Contents/Info.plist"
cp -R ../dist "$APP/Contents/Resources/game"
codesign --force --sign - "$APP"
rm -rf build/icon.iconset build/icon-tool
echo "готово: desktop/$APP"
