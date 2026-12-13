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
4. **Satu proses flop-agent saja, selalu.** Klaim yang berjalan paralel
   dengan spend menimpa journal channel dan merusak recovery. Wrapper di
   repo ini menegakkannya dengan lock file + cek proses. Matikan jadwal
   klaim otomatis selama compounding berjalan.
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
scripts/run-session.sh          Runner satu sesi + lock + klaim sekuensial
scripts/claim-refill.sh         Klaim faucet ASYNC (inti): retry, nonce sama, lock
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
| `--ignore-fees` | **tidak pernah** | penjaga fee harus tetap aktif |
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
- **Paralel dengan spend: TERLARANG.** Dua proses flop-agent menimpa
  journal channel satu sama lain; recovery jadi tidak menemukan channel
  yang terbuka. Script menolak jalan bila lock/proses lain terdeteksi —
  jangan akali penolakan itu, dan matikan jadwal klaim otomatis selama
  compounding.

```bash
# Klaim async standalone (pastikan tidak ada spend berjalan)
FLOP_KEY_PASSWORD='passphrase-keystore-mu' \
KFA_DIR=~/flop-agent \
KEYSTORE=~/flop-work/keystore.json \
  scripts/claim-refill.sh --retry-minutes 30
```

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
- **Finality macet:** tool berhenti aman sebelum channel dibuka,
  spent 0, fee 0. Yang hilang hanya waktu.
- Setelah gagal/refund: **nilai ulang** miner, fee, dan finality sebelum
  sesi berikutnya. Satu sesi per keputusan, jangan retry buta beruntun,
  dan jangan jalankan sesi kedua untuk "menebus" kegagalan tanpa
  penilaian ulang.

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
  estimasi tool (meremehkan 4–5×). Di atas gerbang 0,75 FLOP/sesi,
  tunggu fee turun. Jangan pernah `--ignore-fees`.
- **Refill tidak sebesar 2× spend** — cek: spend benar-benar finalized?
  `miner_paid >= 0,425` sejak grant sebelumnya? Sudah menyentuh cap
  1.000/24 jam? Refill minimum 10, jadi spend kecil tetap 10.
- **Passphrase terekspos** — rotasi segera (bagian 2 poin 6): enkripsi
  ulang keystore dengan passphrase baru, verifikasi yang lama ditolak
  dan alamat sama, hapus file sementara.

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

## Lisensi & atribusi

MIT untuk wrapper, script, dan dokumentasi repo ini — lihat
[LICENSE](LICENSE). Tool upstream kriptolia/flop-agent adalah MIT milik
penulisnya — lihat [NOTICE](NOTICE). Panduan ini tidak berafiliasi dengan
FLOP Labs dan tidak menjanjikan airdrop atau hasil apa pun.
