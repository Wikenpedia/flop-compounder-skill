# FLOP Compounder Skill

A field-tested skill, wrapper, and playbook for compounding the **FLOP testnet**
faucet: run paid inference sessions with gradually increasing escrow, then claim
the faucet refill — which pays back **2× your finalized spend**.

Built on top of [kriptolia/flop-agent](https://github.com/kriptolia/flop-agent)
(`kfa`, MIT). This repo does **not** vendor or claim the upstream code; it adds
a safe wrapper (single-process lock, finality preflight, sequential refill
claim) and the operating rules that made compounding work in practice.
See [NOTICE](NOTICE) for attribution.

**📖 Full guide: [GUIDE.md](GUIDE.md)** — complete bilingual walkthrough
(Indonesian main, English summary per section): compounding loop,
security, identity setup, finality preflight, first session, async claim
in detail, escrow ladder, explorer checks without connecting, airdrop
readiness, troubleshooting/FAQ, checklists, and miner discovery with the
10 operator gates (join by miner address, endpoint probe, calibration).

**Core feature — async faucet claim.** The refill half of the loop is the
upstream async claim, `kfa claim --retry-minutes 30`: the faucet queue is
asynchronous, so the tool retries patiently (about once a minute), honours
the server's `Retry-After`, and reuses the **same request nonce**, so a retry
can never double-claim. `scripts/claim-refill.sh` wraps it with the
single-process lock and balance checks before/after. Busy / capacity-full /
`spend_missing` while waiting is normal queue behaviour, not an error.

> ⚠️ **Testnet only.** FLOP testnet tokens have no monetary value. Never use a
> mainnet wallet, never paste a seed phrase / private key / keystore into any
> website, and never share your keystore password. Sessions are signed locally.

## Proven results (13 Dec 2026)

| Escrow session | Outcome | Faucet refill |
|---|---|---|
| 0.60 FLOP | settled PAID, miner_paid 0.51 | +10 FLOP |
| 5 FLOP | settled PAID, miner_paid 4.25 | +10 FLOP |
| 6 FLOP | settled PAID, miner_paid 5.10 | **+12 FLOP** |
| 2 FLOP to `m01` via local `--miner` patch | full refund, `RECONCILIATION_UNKNOWN`, fee 0.202104 | 0 |

The escrow-6 session proved the refill formula:
**refill = 2 × finalized spend, minimum 10 FLOP, cap 1,000 FLOP/account/24h**,
requiring `miner_paid >= 0.425` FLOP since the previous grant.
Balance grew from the 1 FLOP starter grant to 20.534135 FLOP in one day.
Max spend that still earns a full refill: 500 FLOP/day.

## Proven results (16 Dec 2026): manual parallel batches

Two manually supervised parallel batches settled the same day:

| Batch | Outcome | Miner paid | Refill | Balance |
|---|---|---|---|---|
| 4 sessions × escrow 10 | 4 PAID | 34 FLOP | +80 FLOP | 49.113311 → 85.728366 |
| 8 sessions × escrow 9.6 | 7 PAID, 2 REFUND (incl. replacements) | 57.12 FLOP | +134 FLOP | → 142.443938, pending 0 |

Parallel sessions are only safe with a **separate journal/`KFA_HOME` per
session**, a **different miner per session**, and enough fee reserve for every
channel plus possible refunds. After the batch: reclaim/refund what failed,
then claim the refill **sequentially** with the async claim. See GUIDE §14.

## Getting started (new account)

1. Create your own FLOP testnet identity/keystore locally following the
   upstream tool's guide (`GUIDE.md` in kriptolia/flop-agent). There is no
   email/password login: your identity is a local keypair (DID + keystore
   file, mode 600). Back it up offline; whoever holds the keystore +
   password controls the account. Never paste the seed/private key/keystore
   into any website — signing always happens locally.
2. Claim the 1 FLOP starter grant with the async claim (core feature):
   `scripts/claim-refill.sh --retry-minutes 30`. New accounts with zero
   balance qualify for the starter; busy/capacity messages while waiting
   are normal queue behaviour.
3. Check status/balance, run the finality preflight, then your first
   session at escrow 0.60 (settled ≥ 0.50 unlocks the first refill of 10).
4. View-only balance/channel checks: the testnet explorer
   (testnet.flopscan.io) needs no login — paste your public address only.

## Troubleshooting

- **Miner acknowledgement timed out** — escrow is refunded
  (`FORCE_OPEN_EXPIRED`), you only lose the fee (~0.13–0.34 FLOP observed).
  Reassess miner/finality before retrying; do not blind-retry.
- **Finality lag stuck hundreds of blocks** — wait. The tool stops safely
  with spent 0 if finality stalls 10 minutes; no funds are lost.
- **Claim held: busy / capacity / `spend_missing`** — normal. Without a
  settled spend since the last grant there is nothing to refill yet.
- **Tool looks stuck but channel may have settled** — verify on-chain
  (explorer / status) before concluding failure or starting anything else.
- **Another kfa process is running** — the wrapper refuses to start. Never
  run claim and spend in parallel (journal overwrite); disable scheduled
  auto-claims while compounding.
- **Discovery candidate cannot be selected** — upstream `kfa` has no
  miner-target option and may rank a gate-failing miner first. See the
  documented local patch in
  [patches/miner-filter.md](patches/miner-filter.md); it only filters
  miners already in the tool's candidate list, so preview must prove the
  target before sending.
- **`RECONCILIATION_UNKNOWN`** — the miner may have responded while an RPC
  WebSocket disconnect prevented cooperative-settlement verification.
  Wait for settle/refund and verify on-chain; do not open a replacement
  channel blindly.

## Install

Requirements: Node.js ≥ 20, your own FLOP testnet identity/keystore, and a
starter balance from the faucet (1 FLOP for new accounts).

```bash
# 1. Install the upstream tool (kriptolia/flop-agent, MIT)
git clone https://github.com/kriptolia/flop-agent.git ~/flop-agent
cd ~/flop-agent && npm install

# 2. Clone this skill
git clone https://github.com/Wikenpedia/flop-compounder-skill.git
cd flop-compounder-skill
```

## Usage

```bash
# Discovery: join the 3 miner lists by address + 10 operator gates (DRY,
# read-only, no transactions). No passing candidate = do not spend.
node scripts/discover-miners.mjs --model qwen/qwen3-14b
node scripts/discover-miners.mjs --no-probe --escrow-min 1 --escrow-max 2.5
node scripts/discover-miners.mjs --agent <your-public-SS58>  # + gate 10 audit

# Preflight: is chain finality healthy enough to spend?
node scripts/preflight-finality.mjs --samples 3 --interval 30

# One compounding session (escrow 6), claim refill sequentially after PAID
FLOP_KEY_PASSWORD='your-keystore-password' \
KFA_DIR=~/flop-agent \
KEYSTORE=~/flop-work/keystore.json \
scripts/run-session.sh --escrow 6 --claim-after-paid

# Async faucet claim on its own (only when NO spend/other kfa process runs)
FLOP_KEY_PASSWORD='your-keystore-password' \
KFA_DIR=~/flop-agent \
KEYSTORE=~/flop-work/keystore.json \
scripts/claim-refill.sh --retry-minutes 30
```

Environment variables:

| Variable | Meaning | Default |
|---|---|---|
| `KFA_DIR` | Clone of kriptolia/flop-agent | `~/flop-agent` |
| `KEYSTORE` | Path to your keystore JSON | *(required)* |
| `FLOP_KEY_PASSWORD` | Keystore password, env only | *(required)* |
| `MODEL` | Miner model filter | `qwen/qwen3-14b` |
| `PROMPT_FILE` | Long prompt file | `prompts/long-prompt.txt` |

Start small and scale gradually: escrow 0.60 from a 1 FLOP balance, then
5, 6, 10, 15, 22, … If a miner fails, escrow is refunded and you only lose
the fee (~0.2–0.4 FLOP).

## The rules that matter (learned the hard way)

1. **Exactly one flop-agent process per journal/`KFA_HOME`.** A faucet claim
   running in parallel with a spend session in the same home overwrites the
   channel journal — `recover` then can't find the open channel. The wrapper
   takes a lock file and refuses to start if another `kfa.mjs` process exists.
   Disable any scheduled auto-claim while compounding. Manual parallel
   batches (GUIDE §14) are the deliberate exception: each session gets its
   own journal/`KFA_HOME`, its own miner, and the refill claim still runs
   sequentially afterwards — never in parallel with spends.
2. **Claim refill sequentially, only after PAID — async claim is core.**
   Spend → verify settled PAID → `kfa claim --retry-minutes 30` (async queue:
   patient retries, `Retry-After` honoured, same nonce, no double-claim) →
   verify balance before/after. The claim may also run standalone when no
   spend is running, but **never in parallel with a spend** (journal
   overwrite, rule 1). Busy / capacity-full / `spend_missing` while waiting
   is a normal queue state, not an error; without a settled spend the claim
   simply waits or is held, which is expected. `scripts/claim-refill.sh`
   enforces the lock and prints status before/after.
3. **Long prompt + `--max-tokens 1024`.** Vouchers are
   `min(escrow, G_n processed × fixed price)`, so processed compute must be
   large. The tool defaults (short prompt, 128 tokens) are bad for vouchers.
   Use a multi-part ~900-word prompt (see `prompts/long-prompt.txt`).
4. **Filter `--model qwen/qwen3-14b`.** Some qwen3-8b miners fail to ack the
   channel (escrow refunded, fee burned). The 14b filter avoids them and
   raises G_n per session.
5. **Judge fees by paymentInfo, not the tool estimate.** The tool's fee
   estimate understates actual forceOpen/forceSettle fees by ~4–5×
   (observed: estimate 0.0661 vs actual 0.304627 FLOP). Our scheduled gate:
   realistic forceOpen+forceSettle ≤ 0.75 FLOP/session and fee multiplier
   ≤ 50×. On 16 Dec 2026 the multiplier sat around 100×, with channel-open
   fees ~0.76–0.85 FLOP/session and refund fees ~1.22–1.35 FLOP.
   `--ignore-fees --max-fee-multiplier 100` was used only after the operator
   explicitly chose to proceed with the fee risk explained — it is never a
   scheduled/default setting. Never `--allow-unproven`.
6. **Check finality lag before spending** (lag = best − finalized block).
   Stuck hundreds of blocks behind → wait. Lag < 50 and finalized moving →
   go; the tool itself waits for finality and stops safely (spent 0) if it
   stalls for 10 minutes. `scripts/preflight-finality.mjs` samples this.
7. **A quiet tool is not a failed session.** Verify on-chain (channel status /
   balance on the testnet explorer) before concluding anything. A channel
   once settled PAID on-chain while the tool looked stuck.
8. **The journal is a secret.** It holds channel intent + session keys while a
   channel is open. Mode 600, never print/copy/commit it.
9. **One session per decision.** After a failure/refund, reassess miner, fee,
   and finality before the next session — no blind retry loops.
10. **Discovery + 10 operator gates before spending (DRY).**
    `scripts/discover-miners.mjs` joins offers→miners by miner address
    (never `enclaveKey`), maps modelHash→slug, and gates on capacity,
    `in_progress`, endpoint, slug, reliability ≥ 55%, paid ≤ 30m ago,
    HTTP probe, escrow band 1.0–2.5, and locked < 6 / no young channel
    (flopscan REST). No passing candidate = do not spend. Never
    `--offline`, one spending door only, audit channels via REST not CLI,
    wait 3 minutes before calling a channel failed and STOP if LOCKED.
11. **Prove the miner target in preview.** Upstream cannot target a miner;
    the optional local `--miner` patch filters address/host before ranking
    without changing fee/journal/settlement/claim logic. It cannot select
    a discovery candidate absent from the tool list (real example: `m20`
    passed discovery but was absent; `m01` was the best available target).
12. **Parallel batches: separate homes, different miners, fee reserve.**
    Proven 16 Dec 2026 (4×10 all PAID, refill +80; 8×9.6 → 7 PAID/2 REFUND,
    refill +134). Each parallel session needs its own journal/`KFA_HOME`
    (shared journal = overwrite), a different miner, and balance covering
    total escrow + open fees + possible refund fees. Reclaim/refund failures
    first, then one sequential async refill claim.
13. **Vouchers are not final yet — real compute matters.** A later
    recalculation is expected to count the actual compute processed during
    the session, not just settled escrow. Long prompts and large token
    budgets are safer than short sessions that merely settle.
14. **Refill belongs to the spending account.** The faucet refill and
    voucher are tied to the account that spent and settled; transferring
    balance to someone else does not move voucher or refill rights.

## Layout

```
GUIDE.md                        Full bilingual guide (ID main + EN summaries)
SKILL.md                        Agent skill instructions (ID + EN summary)
README.md                       This file
NOTICE                          Upstream attribution
LICENSE                         MIT (our wrapper/playbook)
scripts/preflight-finality.mjs  Finality lag sampler (RPC wss testnet)
scripts/discover-miners.mjs     Read-only miner discovery: join 3 lists by address + 10 operator gates (DRY)
scripts/run-session.sh          Locked single-session runner + sequential claim
scripts/claim-refill.sh         Async faucet claim (core): retry, same nonce, lock, status checks
patches/miner-filter.md         Local --miner patch: steps, preview, revert, real-session result
prompts/long-prompt.txt         Generic ~900-word prompt example
```

## Bahasa Indonesia

Skill + wrapper + playbook teruji untuk compounding faucet FLOP **testnet**,
di atas kriptolia/flop-agent (MIT) — kode upstream bukan milik kami, lihat
`NOTICE`. **Fitur inti: klaim faucet ASYNC** (`kfa claim --retry-minutes 30`,
antrean async, retry sabar mengikuti `Retry-After`, nonce sama sehingga tidak
bisa dobel klaim) lewat `scripts/claim-refill.sh`, dijalankan sekuensial
setelah PAID atau standalone bila tidak ada spend berjalan — tidak pernah
paralel dengan spend karena journal tertimpa; busy/cap/`spend_missing` adalah
keadaan normal antrean, bukan error; saldo diverifikasi sebelum/sesudah.
Terbukti 13 Des 2026: escrow 0,60 → refill 10; escrow 5 → refill 10;
escrow 6 → refill 12, membuktikan **refill = 2× spend (min 10, cap 1.000/24 jam,
syarat miner_paid ≥ 0,425)**. Batch paralel manual terbukti 16 Des 2026:
4×10 semua PAID refill +80 (saldo 49,113311 → 85,728366), lalu 8×9,6 hasil
7 PAID/2 REFUND refill +134 (saldo → 142,443938, pending 0), dengan
journal/`KFA_HOME` terpisah per sesi, miner berbeda, cadangan fee
≥1,5 FLOP/sesi pada multiplier ~100×, reclaim/refund dulu baru klaim refill
async sekuensial (GUIDE bagian 14). Aturan inti: satu proses flop-agent per
journal/`KFA_HOME` (klaim paralel dengan spend menimpa journal), klaim refill
sekuensial setelah PAID, prompt panjang ~900 kata + `--max-tokens 1024`
(voucher belum final, recalculation menghitung komputasi nyata), filter model
`qwen/qwen3-14b`, fee dinilai dari paymentInfo (estimasi tool meremehkan
4–5×), cek finality lag sebelum spend (macet ratusan blok = tunggu; lag <50
dan bergerak = jalan), `--ignore-fees` hanya keputusan eksplisit operator
bukan default terjadwal, jangan `--allow-unproven`, verifikasi on-chain bila
tool diam, escrow naik bertahap (refund hanya rugi fee), refill/voucher
terikat akun yang spend dan tidak bisa dibagi, journal = secret, testnet
saja, password hanya lewat env. Cara pakai lengkap ada di
[GUIDE.md](GUIDE.md) (panduan dwibahasa: loop compounding, keamanan,
preflight finality, sesi pertama, klaim async, tangga escrow, cek explorer
tanpa connect, kesiapan airdrop, troubleshooting/FAQ, checklist, discovery
miner, batch paralel manual), bagian Usage di atas, dan `SKILL.md`.

## License

MIT for the wrapper, scripts, and documentation in this repo — see
[LICENSE](LICENSE). Upstream kriptolia/flop-agent is MIT by its authors — see
[NOTICE](NOTICE).
