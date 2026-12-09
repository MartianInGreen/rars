#!/bin/bash
# Builds the simulator jar and the React UI (if needed) and starts the web server.
# Usage: ./run-web.sh [--port 8080] [--host 127.0.0.1]
set -e
cd "$(dirname "$0")"
git submodule update --init >/dev/null 2>&1 || true
if [ ! -f rars.jar ] || [ -n "$(find src -newer rars.jar -name '*.java' | head -1)" ]; then
    ./build-jar.sh
fi
if [ ! -f web/dist/index.html ]; then
    (cd web && npm install && npm run build)
fi
exec java -Djava.awt.headless=true -cp rars.jar rars.web.WebServer "$@"
