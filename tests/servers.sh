#!/bin/sh
# Start the two local test servers in the background (stop them with: servers.sh stop):
#   9150  mockfb.js, the Firebase stand-in, reading the name pattern from ../build/firestore.rules
#   9160  a plain web server for ../build (index.html + the test online-config.js)
cd "$(dirname "$0")"
pkill -f "mockfb.js 9150" 2>/dev/null; pkill -f "http.server 9160" 2>/dev/null
[ "$1" = "stop" ] && exit 0
RULES="$(cd ../build && pwd)/firestore.rules" nohup node mockfb.js 9150 > /tmp/mockfb.log 2>&1 &
(cd ../build && nohup python3 -m http.server 9160 --bind 127.0.0.1 > /tmp/http9160.log 2>&1 &)
sleep 1; curl -s http://127.0.0.1:9150/__stats >/dev/null && echo "servers up"
