#!/usr/bin/env bash
# Cable Box for Raspberry Pi — 1-command turnkey kiosk installer
# Works on Raspberry Pi OS Desktop (Pi 3B+, Pi 4, Pi 5, Zero 2 W; X11 & Wayland).
# Usage:
#   curl -fsSL https://chasebdillard-ai.github.io/cable/pi/install.sh | bash
set -euo pipefail

CABLE_URL="${CABLE_URL:-https://chasebdillard-ai.github.io/cable/?tv=1&pi=1}"
BOX_DIR="$HOME/cable-box"
AUTOSTART_DIR="$HOME/.config/autostart"

echo "=================================================="
echo "  Cable Box Installer for Raspberry Pi"
echo "  351 Free Live TV Channels + Guide + On Demand"
echo "=================================================="

echo "[1/4] Installing Chromium and TV remote (HDMI-CEC) tools..."
sudo apt-get update -qq
BROWSER_PKG="chromium"
if ! apt-cache show chromium >/dev/null 2>&1; then
  BROWSER_PKG="chromium-browser"
fi
sudo apt-get install -y "$BROWSER_PKG" cec-utils xdotool unclutter || true
if [ -n "${WAYLAND_DISPLAY:-}" ]; then
  sudo apt-get install -y wtype >/dev/null 2>&1 || true
fi

mkdir -p "$BOX_DIR" "$AUTOSTART_DIR"

echo "[2/4] Creating HDMI-CEC TV remote bridge..."
cat > "$BOX_DIR/cec-remote.sh" <<'EOF'
#!/usr/bin/env bash
# Maps HDMI-CEC TV remote button presses directly to Cable keyboard shortcuts.
set -u

send_key() {
  local key="$1"
  if [ -n "${WAYLAND_DISPLAY:-}" ] && command -v wtype >/dev/null 2>&1; then
    wtype -k "$key" 2>/dev/null || true
  elif command -v xdotool >/dev/null 2>&1; then
    DISPLAY="${DISPLAY:-:0}" xdotool key --clearmodifiers "$key" 2>/dev/null || true
  fi
}

command -v cec-client >/dev/null 2>&1 || exit 0

cec-client -t p -d 8 2>/dev/null | while IFS= read -r line; do
  case "$line" in
    *"key pressed: up"*) send_key Up ;;
    *"key pressed: down"*) send_key Down ;;
    *"key pressed: left"*) send_key Left ;;
    *"key pressed: right"*) send_key Right ;;
    *"key pressed: select"*) send_key Return ;;
    *"key pressed: exit"*|*"key pressed: return"*) send_key Escape ;;
    *"key pressed: channel up"*) send_key Page_Up ;;
    *"key pressed: channel down"*) send_key Page_Down ;;
    *"key pressed: electronic program guide"*|*"key pressed: root menu"*|*"key pressed: setup menu"*) send_key g ;;
    *"key pressed: display information"*) send_key i ;;
    *"key pressed: F2 (red)"*) send_key r ;;
    *"key pressed: F3 (green)"*) send_key c ;;
    *"key pressed: F4 (yellow)"*) send_key v ;;
    *"key pressed: F1 (blue)"*) send_key d ;;
    *"key pressed: play"*|*"key pressed: pause"*) send_key XF86AudioPlay ;;
    *"key pressed: rewind"*) send_key XF86AudioRewind ;;
    *"key pressed: fast forward"*) send_key XF86AudioForward ;;
    *"key pressed: 0"*) send_key 0 ;;
    *"key pressed: 1"*) send_key 1 ;;
    *"key pressed: 2"*) send_key 2 ;;
    *"key pressed: 3"*) send_key 3 ;;
    *"key pressed: 4"*) send_key 4 ;;
    *"key pressed: 5"*) send_key 5 ;;
    *"key pressed: 6"*) send_key 6 ;;
    *"key pressed: 7"*) send_key 7 ;;
    *"key pressed: 8"*) send_key 8 ;;
    *"key pressed: 9"*) send_key 9 ;;
  esac
done
EOF
chmod +x "$BOX_DIR/cec-remote.sh"

echo "[3/4] Creating kiosk launcher..."
cat > "$BOX_DIR/launch.sh" <<EOF
#!/usr/bin/env bash
set -u
export DISPLAY="\${DISPLAY:-:0}"

# Wait briefly for Wi-Fi / Ethernet on boot
for _ in 1 2 3 4 5 6 7 8 9 10; do
  curl -fsSI --max-time 2 "https://chasebdillard-ai.github.io/cable/" >/dev/null 2>&1 && break
  sleep 1
done

# Keep the TV awake and hide the idle cursor on X11
if command -v xset >/dev/null 2>&1 && [ -z "\${WAYLAND_DISPLAY:-}" ]; then
  xset s off -dpms s noblank 2>/dev/null || true
fi
if command -v unclutter >/dev/null 2>&1; then
  pkill -x unclutter 2>/dev/null || true
  unclutter -idle 2 -root >/dev/null 2>&1 &
fi

# Start HDMI-CEC TV remote daemon in background
pkill -f "$BOX_DIR/cec-remote.sh" 2>/dev/null || true
"$BOX_DIR/cec-remote.sh" >/dev/null 2>&1 &

BROWSER="\$(command -v chromium || command -v chromium-browser)"
exec "\$BROWSER" \\
  --kiosk \\
  --noerrdialogs \\
  --disable-infobars \\
  --disable-session-crashed-bubble \\
  --autoplay-policy=no-user-gesture-required \\
  --check-for-update-interval=31536000 \\
  --overscroll-history-navigation=0 \\
  --user-data-dir="$BOX_DIR/profile" \\
  "$CABLE_URL"
EOF
chmod +x "$BOX_DIR/launch.sh"

cat > "$BOX_DIR/uninstall.sh" <<EOF
#!/usr/bin/env bash
rm -f "$AUTOSTART_DIR/cable-box.desktop"
rm -rf "$BOX_DIR"
echo "Cable Box autostart removed."
EOF
chmod +x "$BOX_DIR/uninstall.sh"

echo "[4/4] Registering boot autostart..."
cat > "$AUTOSTART_DIR/cable-box.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Cable Box
Comment=Launch Cable Free Live TV in full-screen kiosk mode
Exec=$BOX_DIR/launch.sh
X-GNOME-Autostart-enabled=true
EOF

echo ""
echo "Done! Cable Box is installed."
echo " - Reboot now to boot straight into Cable:  sudo reboot"
echo " - Or launch immediately:                   $BOX_DIR/launch.sh &"
echo " - Use your TV remote (HDMI-CEC), a USB/Bluetooth controller, or Phone Remote."
echo " - To uninstall later:                      $BOX_DIR/uninstall.sh"
