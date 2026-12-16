---
name: flop-compounder
description: Playbook + wrapper teruji untuk compounding faucet FLOP testnet — sesi inference escrow bertahap via kriptolia/flop-agent (kfa), klaim faucet ASYNC (kfa claim --retry-minutes 30) sekuensial setelah PAID, preflight finality, dan aturan anti-proses-ganda. Pakai untuk pekerjaan FLOP testnet inference/refill.
---

# FLOP Compounder — skill & playbook (versi Wikenpedia)

Skill ini membungkus tool upstream **kriptolia/flop-agent** (`kfa`, MIT, v0.1.16)
dengan playbook compounding yang teruji nyata di FLOP **testnet** pada 13 Des 2026.
Kode upstream bukan milik kami — lihat `NOTICE`. Yang kami tambahkan: wrapper aman
(lock anti-proses-ganda, preflight finality, klaim sekuensial) dan aturan main di bawah.
Panduan lengkap dwibahasa untuk manusia ada di [GUIDE.md](GUIDE.md) — baca itu
untuk langkah demi langkah (identitas, preflight, sesi pertama, klaim async,
tangga escrow, cek explorer tanpa connect, kesiapan airdrop,
troubleshooting/FAQ, checklist); file ini adalah versi aturan wajib untuk agen.

## Hasil teruji (13 Des 2026, testnet)

| Sesi escrow | Hasil | Refill faucet |
|---|---|---|
| 0,60 FLOP | settled PAID, miner_paid 0,51 | +10 FLOP |
| 5 FLOP | settled PAID, miner_paid 4,25 | +10 FLOP |
| 6 FLOP | settled PAID, miner_paid 5,10 | **+12 FLOP** |
| 2 FLOP ke `m01` via patch `--miner` | refund penuh, `RECONCILIATION_UNKNOWN`, fee 0,202104 | 0 |

Sesi escrow 6 membuktikan rumus refill faucet: **refill = 2 × finalized spend,
minimum 10 FLOP, cap 1.000 FLOP/akun/24 jam**, dengan syarat
`miner_paid >= 0,425` FLOP setelah grant sebelumnya (settled 0,50 setelah split 15%).
Saldo tumbuh dari 1 FLOP (grant awal) menjadi 20,534135 FLOP dalam sehari.
Spend maksimal yang masih menghasilkan refill penuh: 500 FLOP/hari.

## Hasil teruji batch paralel manual (16 Des 2026, testnet)

| Batch | Hasil | Miner paid | Refill | Saldo |
|---|---|---|---|---|
| 4 sesi × escrow 10 | 4 PAID | 34 FLOP | +80 FLOP | 49,113311 → 85,728366 |
| 8 sesi × escrow 9,6 | 7 PAID, 2 REFUND (termasuk pengganti) | 57,12 FLOP | +134 FLOP | → 142,443938, pending 0 |

Batch paralel hanya aman dengan journal/`KFA_HOME` terpisah per sesi, miner
berbeda per sesi, dan cadangan fee cukup untuk semua channel + kemungkinan
refund; sesudahnya reclaim/refund yang gagal, lalu klaim refill async
sekuensial. Detail: GUIDE bagian 14.

## Aturan wajib (pelajaran dari lapangan)

1. **SATU proses flop-agent per journal/`KFA_HOME`, selalu.** Klaim faucet yang
   berjalan paralel dengan sesi spend di home yang sama menimpa journal
   channel — perintah `recover` jadi tidak menemukan channel yang sedang
   terbuka. Wrapper `scripts/run-session.sh` memakai lock file dan menolak
   jalan bila ada proses `kfa.mjs` lain. Jadwal klaim otomatis harus dimatikan
   selama compounding berjalan. Pengecualian sadar hanya batch paralel manual
   (aturan 19): tiap sesi home/journal sendiri, miner sendiri, klaim refill
   tetap sekuensial sesudah batch.
2. **Klaim faucet ASYNC adalah fitur inti — sekuensial, hanya setelah PAID.**
   Perintah intinya: `kfa claim --retry-minutes 30` (dibungkus
   `scripts/claim-refill.sh`). Antrean faucet bersifat async: tool retry sabar
   ±1×/menit, mengikuti `Retry-After` dari server, dan memakai **nonce request
   yang sama**, jadi retry tidak akan pernah dobel klaim. Urutan compounding:
   spend → verifikasi settled PAID → klaim async → verifikasi saldo
   sebelum/sesudah naik sebesar refill. Klaim juga boleh standalone **bila
   tidak ada spend/proses kfa lain berjalan**, tetapi **tidak pernah paralel
   dengan spend** (journal tertimpa, aturan 1). Respons busy / capacity full /
   `spend_missing` selama menunggu adalah **keadaan normal antrean, bukan
   error**; tanpa settled spend klaim memang akan tertahan/menunggu dan itu
   yang diharapkan. Script klaim menegakkan lock yang sama dan mencetak status
   saldo sebelum dan sesudah.
