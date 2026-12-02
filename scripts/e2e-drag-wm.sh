#!/usr/bin/env bash
# Drag and drop under a real window manager, with a focus change mid-drag (regression: the panel vanished).
#   xvfb-run -a -s "-screen 0 1600x1000x24" scripts/e2e-drag-wm.sh     (needs openbox xdotool xterm)
set -u
root="$(cd "$(dirname "$0")/.." && pwd)"
for t in openbox xdotool xterm; do command -v "$t" >/dev/null || { echo "$t is required" >&2; exit 2; }; done
openbox >/dev/null 2>&1 & wm=$!
xterm -geometry 40x10+20+20 -e sleep 600 >/dev/null 2>&1 & term=$!
trap 'kill $wm $term 2>/dev/null' EXIT
sleep 1
echo "Drag and drop under a window manager:"
cd "$root/app" && node e2e/drag-wm.cjs
