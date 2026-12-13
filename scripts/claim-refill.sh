#!/usr/bin/env bash
# claim-refill.sh — ASYNC faucet refill claim (core feature of this skill).
#
# Runs the upstream async claim:
#   kfa claim --retry-minutes 30
# The faucet queue is asynchronous: the tool patiently retries roughly once a
# minute, honours the server's Retry-After, and reuses the SAME request nonce,
# so a retry can never double-claim. Busy / capacity-full / spend_missing
# responses while waiting are NORMAL queue states, not errors.
#
# When to use:
#   * Sequentially right after a session settles PAID (the compounding loop), or
#   * Standalone, when NO spend/other kfa process is running.
# NEVER in parallel with a spend: two flop-agent processes overwrite each
# other's channel journal and recovery breaks. This script enforces that
# with the same lock file as run-session.sh.
#
# Refill rules (proven 13 Dec 2026): refill = 2 x finalized spend,
# minimum 10 FLOP, cap 1,000 FLOP/account/24h, requires miner_paid >= 0.425
# since the previous grant. Without a settled spend the claim will simply
# wait / be held — that is expected, not a failure.
#
# Usage:
#   FLOP_KEY_PASSWORD=... KFA_DIR=~/flop-agent KEYSTORE=~/flop-work/keystore.json \
#     scripts/claim-refill.sh [--retry-minutes 30]
#
# Env: KFA_DIR, KEYSTORE, FLOP_KEY_PASSWORD (required).
# Testnet only. Password is read from env by kfa; never printed here.

set -euo pipefail

RETRY_MINUTES=30
KFA_DIR="${KFA_DIR:-$HOME/flop-agent}"
KEYSTORE="${KEYSTORE:-}"
LOCK_FILE="${FLOP_COMPOUNDER_LOCK:-/tmp/flop-compounder.lock}"

usage() {
  echo "Usage: claim-refill.sh [--retry-minutes N]" >&2
  echo "Env:   KFA_DIR, KEYSTORE, FLOP_KEY_PASSWORD" >&2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --retry-minutes) RETRY_MINUTES="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage; exit 1 ;;
  esac
done

case "$RETRY_MINUTES" in
  ''|*[!0-9]*) echo "ERROR: --retry-minutes must be a positive integer" >&2; exit 1 ;;
esac
[ -n "$KEYSTORE" ] || { echo "ERROR: KEYSTORE env is required" >&2; exit 1; }
[ -f "$KEYSTORE" ] || { echo "ERROR: keystore not found: $KEYSTORE" >&2; exit 1; }
[ -n "${FLOP_KEY_PASSWORD:-}" ] || { echo "ERROR: FLOP_KEY_PASSWORD env is required (never pass it as an argument)" >&2; exit 1; }
[ -f "$KFA_DIR/kfa.mjs" ] || { echo "ERROR: kfa.mjs not found in KFA_DIR=$KFA_DIR (clone kriptolia/flop-agent first)" >&2; exit 1; }

# --- single-process guard -------------------------------------------------
# run-session.sh sets FLOP_COMPOUNDER_LOCK_HELD=1 when it calls us sequentially
# while already holding the lock; standalone runs must take the lock here.
if [ "${FLOP_COMPOUNDER_LOCK_HELD:-0}" != "1" ]; then
  exec 9>"$LOCK_FILE"
  if ! flock -n 9; then
    echo "ERROR: another flop-compounder run holds $LOCK_FILE. Refusing to claim in parallel." >&2
    echo "Parallel flop-agent processes overwrite the channel journal." >&2
    exit 1
  fi
  if pgrep -f "kfa\.mjs" >/dev/null 2>&1; then
    echo "ERROR: another kfa.mjs process is already running:" >&2
    pgrep -af "kfa\.mjs" >&2 || true
    echo "Claim only sequentially after PAID, or standalone when nothing else runs." >&2
    exit 1
  fi
fi

export KFA_NO_UPDATE_CHECK=1

echo "== status before claim =="
node "$KFA_DIR/kfa.mjs" status --keystore "$KEYSTORE" --lang en

echo "== async faucet claim (retry up to $RETRY_MINUTES min, same nonce, Retry-After honoured) =="
echo "Busy/capacity/spend_missing while waiting is normal queue behaviour, not an error."
set +e
node "$KFA_DIR/kfa.mjs" claim \
  --keystore "$KEYSTORE" \
  --retry-minutes "$RETRY_MINUTES" \
  --lang en
CLAIM_RC=$?
set -e
echo "== claim exit code: $CLAIM_RC =="

echo "== status after claim (verify the refill landed) =="
node "$KFA_DIR/kfa.mjs" status --keystore "$KEYSTORE" --lang en

exit "$CLAIM_RC"