3. **Prompt panjang + `--max-tokens 1024`.** Voucher = `min(escrow, G_n processed ×
   fixed price)`, jadi compute terproses harus besar. Default tool (prompt pendek,
   max-tokens 128) buruk untuk voucher. Pakai prompt multi-bagian ~900 kata
   (contoh di `prompts/long-prompt.txt`) dan model besar.
4. **Filter model `qwen/qwen3-14b`.** Miner model qwen3-8b tertentu gagal ack
   channel (escrow kembali, fee hangus). Filter `--model qwen/qwen3-14b`
   menghindari miner bermasalah itu dan menaikkan G_n per sesi.
5. **Fee realistis = paymentInfo, bukan estimasi tool.** Estimasi fee tool
   meremehkan fee forceOpen/forceSettle aktual sekitar 4–5× (pernah: estimasi
   0,0661 vs aktual 0,304627 FLOP). Gerbang terjadwal kami: fee realistis
   forceOpen+forceSettle ≤ 0,75 FLOP per sesi dan multiplier ≤ 50×. Pada
   16 Des 2026 multiplier sekitar 100×: fee buka channel teramati
   0,76–0,85 FLOP/sesi dan fee refund 1,22–1,35 FLOP. `--ignore-fees
   --max-fee-multiplier 100` hanya boleh atas keputusan eksplisit operator
   setelah risiko fee dijelaskan — bukan default terjadwal. **Jangan
   `--allow-unproven`** (miner tanpa riwayat PAID harus ditolak).
6. **Cek finality lag sebelum spend.** Lag = best − finalized block.
   - Lag macet ratusan blok → **tunggu**, jangan buka channel.
   - Lag < 50 dan finalized terus bergerak → boleh jalan; tool sendiri menunggu
     finality dan berhenti aman (spent 0) bila macet 10 menit.
   - Pakai `scripts/preflight-finality.mjs` (sampel lag berkala dari RPC testnet).
7. **Escrow naik bertahap.** Mulai 0,60 dari saldo 1, lalu 5, 6, 10, 15, 22, …
   Bila miner gagal/refund, yang hilang hanya fee (~0,2–0,4 FLOP), escrow kembali.
   Makin besar escrow makin besar untung bersih (refill 2×), asal miner terbukti settle.
8. **Tool diam ≠ gagal.** Bila tool tidak merespons lama, verifikasi on-chain
   (status channel/saldo via explorer testnet) sebelum menyimpulkan apa pun.
   Channel pernah settle PAID sendiri di chain meski tool terlihat macet.
9. **Journal = secret.** Journal tool menyimpan intent channel + kunci sesi selama
   channel terbuka. Perlakukan seperti private key: mode 600, jangan tampilkan,
   salin, atau commit.
10. **Testnet saja, secret tidak pernah keluar.** Jangan masukkan seed/private
    key/keystore ke website mana pun; sesi ditandatangani lokal. Password keystore
    hanya lewat env `FLOP_KEY_PASSWORD`, tidak pernah dicetak/di-echo.
    Jangan buat wallet/DID baru untuk compounding; pakai identitas existing.
11. **Satu sesi per keputusan.** Bila sesi gagal/refund, laporkan dan nilai ulang
    miner/fee/finality sebelum sesi berikutnya — jangan retry buta beruntun.
12. **Discovery + 10 gerbang operator sebelum belanja (DRY).** Jalankan
    `node scripts/discover-miners.mjs` (read-only): join offers→miners lewat
    **alamat miner** (jangan `enclaveKey`, terukur 0/20), petakan
    `modelHash`→slug via gateway, lalu gerbang: ada di `/api/miners`,
    `capacity_free_slots>=1`, `in_progress<=30`, endpoint ada, slug ada,
    reliability `settled/(settled+timeout)>=55%` bila facts ada,
    `recentPaidSettlementAt<=30m` bila ada, probe HTTP
    `/health`→`/v1/health`→`/` timeout 6s, escrow band default 1,0–2,5,
    total locked<6 + tidak ada channel <30m (audit REST flopscan
    `compute-channels?agent=<SS58>` bila `--agent` diberikan). Urut
    in_progress terkecil → slot terbanyak → escrow termurah.
    **Tidak ada kandidat lolos = diam, jangan belanja.** Kandidat gerbang
    6/7 n/a belum terverifikasi — perlakukan ekstra hati-hati. Kalibrasi
    band 1–2 terbaik adalah data operator eksternal (20 channel), bukan
    data kita; tangga escrow kita (5/6 PAID, 10 ack timeout) tetap berlaku
    sebagai trade-off kecepatan vs winrate (GUIDE bagian 8 & 13).
