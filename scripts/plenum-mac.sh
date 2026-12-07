#!/bin/bash
# ============================================================
#  Plenum für macOS – Installer & automatischer Updater
#
#  Installation (eine Zeile im Terminal):
#    curl -fsSL https://raw.githubusercontent.com/tobGat/plenum/main/scripts/plenum-mac.sh | bash
#
#  Danach liegt "Plenum" im Ordner ~/Programme (Applications).
#  Bei jedem Start wird auf eine neue Version geprüft und
#  bei Bedarf automatisch neu gebaut.
# ============================================================

set -uo pipefail

REPO="tobGat/plenum"
BRANCH="main"
APP_NAME="Plenum"
NODE_MAJOR="22"
SCRIPT_URL="https://raw.githubusercontent.com/$REPO/$BRANCH/scripts/plenum-mac.sh"

BASE="$HOME/Library/Application Support/Plenum-Mac"
NODE_DIR="$BASE/node"
SRC_DIR="$BASE/app"
VERSION_FILE="$BASE/installed-version"
LOG="$BASE/update.log"
LOCK="$BASE/.lock"
SELF="$BASE/plenum-mac.sh"
APP_BUNDLE="$HOME/Applications/$APP_NAME.app"

mkdir -p "$BASE"
export PATH="$NODE_DIR/bin:/usr/bin:/bin:/usr/sbin:/sbin"

# ---------- Hilfsfunktionen ----------
say()    { echo "▸ $*"; }

notify() {
  osascript - "$1" "$APP_NAME" >/dev/null 2>&1 <<'EOF' || true
on run argv
  display notification (item 1 of argv) with title (item 2 of argv)
end run
EOF
}

alert() {
  osascript - "$1" "$APP_NAME" >/dev/null 2>&1 <<'EOF' || true
on run argv
  display alert (item 2 of argv) message (item 1 of argv)
end run
EOF
}

fail() { echo "✖ $*" >&2; alert "$*"; exit 1; }

node_arch() {
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = "1" ]; then echo "arm64"; else echo "x64"; fi
}

# Einfache Sperre, damit nicht zwei Updates gleichzeitig laufen
acquire_lock() {
  if ! mkdir "$LOCK" 2>/dev/null; then
    # Sperre älter als 30 Minuten? Dann war es ein Absturz – aufräumen.
    if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +30 2>/dev/null)" ]; then
      rm -rf "$LOCK"; mkdir "$LOCK" || return 1
    else
      return 1
    fi
  fi
  trap 'rm -rf "$LOCK"' EXIT
}

