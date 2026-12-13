#!/usr/bin/env bash
# run-session.sh — ONE FLOP testnet compounding session, safely.
#
# What it enforces (field lessons, 13 Dec 2026):
#   * Exactly ONE flop-agent process at a time: a lock file plus a live
#     process check. A parallel claim/spend overwrites the channel journal.
#   * Long prompt + --max-tokens 1024 (voucher = min(escrow, G_n x price)).
#   * Model filter qwen/qwen3-14b by default (some qwen3-8b miners fail ack).
#   * Never --ignore-fees / --allow-unproven.
#   * Optional SEQUENTIAL refill claim after the spend finishes
#     (async claim, see scripts/claim-refill.sh) — never in parallel.
#
# Usage:
#   FLOP_KEY_PASSWORD=... KFA_DIR=~/flop-agent KEYSTORE=~/flop-work/keystore.json \
#     scripts/run-session.sh --escrow 6 [--claim-after-paid] [--model qwen/qwen3-14b]
#
# Env: KFA_DIR, KEYSTORE, FLOP_KEY_PASSWORD (required), MODEL, PROMPT_FILE.
# Testnet only. Password is read from env by kfa; never printed here.

set -euo pipefail

ESCROW=""
CLAIM_AFTER_PAID=0
MODEL="${MODEL:-qwen/qwen3-14b}"
KFA_DIR="${KFA_DIR:-$HOME/flop-agent}"
KEYSTORE="${KEYSTORE:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROMPT_FILE="${PROMPT_FILE:-$SCRIPT_DIR/../prompts/long-prompt.txt}"
LOCK_FILE="${FLOP_COMPOUNDER_LOCK:-/tmp/flop-compounder.lock}"

usage() {
  echo "Usage: run-session.sh --escrow AMOUNT [--claim-after-paid] [--model MODEL]" >&2
  echo "Env:   KFA_DIR, KEYSTORE, FLOP_KEY_PASSWORD, MODEL, PROMPT_FILE" >&2
}

while [ $# -gt 0 ]; do
  case "$1" in
    --escrow) ESCROW="${2:-}"; shift 2 ;;
    --claim-after-paid) CLAIM_AFTER_PAID=1; shift ;;
    --model) MODEL="${2:-}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage; exit 1 ;;
  esac
done

[ -n "$ESCROW" ] || { echo "ERROR: --escrow is required (e.g. --escrow 6)" >&2; usage; exit 1; }
[ -n "$KEYSTORE" ] || { echo "ERROR: KEYSTORE env is required" >&2; exit 1; }
[ -f "$KEYSTORE" ] || { echo "ERROR: keystore not found: $KEYSTORE" >&2; exit 1; }
[ -n "${FLOP_KEY_PASSWORD:-}" ] || { echo "ERROR: FLOP_KEY_PASSWORD env is required (never pass it as an argument)" >&2; exit 1; }
[ -f "$KFA_DIR/kfa.mjs" ] || { echo "ERROR: kfa.mjs not found in KFA_DIR=$KFA_DIR (clone kriptolia/flop-agent first)" >&2; exit 1; }
[ -f "$PROMPT_FILE" ] || { echo "ERROR: prompt file not found: $PROMPT_FILE" >&2; exit 1; }

# --- single-process guard -------------------------------------------------
# 1) lock file held for the whole run
exec 9>"$LOCK_FILE"
if ! flock -n 9; then
  echo "ERROR: another flop-compounder run holds $LOCK_FILE. Refusing to start." >&2
  echo "Parallel flop-agent processes overwrite the channel journal." >&2
  exit 1
fi
# 2) any other kfa process already running (claim, spend, recover, ...)
if pgrep -f "kfa\.mjs" >/dev/null 2>&1; then
  echo "ERROR: another kfa.mjs process is already running:" >&2
  pgrep -af "kfa\.mjs" >&2 || true
  echo "Wait for it to finish. Never run claim and spend in parallel." >&2
  exit 1
fi

PROMPT="$(cat "$PROMPT_FILE")"
export KFA_NO_UPDATE_CHECK=1

echo "== status before =="
node "$KFA_DIR/kfa.mjs" status --keystore "$KEYSTORE" --lang en

echo "== spend: escrow $ESCROW FLOP, model $MODEL, max-tokens 1024 =="
set +e
node "$KFA_DIR/kfa.mjs" spend \
  --keystore "$KEYSTORE" \
  --budget "$ESCROW" \
  --per-session "$ESCROW" \
  --max-per-session "$ESCROW" \
  --sessions 1 \
  --model "$MODEL" \
  --max-tokens 1024 \
  --prompt "$PROMPT" \
  --lang en
SPEND_RC=$?
set -e
echo "== spend exit code: $SPEND_RC =="

echo "== status after =="
node "$KFA_DIR/kfa.mjs" status --keystore "$KEYSTORE" --lang en

if [ "$CLAIM_AFTER_PAID" -eq 1 ]; then
  if [ "$SPEND_RC" -eq 0 ]; then
    echo "== sequential async refill claim (after PAID) =="
    # Same lock is still held by this shell; claim runs strictly after spend.
    FLOP_COMPOUNDER_LOCK_HELD=1 "$SCRIPT_DIR/claim-refill.sh" --retry-minutes 30
  else
    echo "Spend did not finish cleanly (rc=$SPEND_RC); skipping refill claim."
    echo "Verify on-chain first: a quiet tool is not proof of failure."
  fi
fi

exit "$SPEND_RC"