13. **Jangan pernah `--offline`** untuk transaksi bertanda tangan — tanda
    tangan rusak (`bad signature`), pernah membakar 6,6 FLOP operator.
14. **Satu pintu belanja.** Selain satu proses (aturan 1): matikan cron/
    penembak lain; dua penembak bersamaan menumpuk channel. Cron harus
    wrapper cepat → worker detached + lock file, senyap kecuali hasil/
    masalah.
15. **Audit channel lewat REST, bukan CLI.** `flop channel list` sering
    kosong walau `--include-closed`; pakai
    `GET https://testnet.flopscan.io/api/compute-channels?agent=<SS58>`.
16. **Channel lambat: tunggu 3 menit sebelum anggap gagal** — sering settle
    belakangan. Bila tetap LOCKED: **STOP**, jangan buka channel baru /
    pindah miner di run yang sama (escrow numpuk).
17. **Aturan uang:** dry-run dulu, transaksi hanya keputusan eksplisit,
    verifikasi receipt + baca ulang state on-chain, laporkan angka
    (saldo, PAID/LOCKED/REFUNDED, winrate, biaya nyata), batasi eksposur.
    Ingat batas **3 grant/24 jam/IP** selain cap 1.000/akun; klaim tanpa
    spend ditolak `agent_spend_missing` (aturan, bukan bug).
18. **Target miner harus terbukti di preview.** Upstream `kfa` tidak punya
    opsi memilih miner; ranking-nya bisa memilih miner non-flopmesh yang
    gagal gerbang. Bila memakai patch lokal `--miner`
    ([patches/miner-filter.md](patches/miner-filter.md)): backup
    `.bak-operator`, tambah `"miner"` ke `KNOWN_OPTIONS`, filter
    alamat/host case-insensitive sebelum ranking, syntax check, lalu
    preview dan verifikasi miner terpilih. Jangan ubah fee/journal/
    settle/klaim. Filter hanya memilih miner yang sudah ada di daftar
    tool — contoh nyata `m20` lolos discovery tetapi tidak ada di daftar
    tool (quantnode `m01`–`m08`), jadi target terbaik yang tersedia
    `m01`. Hasil sesi escrow 2 ke `m01`: channel terbuka, miner
    merespons, cooperative settlement tidak terverifikasi karena WS RPC
    putus (`RECONCILIATION_UNKNOWN`), refund penuh 2, fee aktual
    0,202104, `miner_paid`/refill 0, saldo 20,403925 → 20,201821,
    pending 0. Setelah hasil begitu, verifikasi on-chain dan nilai ulang;
    jangan channel pengganti membabi buta.

19. **Batch paralel manual (terbukti 16 Des 2026).** Rumus ukuran batch:
    `total escrow + cadangan fee ≤ saldo`, dengan cadangan fee minimal
    `jumlah sesi × 1,5 FLOP` pada multiplier ~100× (fee buka 0,76–0,85 +
    ruang fee refund 1,22–1,35 bila gagal). Contoh: saldo 49,11 → 4×10
    (escrow 40, cadangan ±9,11) semua PAID, refill +80; saldo 85,73 → 8×9,6
    (escrow 76,8, cadangan ±8,93) hasil 7 PAID/2 REFUND, refill +134.
    Syarat wajib: journal/`KFA_HOME` terpisah per sesi, miner berbeda per
    sesi (reliability/recentPaid/slot/probe terbaik, hindari yang baru
    timeout), prompt panjang + max-tokens 1024, preview membuktikan miner
    dan escrow sebelum kirim. Urutan akhir batch: verifikasi PAID/REFUND
    on-chain per channel → reclaim/refund yang gagal → klaim refill async
    sekuensial sampai saldo naik/429 → catat angka. Jangan klaim refill
    paralel dengan spend.
20. **Voucher belum final — komputasi nyata yang dihitung.** Recalculation
    voucher disebut menghitung komputasi benar yang diproses miner selama
    sesi, bukan cuma escrow yang settle. Prompt panjang dan token besar
    lebih aman daripada sesi pendek asal settle; jangan korbankan isi sesi
    demi jumlah sesi.
