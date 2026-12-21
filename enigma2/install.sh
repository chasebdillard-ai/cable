#!/bin/sh
# Cable for Enigma2 (VU+, Dreambox, Zgemma, Octagon, GigaBlue, Edision ...). 2026-12-21.
# Run on the box (Telnet/SSH as root):
#   wget -qO- https://chasebdillard-ai.github.io/cable/enigma2/install.sh | sh
# Optional: ... | sh -s exteplayer   (use exteplayer3 / service 5001 instead of GStreamer 4097)
# Adds the "Cable" bouquet (every live channel) and the Cable TV guide for EPGImport. Re-run any time to update.
BASE="https://chasebdillard-ai.github.io/cable/enigma2"
E2=/etc/enigma2
set -e
echo "Cable: downloading channel list..."
wget -q -O /tmp/userbouquet.cable.tv "$BASE/userbouquet.cable.tv"
if [ "$1" = "exteplayer" ] || [ "$1" = "5001" ]; then sed -i 's/^#SERVICE 4097:/#SERVICE 5001:/' /tmp/userbouquet.cable.tv; fi
mv /tmp/userbouquet.cable.tv "$E2/userbouquet.cable.tv"
if ! grep -q 'userbouquet.cable.tv' "$E2/bouquets.tv"; then
  echo '#SERVICE 1:7:1:0:0:0:0:0:0:0:FROM BOUQUET "userbouquet.cable.tv" ORDER BY bouquet' >> "$E2/bouquets.tv"
fi
echo "Cable: setting up the TV guide (EPGImport)..."
mkdir -p /etc/epgimport
wget -q -O /etc/epgimport/cable.sources.xml "$BASE/cable.sources.xml" || true
if [ -f /etc/enigma2/epgimport.conf ] || [ -d /usr/lib/enigma2/python/Plugins/Extensions/EPGImport ]; then
  echo "  EPGImport found: open EPGImport > Sources, tick Cable, then Manual import."
else
  echo "  For the guide, install EPGImport (Plugins > Download plugins > Extensions > EPGImport)."
fi
echo "Cable: reloading channel lists..."
wget -q -O - "http://127.0.0.1/web/servicelistreload?mode=0" >/dev/null 2>&1 || wget -q -O - "http://127.0.0.1/api/servicelistreload?mode=0" >/dev/null 2>&1 || true
echo "Done. Press OK on your remote, open Bouquets, and pick Cable."
