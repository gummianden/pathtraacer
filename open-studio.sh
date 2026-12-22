#!/bin/sh
# Starts the studio on this computer and opens it in your browser. Press Ctrl+C to stop.
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then exec node server/serve.mjs "$@"; fi
if command -v python3 >/dev/null 2>&1; then exec python3 server/serve.py "$@"; fi
echo "The studio needs Node.js or Python 3 to run on Mac and Linux. Install either one, then run this again."
exit 1
