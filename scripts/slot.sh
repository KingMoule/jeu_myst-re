#!/usr/bin/env bash
# The shared queue for heavy commands on the owner's PC (docs/AGENT_RULES.md). Elsewhere it only runs the command.
#   bash scripts/slot.sh <command...>                  tests, typecheck, build, simulations, benches: one of 4 slots (2 by day)
#   bash scripts/slot.sh --browser <command...>        pictures and clicks: one of 2 browser seats
#   bash scripts/slot.sh --browser-alone <command...>  frame times: both seats
# A variable goes in front or inside: DIAG=1 bash scripts/slot.sh ..., or bash scripts/slot.sh DIAG=1 ...
# Waits for a free place, runs at low priority, always gives the place back, and returns the command's exit code.
# Fewer slots are handed out when memory is short or a heavy game is running. HM_SLOTS=<folder> moves the queue (tests).
kind=slot; case "$1" in --browser) kind=seat; shift;; --browser-alone) kind=seats; shift;; esac
[ $# -gt 0 ] || { echo "usage: slot.sh [--browser|--browser-alone] <command...>" >&2; exit 2; }
case "$(uname -s)" in MINGW*|MSYS*|CYGWIN*) ;; *) [ -n "$HM_SLOTS" ] || exec env "$@";; esac
[ "$kind" = slot ] && [ -n "$HM_IN_SLOT" ] && exec env "$@"  # already in a slot: a second one could wait forever

root="${HM_SLOTS:-C:/dev}"; mkdir -p "$root/.slots"; held=()
release() { local d; for d in "${held[@]}"; do rm -f "$d/pid"; rmdir "$d" 2>/dev/null; done; held=(); }
trap release EXIT; trap 'exit 130' INT TERM HUP
take() { # one folder = one place; a place whose owner is gone is freed
  local p; if mkdir "$1" 2>/dev/null; then echo $$ > "$1/pid"; held+=("$1"); return 0; fi
  p=$(cat "$1/pid" 2>/dev/null); if [ -n "$p" ] && ! kill -0 "$p" 2>/dev/null; then rm -f "$1/pid"; rmdir "$1" 2>/dev/null; fi
  return 1
}
slots() {
  local free; free=$(awk '/^MemFree/{print int($2/1024)}' /proc/meminfo 2>/dev/null)
  if [ -n "$free" ] && [ "$free" -lt 2500 ]; then echo 1
  elif tasklist 2>/dev/null | grep -qiE '^(PathOfExile|Wow|Diablo)'; then echo 1 2
  elif [ "$(date +%H)" -ge 8 ] && [ "$(date +%H)" -lt 23 ]; then echo 1 2
  else echo 1 2 3 4; fi
}
seat1="$root/.browser-lock"; seat2="$root/.browser-lock-2"
until case $kind in
  slot)  ok=1; for i in $(slots); do take "$root/.slots/$i" && { ok=0; break; }; done; [ $ok -eq 0 ];;
  seat)  take "$seat1" || take "$seat2";;
  seats) take "$seat1" && { until take "$seat2"; do sleep 1; done; true; };;
esac; do sleep 3; done
export HM_TEST_WORKERS="${HM_TEST_WORKERS:-1}"
export HM_IN_SLOT=1
nice -n 15 env "$@"
