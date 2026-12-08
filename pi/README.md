# Cable Box for Raspberry Pi

Turn any Raspberry Pi (**Pi 4**, **Pi 5**, **Pi 3B+**, or **Pi Zero 2 W**) plugged into any HDMI TV into a dedicated, auto-booting **Cable Box** with all **351 free live channels**, the full Program Guide, On Demand, and My DVR.

## 1-Command Setup

Flash **Raspberry Pi OS (Desktop)** onto a microSD card, connect to Wi-Fi/Ethernet, open a Terminal on the Pi (or via SSH), and run:

```bash
curl -fsSL https://chasebdillard-ai.github.io/cable/pi/install.sh | bash
```

Then reboot:

```bash
sudo reboot
```

Your Pi now boots straight into Cable in full-screen 10-foot TV mode (`?tv=1&pi=1`) with screen sleep disabled and the mouse cursor auto-hidden.

## Controls
* **Your TV's Own Remote (HDMI-CEC):** Arrows, OK/Select, Back/Exit, CH +/-, Guide, Info, Play/Pause, Rewind/FF, Color keys (Red = Record, Green = Captions, Yellow = My DVR, Blue = On Demand), and Number keys (`0`–`9`) work automatically over HDMI!
* **Cable Phone Remote:** Open Main Menu → Phone Remote and scan the QR code with your iPhone or Android phone.
* **Bluetooth / USB Controller:** Xbox, PlayStation, or generic Bluetooth gamepads work automatically via Cable's built-in Gamepad support.

## Uninstall
```bash
~/cable-box/uninstall.sh
```
