#!/bin/bash
# Shows the site on this computer. Double-click it and choose "Run in Terminal".
cd "$(dirname "$0")" || exit 1
if [ ! -x .venv/bin/python ]; then
  python3 -m venv .venv || { sudo apt install -y python3-venv && python3 -m venv .venv; } || { echo "Couldn't set up Python."; read -r; exit 1; }
  .venv/bin/pip install -q -r requirements.txt
fi
.venv/bin/python build.py --serve
read -rp "Press Enter to close."