# ---------- Node.js (privat, ohne Homebrew, ohne Admin-Rechte) ----------
install_node() {
  [ -x "$NODE_DIR/bin/node" ] && return 0
  say "Lade Node.js $NODE_MAJOR herunter …"
  local index="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  local line sum file tmp
  line=$(curl -fsSL "$index/SHASUMS256.txt" | grep "darwin-$(node_arch).tar.gz$") \
    || fail "Node.js konnte nicht gefunden werden. Besteht eine Internetverbindung?"
  sum=${line%% *}
  file=${line##* }
  tmp=$(mktemp -d)
  curl -fL --progress-bar "$index/$file" -o "$tmp/$file" || fail "Download von Node.js fehlgeschlagen."
  echo "$sum  $tmp/$file" | shasum -a 256 -c - >/dev/null 2>&1 || fail "Prüfsumme von Node.js stimmt nicht."
  rm -rf "$NODE_DIR"; mkdir -p "$NODE_DIR"
  tar -xzf "$tmp/$file" -C "$NODE_DIR" --strip-components 1 || fail "Entpacken von Node.js fehlgeschlagen."
  rm -rf "$tmp"
}

# ---------- Neueste Version ermitteln ----------
# Bevorzugt das neueste GitHub-Release; gibt es keins, den letzten Commit auf main.
json_field() {
  node -e 'let d="";process.stdin.on("data",c=>d+=c).on("end",()=>{try{const v=JSON.parse(d)[process.argv[1]];if(v)console.log(v)}catch(e){}})' "$1"
}

latest_ref() {
  local ref=""
  ref=$(curl -fsSL --max-time 10 "https://api.github.com/repos/$REPO/releases/latest" 2>/dev/null | json_field tag_name)
  if [ -z "$ref" ]; then
    ref=$(curl -fsSL --max-time 10 "https://api.github.com/repos/$REPO/commits/$BRANCH" 2>/dev/null | json_field sha)
  fi
  [ -n "$ref" ] && echo "$ref"
}

# ---------- Herunterladen & bauen ----------
build() {
  local ref="$1"
  local tmp="$BASE/build-tmp"
  rm -rf "$tmp"; mkdir -p "$tmp"
  say "Lade Plenum ($ref) …"
  curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$ref" | tar -xz -C "$tmp" --strip-components 1 \
    || { echo "Download fehlgeschlagen"; return 1; }
  say "Installiere Abhängigkeiten (das kann ein paar Minuten dauern) …"
  ( cd "$tmp" && if [ -f package-lock.json ]; then
        npm ci --no-audit --no-fund
      else
        npm install --no-audit --no-fund
      fi ) || { echo "npm-Installation fehlgeschlagen"; return 1; }
  # Neuere npm-Versionen führen Installationsskripte nicht immer aus – Electron dann selbst laden
  if [ ! -x "$tmp/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ]; then
    say "Lade Electron …"
    ( cd "$tmp" && node node_modules/electron/install.js ) || { echo "Electron-Download fehlgeschlagen"; return 1; }
  fi
  [ -x "$tmp/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron" ] \
    || { echo "Electron fehlt nach der Installation"; return 1; }
  # Alte Version erst ersetzen, wenn die neue fertig gebaut ist
  rm -rf "$SRC_DIR.old"
  [ -d "$SRC_DIR" ] && mv "$SRC_DIR" "$SRC_DIR.old"
  mv "$tmp" "$SRC_DIR" && rm -rf "$SRC_DIR.old"
  echo "$ref" > "$VERSION_FILE"
}

# ---------- App-Symbol in ~/Programme anlegen ----------
make_app() {
  mkdir -p "$APP_BUNDLE/Contents/MacOS" "$APP_BUNDLE/Contents/Resources"
  cat > "$APP_BUNDLE/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundleIdentifier</key><string>at.schulapps.plenum.launcher</string>
  <key>CFBundleExecutable</key><string>$APP_NAME</string>
  <key>CFBundleIconFile</key><string>icon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
</dict>
</plist>
EOF
  cat > "$APP_BUNDLE/Contents/MacOS/$APP_NAME" <<EOF
#!/bin/bash
exec /bin/bash "$SELF" --launch
EOF
  chmod +x "$APP_BUNDLE/Contents/MacOS/$APP_NAME"

  # Icon aus dem Repo übernehmen, falls vorhanden
  local icon
  icon=$(ls "$SRC_DIR"/build/icon.icns "$SRC_DIR"/build/icon.png "$SRC_DIR"/build/*.png "$SRC_DIR"/public/*icon*.png 2>/dev/null | head -n 1)
  if [ -n "$icon" ]; then
    case "$icon" in
      *.icns) cp "$icon" "$APP_BUNDLE/Contents/Resources/icon.icns" ;;
      *)      sips -s format icns "$icon" --out "$APP_BUNDLE/Contents/Resources/icon.icns" >/dev/null 2>&1 || true ;;
    esac
  fi
  touch "$APP_BUNDLE"
}

save_self() {
  local src="${BASH_SOURCE[0]:-}"
  if [ -n "$src" ] && [ -f "$src" ] && [ "$src" != "$SELF" ]; then
    cp "$src" "$SELF"
  elif [ ! -f "$SELF" ] || [ "$src" != "$SELF" ]; then
    curl -fsSL "$SCRIPT_URL" -o "$SELF" || fail "Script konnte nicht gespeichert werden."
  fi
  chmod +x "$SELF"
}

# Holt bei jedem Start still die neueste Fassung dieses Scripts
self_update() {
  local tmp
  tmp=$(mktemp) || return 0
  if curl -fsSL --max-time 10 "$SCRIPT_URL" -o "$tmp" 2>/dev/null && bash -n "$tmp" 2>/dev/null; then
    cmp -s "$tmp" "$SELF" || cp "$tmp" "$SELF"
  fi
  rm -f "$tmp"
}

start_plenum() {
  local bin="$SRC_DIR/node_modules/electron/dist/Electron.app/Contents/MacOS/Electron"
  [ -x "$bin" ] || fail "Plenum ist nicht installiert. Bitte das Installations-Script erneut ausführen."
  unset ELECTRON_RUN_AS_NODE
  cd "$SRC_DIR" && exec "$bin" .
}

# ---------- Modi ----------
do_install() {
  [ "$(uname -s)" = "Darwin" ] || fail "Dieses Script ist nur für macOS gedacht."
  echo "=== $APP_NAME für macOS wird installiert ==="
  acquire_lock || fail "Es läuft bereits eine Installation."
  install_node
  local ref
  ref=$(latest_ref) || fail "GitHub ist nicht erreichbar. Bitte später erneut versuchen."
  build "$ref" 2>&1 | tee -a "$LOG"
  [ "${PIPESTATUS[0]}" -eq 0 ] || fail "Der Bau ist fehlgeschlagen. Details: $LOG"
  save_self
  make_app
  rm -rf "$LOCK"; trap - EXIT
  echo
  echo "✔ Fertig! $APP_NAME liegt jetzt in: $APP_BUNDLE"
  echo "  Tipp: Ins Dock ziehen. Updates passieren ab jetzt automatisch beim Start."
  open "$APP_BUNDLE"
}

do_launch() {
  self_update
  if acquire_lock; then
    install_node >>"$LOG" 2>&1
    local ref current
    ref=$(latest_ref) || ref=""
    current=$(cat "$VERSION_FILE" 2>/dev/null || true)
    if [ -n "$ref" ] && [ "$ref" != "$current" ]; then
      notify "Neue Version gefunden – wird installiert …"
      if ( build "$ref" ) >>"$LOG" 2>&1; then
        notify "Plenum wurde aktualisiert."
      else
        notify "Update fehlgeschlagen – starte die bisherige Version."
      fi
    fi
    rm -rf "$LOCK"; trap - EXIT
  fi
  start_plenum
}

case "${1:-}" in
  --launch) do_launch ;;
  *)        do_install ;;
esac
