#!/bin/sh
# Build both copies into ../build for the tests:
#   build/Dust Devil MX vNN.html   offline file (no network requests)
#   build/index.html               web copy, with build/online-config.js pointing at the local mock
#   build/firestore.rules          the shared rules with the pilot-name pattern filled in
set -e
cd "$(dirname "$0")/../src"
mkdir -p ../build
V=$(grep -o "GAME_VERSION = 'v[0-9]*'" g1_core.js | grep -o 'v[0-9]*')
python3 build.py "../build/Dust Devil MX $V.html"
python3 build.py ../build/index.html --online --rules "${RULES_IN:-/home/claude/sky-spangled/src/firestore.rules.in}"
[ -f firestore.rules ] && mv firestore.rules ../build/firestore.rules
cat > ../build/online-config.js <<'CFG'
/* test copy: points the game at tests/mockfb.js instead of Firebase */
window.SKY_ONLINE = { apiKey: 'test-key', projectId: 'demo-sky', siteUrl: 'https://example.github.io/dust-devil-mx/',
  emulator: { auth: 'http://127.0.0.1:9150', fs: 'http://127.0.0.1:9150' } };
CFG
echo "built $V"
