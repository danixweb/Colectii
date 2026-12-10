#!/bin/bash
# Rulează testele automate (test/*.html) în Edge fără fereastră.
# Pornește un server local temporar (port 8765), afișează rezultatele OK/FAIL, apoi oprește serverul.
# Edge folosește un profil temporar separat: datele aplicației tale nu sunt atinse.
cd "$(dirname "$0")/.." || exit 1
PORT=8765
EDGE="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"
PROFILE="$(mktemp -d)"
python -m http.server "$PORT" --bind 127.0.0.1 >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$PROFILE"' EXIT
sleep 1
FAIL=0
for page in ${1:-test/*.html}; do
  echo "== $page"
  OUT=$(node test/cdp.mjs "http://127.0.0.1:$PORT/$page" "$EDGE" "$(cygpath -w "$PROFILE")")
  echo "$OUT"
  if [ -z "$OUT" ] || echo "$OUT" | grep -qE "FAIL|rulează|fără rezultat"; then FAIL=1; fi
done
exit $FAIL
