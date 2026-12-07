#!/usr/bin/env bash
# Runs attack.mjs without the real password: starts a second copy of the server on port 7899 with a
# throwaway password (kept only in this shell's memory), attacks it, stops it, and removes the test
# space the attack creates. The real server, its password and its sessions are not touched.
#   bash test/attack-local.sh
set -euo pipefail
cd "$(dirname "$0")/.."
TEST_PW="$(node -e "console.log(require('crypto').randomBytes(18).toString('base64url'))")"
TEST_HASH="$(TEST_PW="$TEST_PW" node --input-type=module -e "import {hashPassword} from './server/auth.js'; console.log(await hashPassword(process.env.TEST_PW))")"
REALIZE_PASS_HASH="$TEST_HASH" PORT=7899 node server/server.js >/dev/null 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for _ in $(seq 1 40); do curl -s -o /dev/null http://127.0.0.1:7899/realizemeeting/login && break; sleep 0.25; done
status=0
(cd test && REALIZE_PW="$TEST_PW" BASE=http://127.0.0.1:7899 node attack.mjs) | tee /dev/stderr | grep -q '^all passed' || status=1
# the "odd space names" check creates a space named "a b c": take it off the home page again
python3 - <<'EOF'
import json, os
p = 'data/spaces.json'
d = json.load(open(p))
keep = [s for s in d if s.get('name') != 'a b c']
if len(keep) != len(d):
    json.dump(keep, open(p + '.tmp', 'w'), indent=2)
    os.replace(p + '.tmp', p)
EOF
exit $status
