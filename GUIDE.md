# Panduan Lengkap FLOP Compounder (GUIDE)

Panduan dwibahasa untuk compounding faucet **FLOP testnet** memakai skill +
wrapper ini di atas tool upstream
[kriptolia/flop-agent](https://github.com/kriptolia/flop-agent) (`kfa`, MIT).
Bahasa utama: Indonesia. Setiap bagian besar ditutup ringkasan Inggris
(*English summary*). Aturan singkat untuk agen ada di [SKILL.md](SKILL.md),
ringkasan repo di [README.md](README.md).

> ⚠️ **Testnet saja.** Token FLOP testnet tidak bernilai uang. Jangan pakai
> wallet mainnet, jangan masukkan seed phrase / private key / keystore ke
> website mana pun, dan jangan bagikan passphrase keystore-mu. Semua sesi
> ditandatangani lokal di mesinmu sendiri.

---

## 1. Gambaran loop compounding

Faucet FLOP testnet membayar **refill = 2 × finalized spend**, minimum
10 FLOP, cap 1.000 FLOP/akun/24 jam, dengan syarat `miner_paid >= 0,425`
FLOP sejak grant sebelumnya (settled 0,50 setelah split 15%). Artinya:
belanjakan FLOP untuk inference berbayar yang settle PAID, lalu klaim
refill-nya, dan saldo tumbuh. Escrow dinaikkan bertahap supaya untung
bersih per sesi makin besar.

```
starter grant 1 FLOP
      │
      ▼
sesi escrow 0,60 ── settled PAID (miner_paid 0,51) ──► klaim faucet ASYNC
      │                                                    refill +10
      ▼                                                    │
saldo ±10,4 ◄──────────────────────────────────────────────┘
      │
      ▼
sesi escrow 5 ── PAID (miner_paid 4,25) ──► klaim ASYNC ──► refill +10
      │
      ▼
sesi escrow 6 ── PAID (miner_paid 5,10) ──► klaim ASYNC ──► refill +12
      │                                        (membuktikan refill = 2× spend)
      ▼
escrow naik bertahap: 10 → 15 → 22 → …
(refill tetap 2× spend, cap 1.000/24 jam)
```

Hasil teruji 13 Des 2026 (testnet): escrow 0,60 → refill 10; escrow 5 →
refill 10; escrow 6 → refill 12. Saldo tumbuh dari 1 FLOP menjadi
20,534135 FLOP dalam sehari. Angka di panduan ini hanya yang terverifikasi
itu; hasilmu bisa berbeda tergantung miner, fee, dan kondisi jaringan.

Aturan resmi bisa dibaca gratis (0 transaksi) sebelum mulai:

```bash
curl -s https://faucet.flop.network/        # teks aturan resmi
curl -s https://faucet.flop.network/chain   # asyncClaims, refillFlop, cap
curl -s https://faucet.flop.network/limits  # queue, pool, limit per IP
```

Yang penting dari `/chain` (terverifikasi 13 Des 2026):
`asyncClaims = true`, `agentClaims.refillFlop = 10`,
`refillSpendMultiplier = 2`, `minimumRefillSpendFlop = 0,425`,
`rolling24HourCapFlop = 1000`. Selain cap per akun, ada juga batas
**3 grant / 24 jam per IP** — klaim dari IP yang sama berulang kali bisa
tertahan meski akunmu masih di bawah cap. Klaim tanpa spend akan ditolak
`agent_spend_missing`; itu bukan bug, itu aturan: belanja dulu, baru klaim.

*English summary: The faucet refills 2× your finalized spend (min 10,
cap 1,000/24h, requires miner_paid ≥ 0.425). Spend on settled inference,
claim the refill with the async claim, scale escrow gradually:
0.60 → 5 → 6 → 10 → 15 → 22 … Proven 13 Dec 2026: 0.60→+10, 5→+10,
6→+12, balance 1 → 20.534135 FLOP in a day.*

---

## 2. Prasyarat & keamanan

Prasyarat:

- Node.js ≥ 20.
- Mesin yang bisa jalan terus selama sesi (sesi bisa makan waktu belasan
  sampai puluhan menit; klaim async bisa menunggu antrean).
- Identitas/keystore FLOP testnet milikmu sendiri (bagian 3).
- Saldo starter dari faucet (1 FLOP untuk akun baru).

Aturan keamanan (tidak bisa ditawar):

1. **Testnet saja.** Jangan pernah pakai wallet/seed mainnet.
2. **Backup identitas offline.** Keystore + passphrase = kendali akun.
   Simpan salinan terenkripsi di tempat offline yang aman. Siapa pun yang
   memegang keduanya mengendalikan akunmu.
3. **Journal = secret.** Journal tool menyimpan intent channel + kunci
   sesi selama channel terbuka. Perlakukan seperti private key: mode 600,
   jangan tampilkan, salin, screenshot, atau commit.
4. **Satu proses flop-agent per journal/`KFA_HOME`, selalu.** Klaim yang
   berjalan paralel dengan spend di home yang sama menimpa journal channel
   dan merusak recovery. Wrapper di repo ini menegakkannya dengan lock
   file + cek proses. Matikan jadwal klaim otomatis selama compounding
   berjalan. Satu-satunya pengecualian adalah batch paralel manual
   (bagian 14) dengan journal/`KFA_HOME` terpisah per sesi.
5. **Jangan screenshot passphrase/seed.** Jangan kirim passphrase, seed,
   private key, atau isi keystore ke chat/situs/orang mana pun. Password
   hanya lewat env `FLOP_KEY_PASSWORD`, tidak pernah di-echo.
6. **Rotasi passphrase bila terekspos.** Bila passphrase sempat terlihat
   orang lain (mis. tidak sengaja ter-screenshot), segera enkripsi ulang
   keystore dengan passphrase baru acak kuat, verifikasi passphrase lama
   ditolak dan alamat tetap sama, lalu hapus file sementara. Akun dan
   saldo tidak berubah; hanya file keystore lama yang tidak bisa dibuka
   lagi dengan passphrase lama.
7. **Secret tidak masuk website.** Tidak ada langkah di panduan ini yang
   memintamu menempel seed/private key/keystore ke situs. Tanda tangan
   selalu lokal.

*English summary: Node ≥ 20, your own testnet identity, starter balance.
Testnet only; back up identity offline; the journal is a secret; exactly
one flop-agent process at a time; never screenshot or share
passphrase/seed; rotate the passphrase (re-encrypt the keystore, verify
the old one is rejected and the address is unchanged) if it was ever
exposed; secrets never go into websites — signing is always local.*

---

## 3. Buat identitas/keystore lokal & klaim starter async

Tidak ada login email/password di FLOP testnet. Identitasmu adalah
keypair lokal (DID + file keystore JSON terenkripsi passphrase, mode 600).
Alamat publiknya berbentuk SS58 (diawali `5…`); alamat contoh generik:
`5ContohAlamatPublikTestnetSajaBukanMilikSiapaPun`.

Langkah:

1. Ikuti panduan upstream kriptolia/flop-agent (`GUIDE.md` di repo
   upstream) untuk membuat identitas/keystore lokalmu. Simpan file
   keystore di folder privat (mis. `~/flop-work/keystore.json`, mode 600)
   dan passphrase-nya terpisah, tidak pernah di-echo ke terminal yang
   terekam/screenshot.
2. Backup keystore + passphrase secara offline sebelum lanjut.
3. Klaim grant starter 1 FLOP dengan klaim faucet **async** (fitur inti,
   detail di bagian 7):

   ```bash
   FLOP_KEY_PASSWORD='passphrase-keystore-mu' \
   KFA_DIR=~/flop-agent \
   KEYSTORE=~/flop-work/keystore.json \
     scripts/claim-refill.sh --retry-minutes 30
   ```

   Akun baru bersaldo nol memenuhi syarat starter. Pesan busy/capacity
   selama menunggu adalah perilaku antrean normal, bukan error.
4. Verifikasi saldo naik menjadi 1 FLOP (status dicetak script sebelum
   dan sesudah klaim).

*English summary: No email/password login — your identity is a local
keypair (DID + encrypted keystore JSON, mode 600). Create it via the
upstream guide, back it up offline, then claim the 1 FLOP starter grant
with the async claim (`scripts/claim-refill.sh --retry-minutes 30`);
busy/capacity while waiting is normal queue behaviour.*

---

## 4. Install upstream kfa + skill ini

```bash
# 1. Tool upstream (kriptolia/flop-agent, MIT) — bukan bagian repo ini
git clone https://github.com/kriptolia/flop-agent.git ~/flop-agent
cd ~/flop-agent && npm install

# 2. Skill + wrapper ini
git clone https://github.com/Wikenpedia/flop-compounder-skill.git
cd flop-compounder-skill
```

Struktur repo ini:

```
GUIDE.md                        Panduan lengkap ini (ID + ringkasan EN)
SKILL.md                        Instruksi agen / aturan wajib singkat
README.md                       Ringkasan repo
NOTICE                          Atribusi upstream
LICENSE                         MIT (wrapper/playbook kami)
scripts/preflight-finality.mjs  Sampler lag finality (RPC wss testnet)
scripts/discover-miners.mjs     Discovery miner read-only + 10 gerbang operator (DRY)
scripts/run-session.sh          Runner satu sesi + lock + klaim sekuensial
scripts/claim-refill.sh         Klaim faucet ASYNC (inti): retry, nonce sama, lock
patches/miner-filter.md         Patch lokal --miner: langkah, preview, revert
prompts/long-prompt.txt         Contoh prompt panjang ±900 kata
```

Variabel lingkungan:

| Variabel | Arti | Default |
|---|---|---|
| `KFA_DIR` | Folder clone kriptolia/flop-agent | `~/flop-agent` |
| `KEYSTORE` | Path file keystore JSON milikmu | *(wajib)* |
| `FLOP_KEY_PASSWORD` | Passphrase keystore, hanya lewat env | *(wajib)* |
| `MODEL` | Filter model miner | `qwen/qwen3-14b` |
| `PROMPT_FILE` | File prompt panjang | `prompts/long-prompt.txt` |

Catatan: jangan tulis passphrase asli ke dalam file script, riwayat shell
yang dibagikan, atau commit. Pakai env saat menjalankan, lalu unset.

*English summary: Clone upstream kfa and this skill, `npm install`
upstream. Env vars: `KFA_DIR`, `KEYSTORE`, `FLOP_KEY_PASSWORD` (env only,
never committed/echoed), `MODEL` (default `qwen/qwen3-14b`),
`PROMPT_FILE` (default `prompts/long-prompt.txt`).*

---

## 5. Preflight finality: cara baca lag & keputusan jalan/tunggu

Finality lag = blok best − blok finalized. Channel inference butuh
finalisasi yang bergerak; membuka channel saat finalisasi macet membuat
sesi gagal aman (spent 0) atau menunggu lama.

```bash
node scripts/preflight-finality.mjs --samples 3 --interval 30
```

Cara membaca hasil (contoh format keluaran):

```
sample 1/3: best=1348192 finalized=1348184 lag=8
sample 2/3: best=1348203 finalized=1348195 lag=8
sample 3/3: best=1348214 finalized=1348206 lag=8
OK: lag 8 (<50) and finalized is moving. ...
```

Keputusan:

- **Lag macet ratusan blok, atau finalized tidak bergerak antar sampel →
  TUNGGU.** Jangan buka channel. Cek lagi beberapa menit kemudian.
  (Exit code script: 2.)
- **Lag < 50 dan finalized terus bergerak → JALAN.** Tool upstream sendiri
  tetap menunggu finality dan berhenti aman (spent 0) bila macet
  10 menit. (Exit code: 0.)
- Lag berosilasi (mis. 19 → 4 → 19 → 32 → 4 → 20) berarti finalized
  bergerak dalam lonjakan. Itu jauh lebih baik daripada macet ratusan,
  tetapi tetap nilai risikonya: kegagalan karena finality terbukti
  spent 0 tanpa kerugian, jadi yang hilang hanya waktu.

*English summary: Lag = best − finalized. Stuck hundreds of blocks or
finalized not moving → wait (exit 2). Lag < 50 and finalized moving →
go (exit 0); the tool also waits for finality itself and stops safely
(spent 0) if stalled 10 minutes.*

---

## 6. Sesi pertama escrow 0,60 langkah demi langkah

Dari saldo starter 1 FLOP, sesi pertama escrow **0,60**: cukup untuk
settled ≥ 0,50 (membuka refill pertama 10), dan menyisakan ruang untuk fee.

Parameter lengkap yang dipakai wrapper (dan alasannya):

| Parameter | Nilai | Alasan |
|---|---|---|
| `--budget / --per-session / --max-per-session` | sama dengan escrow | tepat satu sesi sebesar escrow |
| `--sessions` | `1` | satu sesi per keputusan, tanpa retry buta |
| `--model` | `qwen/qwen3-14b` | hindari miner qwen3-8b yang gagal ack; G_n lebih besar |
| `--max-tokens` | `1024` | compute terproses besar untuk voucher |
| `--prompt` | prompt panjang ±900 kata | voucher = `min(escrow, G_n × fixed price)` |
| `--ignore-fees` | **tidak untuk terjadwal** | penjaga fee tetap aktif; hanya keputusan eksplisit operator (bagian 14) |
| `--allow-unproven` | **tidak pernah** | miner tanpa riwayat PAID harus ditolak |

Prompt: pakai prompt multi-bagian panjang (contoh generik
`prompts/long-prompt.txt`, ±900 kata). Default tool (prompt pendek,
max-tokens 128) buruk untuk voucher karena compute terproses kecil.

Fee: nilai dari **paymentInfo realistis** (forceOpen + forceSettle),
bukan estimasi tool — estimasi tool meremehkan fee aktual sekitar 4–5×
(pernah teramati: estimasi 0,0661 vs aktual 0,304627 FLOP). Gerbang kami:
**fee realistis ≤ 0,75 FLOP per sesi**. Di atas itu, tunggu fee turun.

Langkah sesi pertama:

```bash
# 0. Discovery miner + 10 gerbang operator (DRY, read-only — bagian 13)
#    Tidak ada kandidat lolos = JANGAN belanja.
node scripts/discover-miners.mjs --model qwen/qwen3-14b

# 1. Preflight finality (bagian 5) — harus OK
node scripts/preflight-finality.mjs --samples 3 --interval 30

# 2. Satu sesi escrow 0,60 + klaim refill async sekuensial setelah PAID
FLOP_KEY_PASSWORD='passphrase-keystore-mu' \
KFA_DIR=~/flop-agent \
KEYSTORE=~/flop-work/keystore.json \
  scripts/run-session.sh --escrow 0.60 --claim-after-paid
```

Yang terjadi: wrapper mengambil lock, menolak jalan bila ada proses
`kfa.mjs` lain, mencetak status sebelum, menjalankan tepat satu sesi,
mencetak status sesudah, lalu — hanya bila spend selesai bersih —
menjalankan klaim async sekuensial (bagian 7). Hasil teruji sesi ini:
settled PAID, miner_paid 0,51, refill +10.

Bila tool terlihat diam lama: **diam ≠ gagal.** Verifikasi on-chain
(status/saldo via explorer, bagian 9) sebelum menyimpulkan apa pun;
channel pernah settle PAID sendiri di chain meski tool terlihat macet.

*English summary: First session escrow 0.60 from the 1 FLOP starter
(settled ≥ 0.50 unlocks the first 10 refill, leaves fee headroom).
Parameters: budget/per-session/max = escrow, sessions 1,
`--model qwen/qwen3-14b`, `--max-tokens 1024`, long ~900-word prompt,
never `--ignore-fees`/`--allow-unproven`. Judge fees by realistic
paymentInfo (tool estimate understates actual fees 4–5×); gate
≤ 0.75 FLOP/session. A quiet tool is not proof of failure — verify
on-chain.*

---

## 7. Klaim faucet ASYNC (fitur inti)

Perintah intinya dari upstream:

```bash
kfa claim --retry-minutes 30
```

dibungkus aman oleh `scripts/claim-refill.sh` (lock anti-proses-ganda +
status saldo sebelum/sesudah).

Cara kerja antrean async:

- Faucet bersifat **asinkron**: request masuk antrean dan diproses
  bergiliran, bukan langsung cair saat itu juga.
- Tool **retry sabar** kurang lebih sekali per menit selama jendela
  `--retry-minutes`, mengikuti header **`Retry-After`** dari server —
  jangan retry lebih agresif dari itu.
- Setiap retry memakai **nonce request yang sama**, jadi retry tidak akan
  pernah dobel klaim. Bila hasil request sebelumnya tidak diketahui,
  klaim berikutnya mengulang request yang sama itu.
- Respons **busy / capacity full / `spend_missing`** selama menunggu
  adalah **keadaan normal antrean, bukan error**. Tanpa settled spend
  sejak grant sebelumnya memang belum ada yang bisa di-refill, jadi klaim
  tertahan/menunggu dan itu yang diharapkan.

Kapan menjalankan klaim:

- **Sekuensial setelah PAID (loop compounding):** spend → verifikasi
  settled PAID → klaim async → verifikasi saldo naik sebesar refill
  (2× spend, min 10). `run-session.sh --claim-after-paid` melakukan ini
  otomatis setelah spend selesai bersih.
- **Standalone:** boleh, **hanya bila tidak ada spend/proses kfa lain
  berjalan** (mis. klaim starter, atau refill yang belum sempat diklaim).
- **Paralel dengan spend: TERLARANG.** Klaim yang jalan bersamaan spend
  menimpa journal channel; recovery jadi tidak menemukan channel yang
  terbuka, termasuk di tengah batch paralel (bagian 14): klaim refill
  selalu sesudah batch selesai dan refund beres. Script menolak jalan
  bila lock/proses lain terdeteksi —
  jangan akali penolakan itu, dan matikan jadwal klaim otomatis selama
  compounding.

```bash
# Klaim async standalone (pastikan tidak ada spend berjalan)
FLOP_KEY_PASSWORD='passphrase-keystore-mu' \
KFA_DIR=~/flop-agent \
KEYSTORE=~/flop-work/keystore.json \
  scripts/claim-refill.sh --retry-minutes 30
```

Detail protokol klaim async (untuk memahami log tool; tool upstream yang
menandatangani dan mengirimnya, kamu tidak perlu POST manual):

```
POST https://faucet.flop.network/v1/testnet/agent-claims
body: { address, nonce (epoch milidetik),
        signature atas "flop-faucet-agent/v1|<genesisHash>|<SS58>|<nonce>",
        async: true }
```

- `200/201/202` — job diterima, klaim sedang diproses. Balasan boleh
  **tanpa id/token polling**; bukti final adalah **saldo on-chain naik**,
  bukan hasil polling. Jangan simpulkan gagal hanya karena polling tidak
  tersedia.
- `503 faucet_busy` — ulangi dengan **nonce yang sama**, jeda =
  `retryAfterSeconds` (selalu ±30 detik) + jitter kecil. Retry-After saat
  busy adalah backoff tetap, bukan jadwal slot: perbanyak percobaan sabar,
  jangan menunggu lama sekali. Teramati klaim berhasil setelah 30× 503
  dalam ±15 menit.
- `429 rate_limited` — **STOP**, simpan Retry-After. Blokir rate-limit
  (mis. Cloudflare 1015) bisa berlangsung ±1 jam; ingat juga batas
  3 grant/24 jam/IP.
- `401 claim_signature_invalid` — signature salah, bukan masalah antrean.
- `400 claim_invalid` — payload kurang.

Cek voucher (read-only, tanpa connect):
`GET https://testnet-reader.flop.network/api/accounts/<SS58>/vouchers`
mengembalikan `streams[].mints`, `streams[].totalUnits`, dan `recent[]`.

*English summary: Core feature — `kfa claim --retry-minutes 30`. The
faucet queue is asynchronous: patient retries (~1/min), `Retry-After`
honoured, same request nonce so no double-claim. Busy/capacity/
`spend_missing` is a normal queue state, not an error. Run it
sequentially after PAID, or standalone when nothing else runs — never in
parallel with a spend (journal overwrite).*

---

## 8. Naik escrow bertahap & batas refill

Tangga escrow yang dipakai: **0,60 → 5 → 6 → 10 → 15 → 22 → …** Naik
hanya setelah sesi sebelumnya terbukti settle PAID dan refill cair.
Makin besar escrow, makin besar untung bersih per sesi (refill 2× spend
dikurangi fee), asal miner-nya terbukti settle.

Batas-batasnya:

- **Cap refill 1.000 FLOP/akun/24 jam** (rolling). Spend maksimal yang
  masih menghasilkan refill penuh: **500 FLOP/hari**. Di atas itu refill
  terpotong cap.
- Escrow satu sesi secara teori bisa sampai sebesar saldo dikurangi
  cadangan fee, tetapi batas channel/miner untuk escrow sangat besar
  belum tentu terbukti — karena itu naik bertahap, jangan langsung besar.
- Syarat refill tetap: `miner_paid >= 0,425` sejak grant sebelumnya.

Risiko kegagalan:

- **Miner gagal / ack timeout:** channel kedaluwarsa
  (`FORCE_OPEN_EXPIRED`), escrow kembali, yang hilang hanya fee
  (teramati ±0,13–0,34 FLOP). Tidak ada refill karena tidak PAID.
  Pengalaman kami: escrow 5 dan 6 settle PAID dengan filter
  `qwen/qwen3-14b`, tetapi percobaan escrow 10 pernah ack timeout dan
  escrow kembali utuh (rugi fee saja).
- **Finality macet:** tool berhenti aman sebelum channel dibuka,
  spent 0, fee 0. Yang hilang hanya waktu.
- Setelah gagal/refund: **nilai ulang** miner, fee, dan finality sebelum
  sesi berikutnya. Satu sesi per keputusan, jangan retry buta beruntun,
  dan jangan jalankan sesi kedua untuk "menebus" kegagalan tanpa
  penilaian ulang.

Trade-off band kecil vs tangga escrow: data kalibrasi operator eksternal
(bagian 13) menunjukkan band escrow 1–2 FLOP punya winrate/EV terbaik per
percobaan, sedangkan tangga escrow besar (5 → 6 → 10 …) yang kami pakai
tumbuh lebih cepat per sesi PAID tetapi mempertaruhkan fee dan waktu
tunggu ack yang lebih besar, dan sampel escrow besar masih kecil.
Pilihannya: band kecil untuk winrate dan paparan rendah, tangga besar
untuk kecepatan — keduanya tetap wajib melewati discovery + 10 gerbang
(bagian 13) dan penilaian ulang setelah gagal.

*English summary: Scale escrow gradually (0.60 → 5 → 6 → 10 → 15 → 22…)
only after PAID + refill verified. Refill cap 1,000/24h means max
500 FLOP/day of spend earns a full refill. A failed/ack-timeout session
refunds escrow and only burns the fee (~0.13–0.34 observed); a finality
stall stops safely at spent 0. Reassess before any retry.*

---

## 9. Cek saldo & voucher di explorer (tanpa connect)

Cek saldo tidak butuh connect wallet dan tidak butuh login. Buka explorer
testnet resmi (testnet.flopscan.io), lalu **tempel alamat publikmu** di
kolom pencarian dan buka halaman akunnya. Alamat publik aman dibagikan;
yang tidak boleh keluar hanya seed/private key/passphrase/keystore.

Yang dibaca di halaman akun:

- **Balance** — saldo FLOP testnet saat ini (contoh tampilan: `20.4039`).
- **Voucher balances → Agent (Available / Escrowed)** — voucher Agent
  yang sudah ter-mint dari sesi inference settled. Sebagai contoh hasil
  teruji: setelah tiga sesi settled (escrow 0,60 + 5 + 6), voucher Agent
  tersedia **11,6** dengan escrowed 0. Voucher inilah jejak kontribusi
  inference-mu, terpisah dari saldo FLOP.
- **Inference spent** — total escrow inference yang sudah settle
  (contoh dari hasil yang sama: 9,86 dari 3 channel settled; selisihnya
  dari total escrow adalah bagian split/fee).
- **Nonce / First Seen / Transactions / Compute Channels** — riwayat
  aktivitas akun untuk verifikasi sesi tertentu.

Pakai halaman ini untuk verifikasi independen: setelah sesi PAID dan
klaim refill, Balance harus naik sebesar refill dan voucher Agent
bertambah; bila tool terlihat macet, halaman akun adalah bukti on-chain
sebelum menyimpulkan sesi gagal.

*English summary: No wallet connection or login needed to check —
paste your public address into the official testnet explorer
(testnet.flopscan.io). Read Balance, Voucher balances → Agent
(e.g. 11.6 available after the three proven settled sessions), and
Inference spent. Use it as independent on-chain verification.*

---

## 10. Kesiapan airdrop

- **Alamatmu adalah wallet-mu.** Aktivitas compounding (sesi settled,
  voucher Agent) tercatat on-chain atas alamat publik identitasmu,
  meskipun kamu tidak pernah connect wallet ke situs mana pun.
- **Simpan backup identitas** (keystore + passphrase) secara offline dan
  aman. Itu kunci kendali akunmu untuk klaim apa pun di masa depan;
  kehilangannya berarti kehilangan akses akun.
- **Klaim hanya lewat kanal resmi.** Bila suatu saat ada pengumuman
  airdrop/klaim, verifikasi dari kanal resmi FLOP, ketik sendiri alamat
  situs resminya (jangan klik tautan dari DM), dan baca syaratnya sebelum
  tanda tangan apa pun. Waspada situs palsu yang meminta seed phrase —
  klaim resmi tidak pernah butuh seed/private key-mu ditempel ke website.
- **Tanda tangan dengan akun yang sama.** Mekanisme klaim pastinya
  mengikuti pengumuman resmi saat itu; yang penting akun yang sama dengan
  yang punya riwayat voucher tetap bisa kamu kendalikan dari backup
  identitasmu.
- Panduan ini tidak menjanjikan airdrop apa pun; testnet bisa reset dan
  aturan bisa berubah. Yang bisa disiapkan dari sekarang hanya:
  aktivitas on-chain yang bersih + backup identitas yang aman.

*English summary: Your address is your wallet — settled sessions and
Agent vouchers are recorded on-chain without ever connecting to a site.
Keep an offline identity backup, only ever claim via official channels
(type the official domain yourself, never paste a seed into a website),
and sign with the same account. No airdrop is promised; testnets can
reset.*

---

## 11. Troubleshooting & FAQ

### Troubleshooting

- **Miner acknowledgement timed out** — escrow kembali
  (`FORCE_OPEN_EXPIRED`), hilang hanya fee (±0,13–0,34 teramati). Nilai
  ulang miner/finality sebelum mencoba lagi; jangan retry buta.
- **Finality lag macet ratusan blok** — tunggu. Tool berhenti aman
  spent 0 bila macet 10 menit; tidak ada dana hilang. Cek lagi dengan
  preflight (bagian 5).
- **Klaim tertahan busy / capacity / `spend_missing`** — normal (bagian
  7). Tanpa settled spend sejak grant sebelumnya belum ada refill.
  Biarkan antrean async bekerja mengikuti `Retry-After`.
- **Tool diam lama** — verifikasi on-chain dulu (bagian 9). Channel bisa
  settle PAID sendiri meski tool terlihat macet; jangan mulai proses
  kedua sebelum status jelas.
- **Wrapper menolak jalan: proses kfa lain / lock terpegang** — memang
  disengaja. Tunggu proses itu selesai; jangan jalankan klaim dan spend
  paralel, dan matikan jadwal klaim otomatis selama compounding.
- **Fee terasa besar** — bandingkan dengan paymentInfo realistis, bukan
  estimasi tool (meremehkan 4–5×). Di atas gerbang terjadwal
  0,75 FLOP/sesi / multiplier 50×, tunggu fee turun. `--ignore-fees`
  hanya keputusan eksplisit operator untuk batch manual (bagian 14),
  bukan jalan pintas terjadwal.
- **Refill tidak sebesar 2× spend** — cek: spend benar-benar finalized?
  `miner_paid >= 0,425` sejak grant sebelumnya? Sudah menyentuh cap
  1.000/24 jam? Refill minimum 10, jadi spend kecil tetap 10.
- **Passphrase terekspos** — rotasi segera (bagian 2 poin 6): enkripsi
  ulang keystore dengan passphrase baru, verifikasi yang lama ditolak
  dan alamat sama, hapus file sementara.
- **Kandidat discovery tidak bisa dipilih tool** — `kfa` upstream tidak
  punya opsi target miner dan ranking-nya bisa memilih miner yang gagal
  gerbang. Patch lokal `--miner` mengarahkan filter sebelum ranking,
  tetapi hanya ke miner yang sudah ada di daftar kandidat tool. Contoh
  nyata: `m20` lolos discovery tetapi tidak ada di daftar tool
  (quantnode `m01`–`m08` saja), jadi target terbaik yang tersedia `m01`.
  Lihat [patches/miner-filter.md](patches/miner-filter.md); preview wajib
  membuktikan miner terpilih sebelum kirim.
- **`RECONCILIATION_UNKNOWN` / settlement tidak terverifikasi** — miner
  bisa sudah merespons dan channel terbuka, tetapi putusnya WebSocket
  RPC membuat cooperative settlement tidak terbukti. Jangan langsung
  menyimpulkan PAID atau membuka channel pengganti. Tunggu hasil
  refund/settle dan verifikasi state on-chain. Contoh nyata escrow 2 ke
  `m01`: escrow kembali penuh, fee aktual 0,202104, `miner_paid` 0,
  refill 0, saldo 20,403925 → 20,201821, pending 0.

### FAQ

- **Apakah ini mainnet / bernilai uang?** Bukan. Ini FLOP testnet; token
  tidak bernilai uang dan jaringan bisa reset.
- **Kenapa harus prompt panjang + max-tokens 1024?** Voucher =
  `min(escrow, G_n processed × fixed price)`; compute terproses harus
  besar supaya voucher tidak terpotong.
- **Kenapa filter qwen/qwen3-14b?** Miner qwen3-8b tertentu gagal ack
  channel (escrow kembali, fee hangus); 14b menghindari mereka dan
  menaikkan G_n.
- **Boleh klaim sambil sesi spend jalan biar cepat?** Tidak boleh.
  Paralel menimpa journal dan merusak recovery. Selalu sekuensial.
- **Escrow maksimal berapa?** Refill penuh sampai spend 500/hari (cap
  refill 1.000/24 jam). Naik bertahap; batas channel/miner escrow sangat
  besar belum tentu terbukti.
- **Kalau sesi gagal, saldo hilang?** Escrow kembali; yang hilang hanya
  fee. Kegagalan finality bahkan spent 0.
- **Perlu connect wallet untuk cek saldo?** Tidak. Tempel alamat publik
  di explorer resmi (bagian 9).
- **Kode upstream milik siapa?** kriptolia/flop-agent (MIT) — lihat
  [NOTICE](NOTICE). Repo ini hanya skill + wrapper + playbook di atasnya.

*English summary: Ack timeout refunds escrow (fee only); finality stall
is spent 0; busy/cap/`spend_missing` is normal; a quiet tool needs
on-chain verification; lock refusals are intentional; judge fees by
paymentInfo; check finalized spend, the 0.425 threshold, and the
1,000/24h cap if a refill looks short; rotate an exposed passphrase.
FAQ covers testnet-only, long prompt, 14b filter, no parallel claim,
escrow limits, and no-connect balance checks.*

---

## 12. Checklist sebelum & sesudah sesi

Sebelum sesi:

- [ ] Testnet saja; identitas/keystore milik sendiri, backup offline aman.
- [ ] Tidak ada proses `kfa.mjs` lain berjalan; jadwal klaim otomatis mati.
- [ ] Discovery + 10 gerbang operator (bagian 13) lolos untuk miner tujuan;
      tidak ada kandidat lolos = tidak belanja.
- [ ] Miner tujuan ada di daftar kandidat tool dan preview `--miner`
      (patch lokal, bila dipakai) benar-benar memilih miner itu.
- [ ] Preflight finality OK (lag < 50, finalized bergerak).
- [ ] Fee realistis paymentInfo ≤ 0,75 FLOP/sesi.
- [ ] Escrow sesuai tangga (0,60 → 5 → 6 → 10 → 15 → 22 …) dan saldo
      cukup untuk escrow + fee.
- [ ] Prompt panjang + `--max-tokens 1024` + filter `qwen/qwen3-14b`.
- [ ] Passphrase hanya lewat env, tidak di-echo/discreenshot.

Sesudah sesi:

- [ ] Status akhir terbaca: PAID/refund, miner_paid, fee aktual, pending 0.
- [ ] Bila PAID: klaim faucet async sekuensial sudah jalan dan saldo naik
      sebesar refill (2× spend, min 10, cap 1.000/24 jam).
- [ ] Verifikasi independen di explorer: Balance + voucher Agent naik.
- [ ] Bila gagal: catat penyebab (ack timeout/finality/fee), nilai ulang
      sebelum sesi berikutnya — tanpa retry buta, tanpa sesi penebus.
- [ ] Journal tetap privat (mode 600), tidak ada secret di log/catatan.
- [ ] Catat hasil sesi (escrow, miner_paid, fee, refill, saldo akhir)
      untuk keputusan tangga escrow berikutnya.

*English summary: Before — testnet identity backed up, no other kfa
process, finality OK, fee ≤ 0.75, escrow on the ladder, long prompt +
1024 tokens + 14b filter, passphrase via env only. After — verify
PAID/refund, miner_paid, fee, zero pending; sequential async claim and
balance increase; explorer cross-check; reassess after failures; journal
stays private; log the session.*

---

## 13. Discovery miner & 10 gerbang operator

Bagian ini mengintegrasikan prompt operator FLOP testnet (13 Des 2026)
yang dibagikan pengguna. Angka kalibrasi di bawah adalah **data operator
eksternal dari 20 channel mereka, bukan data kami** — data kami sendiri
tetap yang di bagian 1/6/8 (escrow 0,60/5/6 PAID, ack timeout di escrow
besar). Perlakukan kalibrasi itu sebagai referensi, bukan janji hasil.

### Masalah utama: 3 daftar miner terpisah, tidak ada yang lengkap

| Sumber | Isi | Kelemahan |
|---|---|---|
| `https://flopmesh.com/api/miners` | miner ready: endpoint, `capacity_free_slots`, `in_progress`, `minEscrowFlop`, model | hanya miner idle/ready; miner aktif tidak ada di sini |
| `https://mailbox.testnet.flop.network/api/session-offers` | offer bertanda tangan: miner, `enclaveKey`, `minEscrow`, `maxDuration`, `modelHash`, `onChainFacts.reliability{settledCount,timeoutCount}`, `recentPaidSettlementAt` | `venue` selalu null = **tidak ada endpoint** |
| `https://gateway.testnet.flop.network/v1/models` | `x-flop.model_hash` → `id` (slug) | — |

Join-nya: cocokkan **alamat miner** dari offers ke endpoint di miners.
**Jangan join lewat `enclaveKey`** — terukur 0/20 cocok (key beda
generasi); join lewat alamat miner terukur 8/20 cocok pada sampel
operator. `--model` butuh **slug**, offer hanya memberi **hash**, jadi
pemetaan hash → slug lewat gateway wajib dilakukan (fallback: field
`model` dari flopmesh).

Script read-only repo ini melakukan join + gerbang itu:

```bash
# DRY saja: tidak ada transaksi, tidak ada tanda tangan
node scripts/discover-miners.mjs --model qwen/qwen3-14b
node scripts/discover-miners.mjs --no-probe            # tanpa probe HTTP
node scripts/discover-miners.mjs --escrow-min 1 --escrow-max 2.5 \
  --agent <SS58-publikmu>   # aktifkan gerbang 10 (audit channel REST)
```

Outputnya: ringkasan sumber, tabel kandidat lolos (atau nearest miss),
dan ringkasan lolos/gagal/n-a per gerbang. Kandidat yang gerbang 6/7-nya
n/a (tidak ada offer yang ter-join) ditandai peringatan — reliability dan
pembayaran terakhirnya belum terverifikasi.

### 10 gerbang sebelum belanja (semua gratis, 0 transaksi)

1. Miner ada di `/api/miners` (data kapasitas hidup).
2. `capacity_free_slots >= 1` — tanpa ini `MinerCapacityFullyReserved`,
   buang waktu.
3. `in_progress <= 30` — miner terlalu sibuk hampir pasti tidak akan
   acknowledge channel.
4. Endpoint ketemu (join alamat miner).
5. Model slug ketemu (gateway `model_hash` → `id`).
6. Reliability `settledCount / (settledCount + timeoutCount) >= 55%`
   bila `onChainFacts` ada.
7. `recentPaidSettlementAt <= 30 menit` lalu bila ada — bukti miner aktif
   **sekarang**, bukan cuma terdaftar.
8. **Probe endpoint HTTP**: `GET /health` → `/v1/health` → `/`, timeout
   6 detik. Gagal jawab = miner offline = jangan bayar. Ini gerbang
   paling penting untuk mencegah escrow nyangkut. (Respons 401 pada
   `/health` berarti proses hidup tetapi butuh auth — itu bukti hidup.)
9. Escrow band **1,0–2,5 FLOP** (default script; jangan pilih yang
   termurah — lihat kalibrasi).
10. Total escrow locked < 6,0 FLOP **dan** tidak ada channel baru berumur
    < 30 menit (audit REST, hanya bila `--agent` diberikan; tanpa agent
    gerbang ini ditandai tidak dievaluasi).

Urutan pilih kandidat: `in_progress` terkecil → slot terbanyak → escrow
termurah. **Kalau tidak ada yang lolos 10 gerbang: jangan belanja. Diam
itu benar.**

### Mengarahkan sesi ke kandidat: patch lokal `--miner`

Ada jurang antara discovery dan eksekusi: `kfa` upstream tidak punya
opsi target miner, dan ranking bawaannya pernah berulang kali memilih
miner non-flopmesh yang gagal gerbang (tidak ada di daftar flopmesh,
probe endpoint gagal, atau offer mailbox kosong). Kandidat yang lolos
discovery jadi tidak bisa dipilih.

Solusi yang kami uji adalah patch lokal minimal pada salinan upstream:
tambah `"miner"` ke `KNOWN_OPTIONS` di `lib.mjs`, lalu filter kandidat
di `loadCandidates` pada `kfa.mjs` berdasarkan substring alamat/host
secara case-insensitive **sebelum ranking**, dengan log hasil filter
`X/<total>`. Backup `.bak-operator` dibuat lebih dulu; logika fee,
journal, settlement, recovery, dan klaim tidak diubah. Instruksi lengkap,
preview, dan cara revert ada di
[patches/miner-filter.md](patches/miner-filter.md). Ini patch lokal,
bukan fitur upstream; periksa ulang setiap upstream berubah.

Filter hanya bisa memilih miner yang sudah ada di daftar kandidat tool.
Pada 13 Des 2026 kandidat flopmesh `m20` lolos gerbang, tetapi tidak ada
di daftar tool (daftar miner GitHub saat itu hanya quantnode
`m01`–`m08`), jadi target terbaik yang tersedia adalah `m01`
(reliability 70,4%, pembayaran terakhir 3,2 menit lalu, probe
`/health` 401 = hidup, slot 3, `in_progress` 17). Sesi escrow 2:
channel terbuka dan miner merespons, tetapi cooperative settlement tidak
terverifikasi karena WebSocket RPC putus
(`RECONCILIATION_UNKNOWN`). Escrow 2 kembali penuh, fee aktual 0,202104,
`miner_paid` 0, refill 0, saldo 20,403925 → 20,201821, pending 0.
Patch terbukti mengarahkan miner; settlement tetap harus diverifikasi
on-chain dan tidak dijamin oleh gerbang.

### Kalibrasi escrow (data operator eksternal, 20 channel — bukan data kami)

| Escrow | PAID | LOCKED | REFUND | Winrate | EV/percobaan |
|---|---|---|---|---|---|
| ≤ 1,0 FLOP | 2 | 3 | 0 | 40% | +0,15 (terburuk) |
| 1,0–2,0 | 6 | 2 | 0 | 75% | +1,88 (terbaik) |
| 2,0–3,5 | 2 | 0 | 2 | 50% | +1,35 |
| > 3,5 | 3 | 0 | 0 | 100% | +8,00 (n=3, jangan dipercaya) |
| **Total** | **13** | **5** | **2** | **65%** | |

EV = `winrate × (2 × escrow) − (1 − winrate) × escrow`. Kesimpulan
operator: miner murah = miner baru/kapasitas kecil sehingga sering tidak
ack; jangan set escrow sekecil mungkin; band 1–2 FLOP paling untung per
percobaan. Ini melengkapi pengalaman kami (escrow 5/6 PAID, escrow 10
ack timeout): band kecil unggul winrate/paparan, tangga besar unggul
kecepatan per PAID — lihat trade-off di bagian 8. Sampel escrow besar
kecil di kedua data, jadi jangan ekstrapolasi berlebihan.

### 4 bug yang sudah memakan biaya (jangan diulangi)

1. **`--offline` merusak tanda tangan.** Gejala:
   `1010: Invalid Transaction: Transaction has a bad signature` — CLI
   menandatangani dengan info chain yang di-cache. Fix: jangan pakai
   `--offline` untuk transaksi bertanda tangan apa pun. Biaya operator:
   6,6 FLOP hangus dalam 2 percobaan.
2. **Gagal lalu langsung pindah miner.** Tiap pindah = channel baru =
   escrow numpuk berjam-jam. Fix: tunggu channel itu **3 menit** — sering
   settle belakangan dan voucher tetap masuk. Kalau tetap LOCKED: STOP,
   jangan buka channel baru di run yang sama.
3. **Dua penembak jalan bersamaan.** Cron lama + cron baru sama-sama
   belanja → channel menumpuk (sejalan dengan aturan satu proses kami,
   bagian 2). Fix: cukup **satu pintu belanja**; matikan/pensiunkan yang
   lain.
4. **Audit channel lewat CLI.** `flop channel list` sering kosong walau
   `--include-closed`. Fix: audit lewat REST
   `GET https://testnet.flopscan.io/api/compute-channels?agent=<SS58>`.

### Arsitektur cron (bila memakai cron)

Cron mode script-only punya hard-stop ±120 detik, sedangkan satu sesi
inference bisa 1–3 menit (klaim async bahkan lebih lama). Polanya:
wrapper cepat → spawn **worker detached** (±15 menit) dengan **lock
file** → wrapper langsung keluar. Jadwal operator: belanja tiap 20 menit,
klaim tiap 60 menit, audit read-only tiap 6 jam. **Semua senyap**: stdout
kosong = sehat; hanya bicara bila ada hasil atau masalah nyata, supaya
tidak spam chat. Lock file tetap wajib — satu pintu belanja, satu proses
(bagian 2), dan klaim tidak pernah paralel dengan spend (bagian 7).

### Aturan uang

- **Dry run dulu** (discovery + gerbang). Kirim transaksi hanya dengan
  keputusan/flag eksplisit, bukan default.
- Verifikasi receipt + **baca ulang state on-chain** (saldo, channel,
  voucher). Jangan percaya log proses saja — tool diam ≠ gagal (bagian 6).
- Laporkan **angka**: saldo, channel PAID/LOCKED/REFUNDED, winrate, biaya
  nyata.
- Jangan maksa belanja bila tidak ada kandidat lolos gerbang.
- Batasi eksposur: escrow band kecil/tangga terukur, total locked < 6,
  timeout percobaan, satu sesi per keputusan.

Ringkasan satu baris operator: belanja ke miner yang **terbukti masih
hidup dan baru saja dibayar** (bukan yang termurah), escrow 1–2 FLOP,
tunggu settle, baru klaim faucet untuk 2× lipat.

*English summary: Three incomplete miner lists must be joined by miner
address (never enclaveKey, measured 0/20): flopmesh `/api/miners` (live
capacity + endpoint, idle only), mailbox session-offers (signed offers +
reliability/recent-payment facts, no endpoint), gateway `/v1/models`
(model_hash → slug). `scripts/discover-miners.mjs` does this read-only
and applies the 10 operator gates (in miners, free slots, in_progress
≤ 30, endpoint, slug, reliability ≥ 55%, paid ≤ 30m ago, HTTP probe
/health → /v1/health → / with 6s timeout, escrow band 1.0–2.5, locked
< 6 and no young channel via flopscan REST when --agent is given);
order by in_progress, slots, escrow; no candidate = do not spend.
External operator calibration (20 channels, not our data): escrow 1–2
best winrate/EV, ≤1 worst, >3.5 n=3 untrusted — complementing our own
escrow 5/6 PAID and escrow-10 ack timeout. Four costly bugs: never
--offline (bad signature), wait 3 minutes before abandoning a channel
and STOP if LOCKED, exactly one spending door, audit channels via REST
not CLI. Cron: fast wrapper → detached locked worker, silent unless
result/problem. Money rules: dry-run first, verify receipt + on-chain
state, report numbers, never force a spend, cap exposure. Upstream kfa
cannot target a miner and its ranking may pick a gate-failing
non-flopmesh miner; the documented local `--miner` patch filters by
address/host before ranking without touching fee/journal/settlement/claim
logic, but only among miners already in the tool list. In the real test,
`m20` passed discovery yet was absent from that list, so `m01` was
targeted; its 2 FLOP escrow refunded after `RECONCILIATION_UNKNOWN`,
with 0.202104 fee and no refill.*

---

## 14. Batch paralel manual: rumus, cadangan fee, dan urutan aman

Bagian ini mencatat dua batch paralel manual yang berhasil pada
**16 Des 2026**. Ini mode operator yang diawasi langsung, bukan mode
otomatis: loop terjadwal tetap memakai gerbang multiplier ≤50× dan tidak
belanja di atasnya. Batch paralel menghabiskan sebagian besar saldo dalam
satu putaran supaya refill 2× spend yang settle juga besar, dengan risiko
fee yang harus dihitung dulu.

### Hasil terverifikasi 16 Des 2026

| Batch | Rencana | Hasil | Miner paid | Fee total | Refill | Saldo |
|---|---|---|---|---|---|---|
| 1 | 4 sesi × escrow 10 | 4 PAID | 34 | ±3,38 | +80 | 49,113311 → 85,728366 |
| 2 | 8 sesi × escrow 9,6 | 7 PAID, 2 REFUND (termasuk sesi pengganti) | 57,12 | ±10,08 | +134 | 85,728366 → 142,443938, pending 0 |

Batch 2 membuka 9 channel total karena ada pengganti setelah refund;
escrow yang PAID 67,2 dan yang refund 19,2. Refill tetap 2× spend yang
finalized/PAID, bukan 2× escrow yang direncanakan.

### Rumus ukuran batch dari saldo

```
total escrow batch + cadangan fee ≤ saldo
cadangan fee ≥ jumlah sesi × 1,5 FLOP        (pada multiplier ~100×)
escrow per sesi = (saldo − cadangan fee) / jumlah sesi, dibulatkan ke bawah
```

Angka 1,5 FLOP/sesi berasal dari fee teramati 16 Des 2026: fee buka
channel 0,76–0,85 FLOP per sesi, dan fee refund 1,22–1,35 FLOP bila sesi
gagal. Cadangan harus menutup skenario beberapa refund, bukan hanya fee
buka. Contoh hitungan nyata:

- Saldo 49,113311 → 4 sesi: cadangan ±9,11, escrow 4×10 = 40.
- Saldo 85,728366 → 8 sesi: 8×10 = 80 menyisakan cadangan hanya 5,73
  (terlalu tipis), jadi escrow diturunkan ke 9,6: total 76,8, cadangan
  ±8,93. Keputusan menurunkan escrow demi cadangan fee ini yang membuat
  batch tetap aman saat 2 sesi refund.

Jangan memaksakan escrow bulat bila cadangan fee jadi tipis. Fee refund
lebih mahal daripada fee buka, dan sesi pengganti setelah refund hanya
boleh dibuka bila saldo tersisa masih menutup escrow + cadangan feenya.

### Syarat wajib per sesi paralel

1. **Journal/`KFA_HOME` terpisah per sesi.** Ini syarat mutlak. Beberapa
   proses flop-agent dengan journal yang sama saling menimpa dan merusak
   recovery channel. Salinan kerja terpisah per sesi, keystore yang sama
   hanya dibaca, passphrase lewat env tanpa echo.
2. **Miner berbeda per sesi.** Pilih dari discovery + gerbang operator
   (bagian 13): reliability tertinggi, pembayaran PAID terakhir ≤30 menit,
   slot bebas cukup, probe endpoint hidup, model besar
   (`qwen/qwen3-14b` atau `qwen/qwen3-32b` bila benar-benar tersedia).
   Hindari miner yang baru timeout/refund di batch sebelumnya. Bila miner
   pilihan gagal sebelum escrow terbuka (mis. tidak ready), ganti miner
   sebelum membuka channel; bila escrow sudah terbuka lalu refund, nilai
   ulang dulu sebelum sesi pengganti.
3. **Prompt panjang + token besar.** Pakai prompt panjang multi-bagian dan
   `--max-tokens 1024`. Voucher yang terlihat sekarang disebut belum
   final: recalculation-nya menghitung komputasi nyata yang diproses
   miner selama sesi, bukan cuma escrow yang settle. Sesi pendek asal
   settle berisiko vouchernya terpotong banyak saat recalculation; sesi
   dengan komputasi benar-benar jalan lebih aman.
4. **Preview sebelum kirim.** Preview harus membuktikan miner dan escrow
   tiap sesi benar sebelum transaksi dikirim.

### Risiko multiplier ~100× dan `--ignore-fees`

Pada 16 Des 2026 multiplier fee bertahan sekitar 99,5–100×, jauh di atas
gerbang terjadwal ≤50×. Fee buka 0,76–0,85 FLOP berarti ±8% dari escrow
10 hangus sebagai fee per sesi, dan refund menambah fee 1,22–1,35.
Tool menolak jalan di atas gerbang fee; `--ignore-fees
--max-fee-multiplier 100` pada kedua batch hanya dipakai setelah risiko
fee dijelaskan dan operator secara eksplisit memilih gas. Itu bukan
default, bukan untuk cron/loop terjadwal, dan `--offline` /
`--allow-unproven` tetap tidak pernah dipakai.

### Urutan akhir batch: reclaim dulu, refill sekuensial

1. Tunggu semua sesi selesai; verifikasi status tiap channel on-chain
   (settled/PAID atau refund), jangan percaya log proses saja.
2. Reclaim/refund channel yang gagal bila masih ada yang pending/stuck;
   pastikan pending akhir 0. Escrow refund kembali, yang hilang fee-nya.
3. Baru klaim refill faucet **async dan sekuensial** (bagian 7): satu
   klaim, retry sabar mengikuti `Retry-After` dengan nonce yang sama,
   berhenti saat saldo naik atau kena 429. Klaim tidak pernah paralel
   dengan spend, termasuk di tengah batch.
4. Catat angka batch: saldo awal/akhir, PAID/REFUND, miner paid, fee,
   multiplier, refill, pending. Angka inilah dasar ukuran batch berikutnya.

### Batas: refill dan voucher tidak bisa dibagi

Refill faucet dan voucher terikat pada akun yang spend dan settle.
Mentransfer saldo FLOP testnet ke orang lain tidak memindahkan voucher
atau hak refill akunmu, dan tidak ada cara membagi grant refill itu
sendiri. Identitas/keystore tidak pernah dibagikan ke siapa pun.

*English summary: Two supervised manual parallel batches settled on
16 Dec 2026: 4×10 escrow, all PAID, miner paid 34, refill +80, balance
49.113311 → 85.728366; then 8×9.6, 7 PAID/2 REFUND, miner paid 57.12,
refill +134, balance → 142.443938, pending 0. Size a batch as
`total escrow + fee reserve ≤ balance` with reserve ≥ sessions × 1.5 FLOP
at ~100× multiplier (observed open fees 0.76–0.85/session, refund fees
1.22–1.35); lower per-session escrow rather than starve the reserve
(8×10 was cut to 8×9.6 for exactly this reason). Every parallel session
needs its own journal/`KFA_HOME`, a different gate-passing miner, a long
prompt with large token budget (voucher recalculation is expected to
count real processed compute, not just settled escrow), and a preview
proving miner+escrow. `--ignore-fees --max-fee-multiplier 100` was used
only after the operator explicitly accepted the fee risk; scheduled loops
keep the ≤50× gate. Finish in order: verify each channel on-chain,
reclaim/refund failures to zero pending, then one sequential async refill
claim. Refill and voucher belong to the spending account and cannot be
shared or transferred.*

---

## Lisensi & atribusi

MIT untuk wrapper, script, dan dokumentasi repo ini — lihat
[LICENSE](LICENSE). Tool upstream kriptolia/flop-agent adalah MIT milik
penulisnya — lihat [NOTICE](NOTICE). Panduan ini tidak berafiliasi dengan
FLOP Labs dan tidak menjanjikan airdrop atau hasil apa pun.