21. **Refill tidak bisa dibagi.** Refill dan voucher terikat akun yang
    spend/settle. Transfer saldo ke orang lain tidak memindahkan voucher
    atau hak refill, dan identitas/keystore tidak pernah dibagikan.
22. **Multiplier 100× adalah keputusan operator, bukan mode otomatis.**
    Pada multiplier ~100× fee per sesi bisa menelan ±8–14% escrow 10.
    Loop terjadwal tetap memakai gerbang ≤50× dan tidak belanja di atasnya;
    batch manual di atas gerbang hanya setelah risiko dijelaskan dan
    operator memilih gas secara eksplisit.

## Cara pakai

```bash
# 1. Install upstream kfa (lihat README)
# 2. Discovery miner + 10 gerbang operator (DRY, read-only)
node scripts/discover-miners.mjs --model qwen/qwen3-14b

# 3. Preflight finality
node scripts/preflight-finality.mjs --samples 3 --interval 30

# 4. Satu sesi compounding (lock + cek proses + klaim async sekuensial)
FLOP_KEY_PASSWORD=... KFA_DIR=~/flop-agent KEYSTORE=~/flop-work/keystore.json \
  scripts/run-session.sh --escrow 6 --claim-after-paid

# 5. Atau klaim faucet async saja (standalone, hanya bila tidak ada spend berjalan)
FLOP_KEY_PASSWORD=... KFA_DIR=~/flop-agent KEYSTORE=~/flop-work/keystore.json \
  scripts/claim-refill.sh --retry-minutes 30
```

Variabel lingkungan: `KFA_DIR` (folder clone kriptolia/flop-agent), `KEYSTORE`
(path keystore milikmu), `FLOP_KEY_PASSWORD` (password keystore, hanya env),
`MODEL` (default `qwen/qwen3-14b`), `PROMPT_FILE` (default `prompts/long-prompt.txt`).

## English summary

Field-tested playbook + safe wrapper for compounding the FLOP **testnet** faucet
on top of kriptolia/flop-agent (MIT). **Core feature: the async faucet claim**
(`kfa claim --retry-minutes 30` — patient retries, `Retry-After` honoured, same
nonce so no double-claim), wrapped by `scripts/claim-refill.sh` with lock and
before/after balance checks; run it sequentially after PAID or standalone when
no spend is running, never in parallel with a spend; busy/cap/`spend_missing`
is a normal queue state, not an error. Proven 13 Dec 2026: escrow 0.60 → refill 10,
escrow 5 → refill 10, escrow 6 → refill 12, proving **refill = 2× finalized spend
(min 10, cap 1,000/24h, requires miner_paid ≥ 0.425)**. Core rules: exactly one
flop-agent process at a time (parallel claims overwrite the channel journal),
claim refill sequentially only after PAID, long ~900-word prompt + `--max-tokens
1024`, filter `--model qwen/qwen3-14b`, judge fees by paymentInfo (the tool's
estimate understates actual fees 4–5×), check finality lag before spending
(hundreds of blocks behind = wait; lag < 50 and moving = go), never
`--ignore-fees`/`--allow-unproven`, verify on-chain if the tool goes quiet,
scale escrow gradually (a refund only costs the fee), treat the journal as a
secret, testnet only, password via env only. Before spending, run the
read-only discovery (`scripts/discover-miners.mjs`): join offers to miners
by miner address (never enclaveKey), map modelHash to slug via the gateway,
apply the 10 operator gates (capacity, in_progress, endpoint, slug,
reliability ≥ 55%, paid ≤ 30m, HTTP probe, escrow band 1.0–2.5, locked < 6
with no young channel via flopscan REST); no passing candidate means do
not spend. Never `--offline`, exactly one spending door, audit channels
via REST not CLI, wait 3 minutes before calling a channel failed and STOP
if it stays LOCKED, dry-run first and verify on-chain state; remember the
3 grants/24h/IP limit. Upstream kfa cannot target a miner and may rank a
gate-failing non-flopmesh miner first; if using the documented local
`--miner` patch, back up first, filter address/host before ranking,
syntax-check, and prove the target in preview without touching
fee/journal/settlement/claim logic. The filter only selects miners
already in the tool list (`m20` passed discovery but was absent, so
`m01` was the best available target); its 2 FLOP session refunded after
`RECONCILIATION_UNKNOWN`, fee 0.202104, no refill, pending 0.
