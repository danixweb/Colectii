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
# --shot: salvează și o captură a fiecărei pagini în test/shots/ (dosar ignorat de git)
SHOT=0; PAGES=()
for a in "$@"; do if [ "$a" = "--shot" ]; then SHOT=1; else PAGES+=($a); fi; done
[ ${#PAGES[@]} -eq 0 ] && PAGES=(test/*.html)
[ $SHOT -eq 1 ] && mkdir -p test/shots
N=0
for page in "${PAGES[@]}"; do
  echo "== $page"
  # profil separat pentru fiecare pagină: un Edge rămas deschis de la pagina precedentă nu mai preia pornirea
  N=$((N+1)); mkdir -p "$PROFILE/p$N"
  PNG=""; [ $SHOT -eq 1 ] && PNG="test/shots/$(basename "$page" .html).png"
  OUT=$(CDP_PORT=$((9400 + N)) node test/cdp.mjs "http://127.0.0.1:$PORT/$page" "$EDGE" "$(cygpath -w "$PROFILE/p$N")" $PNG)
  # un modul JS care nu s-a putut încărca de la serverul local (problemă a mediului de test, nu a aplicației):
  # pagina se mai încearcă o dată, cu profil nou
  if echo "$OUT" | grep -q "Failed to fetch dynamically imported module"; then
    echo "(reîncercare: un fișier nu s-a încărcat de la serverul local)"
    N=$((N+1)); mkdir -p "$PROFILE/p$N"
    OUT=$(CDP_PORT=$((9400 + N)) node test/cdp.mjs "http://127.0.0.1:$PORT/$page" "$EDGE" "$(cygpath -w "$PROFILE/p$N")" $PNG)
  fi
  echo "$OUT"
  # procesele Edge rămase cu profilul temporar al testelor (Edge își repornește procesele copil,
  # iar oprirea arborelui din cdp.mjs nu le prinde pe toate); un Edge deschis de utilizator nu e atins
  powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='msedge.exe'\" | Where-Object { \$_.CommandLine -like '*$(cygpath -w "$PROFILE")*' } | ForEach-Object { Stop-Process -Id \$_.ProcessId -Force -ErrorAction SilentlyContinue }" >/dev/null 2>&1
  if [ -z "$OUT" ] || echo "$OUT" | grep -qE "FAIL|rulează|fără rezultat"; then FAIL=1; fi
done
exit $FAIL
