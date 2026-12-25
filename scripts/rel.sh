#!/usr/bin/env bash
# One release from start to deploy, riding out network errors (docs/WORKFLOW.md "Release").
#   bash scripts/rel.sh <worktree> <minor|patch|none> <word> [full|landonly] [nodeploy]
# It waits for GitHub twice (often 30 minutes in all): run it in the background.
# Prints the last line of each step; the full output is in reports/rel.log of the worktree. Read what it prints: do not
# remove the worktree while it runs.
cd "$1" || exit 9; mkdir -p reports; log="reports/rel.log"
git fetch -q origin
export HM_LOCAL_TESTS="${HM_LOCAL_TESTS:-0}" # the pull request runs every test: no second run on the PC
export HM_IN_SLOT=1; renice -n 15 $$ >/dev/null 2>&1 # its typecheck and build (a minute, one release at a time) do not wait behind long runs
fail() { tail -15 "$log" | cut -c1-250; echo "$1 FAILED, exit $2"; exit "$2"; }
if [ "$4" != landonly ]; then node scripts/release.mjs prepare "$2" "$3" > "$log" 2>&1 || fail PREPARE $?; tail -2 "$log"; fi
step() { # 5 = pending: again; a network error: again, 8 times at most
  local bad=0 e; while true; do
    node scripts/release.mjs "$1" --wait 1 > "$log" 2>&1; e=$?
    [ $e -eq 0 ] && { tail -2 "$log"; return 0; }
    [ $e -eq 5 ] && { bad=0; continue; }
    if grep -qE "HTTP 50[0-9]|timeout|ECONN|error connecting|dial tcp|connectex|no such host|TLS handshake|Could not resolve host|unexpected EOF" "$log" && [ $bad -lt 8 ]; then bad=$((bad+1)); sleep 45; continue; fi
    return $e
  done
}
step land || fail LAND $?; echo "MERGED $(date +%H:%M)"
[ "$5" = nodeploy ] && exit 0
step deploy || fail DEPLOY $?; echo "DEPLOYED $(date +%H:%M)"
