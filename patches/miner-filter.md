# Patch lokal `--miner` untuk kriptolia/flop-agent

Dokumen ini mencatat patch **lokal** yang kami buat dan uji pada
13 Desember 2026 karena tool upstream
[kriptolia/flop-agent](https://github.com/kriptolia/flop-agent) (`kfa`, MIT)
tidak menyediakan opsi memilih miner tertentu. Patch ini **bukan bagian
upstream**, belum tentu diterima upstream, dan harus diperiksa ulang setiap
kali upstream diperbarui. Kode upstream tetap milik penulisnya di bawah
lisensi MIT — lihat [NOTICE](../NOTICE). Jangan mengklaim patch ini sebagai
fitur resmi upstream.

## Kenapa patch ini dibutuhkan

Discovery + 10 gerbang operator (lihat [GUIDE.md](../GUIDE.md) bagian 13)
bisa menemukan kandidat miner yang terbukti hidup, baru dibayar, dan
reliability-nya bagus. Tetapi ranking bawaan `kfa` memilih miner sendiri
dan tidak bisa diarahkan. Pada pengujian kami, ranking itu berulang kali
menempatkan miner non-flopmesh di urutan teratas; miner tersebut tidak ada
di daftar flopmesh, endpoint probe-nya gagal, atau offer mailbox-nya
kosong — sehingga sesi harus ditolak sesuai gerbang, dan kandidat yang
lolos tidak pernah bisa dipilih.

Patch ini hanya menambahkan filter kandidat **sebelum ranking**. Logika
fee, journal, settlement, recovery, dan klaim faucet tidak diubah.

## Prasyarat

- Clone lokal upstream `kfa` yang sudah terpasang dan teruji untuk status
  read-only.
- Tidak ada proses `kfa.mjs` lain yang berjalan.
- Kamu memahami bahwa ini mengubah salinan lokalmu; simpan backup dan cara
  revert di bawah sebelum mengubah apa pun.
- Jangan pernah mencetak, menyalin, atau meng-commit keystore, passphrase,
  journal, seed, atau private key saat mengerjakan patch ini.

## Langkah 1 — backup

Dari folder clone upstream-mu, buat backup dua file yang akan diubah.
Suffix yang kami pakai: `.bak-operator`.

```bash
cd ~/flop-agent
cp -a lib.mjs lib.mjs.bak-operator
cp -a kfa.mjs kfa.mjs.bak-operator
```

Nama file bisa berbeda pada versi upstream lain. Bila struktur file sudah
berubah, berhenti dan petakan ulang; jangan memaksakan patch lama ke kode
baru tanpa membaca alur parsing opsi dan pemuatan kandidatnya.

## Langkah 2 — kenali opsi `--miner`

Di `lib.mjs`, tambahkan `"miner"` ke daftar opsi yang dikenal
(`KNOWN_OPTIONS` pada versi yang kami uji), sejajar dengan opsi bernilai
lain seperti model/prompt. Tujuannya hanya agar parser menerima:

```bash
--miner <alamat-SS58-atau-substring-host>
```

Jangan mengubah validasi opsi lain dan jangan menjadikan `--miner` wajib:
tanpa opsi ini, perilaku upstream harus tetap seperti semula.

## Langkah 3 — filter kandidat sebelum ranking

Di `kfa.mjs`, pada fungsi pemuatan kandidat (`loadCandidates` pada versi
yang kami uji), terapkan filter **sebelum** ranking:

1. Baca nilai opsi `miner`; bila kosong, lewati filter.
2. Normalisasi nilai filter dan field kandidat ke huruf kecil
   (case-insensitive).
3. Pertahankan kandidat hanya bila alamat miner **atau** host/endpoint-nya
   mengandung substring filter.
4. Catat jumlah hasil filter dibanding total kandidat, misalnya format
   `miner filter: X/286 candidates`. Angka total mengikuti daftar saat itu.
5. Bila hasil filter kosong, berhenti dengan pesan jelas. Jangan diam-diam
   kembali ke ranking tanpa filter, karena itu bisa memilih miner yang
   gagal gerbang.

Filter substring memang nyaman untuk nama host seperti `m01`, tetapi juga
bisa cocok ke lebih dari satu miner. Untuk sesi nyata, lebih aman memakai
alamat SS58 publik miner secara lengkap, lalu memverifikasi miner pada
preview sebelum mengirim transaksi.

Jangan mengubah:

- perhitungan/penjaga fee;
- penulisan dan recovery journal;
- membuka/menutup channel;
- cooperative settlement atau refund;
- klaim faucet async;
- aturan `--ignore-fees` dan `--allow-unproven` (tetap jangan dipakai).

## Langkah 4 — syntax check

```bash
cd ~/flop-agent
node --check lib.mjs
node --check kfa.mjs
```

Kedua perintah harus selesai tanpa error. Syntax check hanya membuktikan
file bisa di-parse; itu belum membuktikan filter memilih miner yang benar.

## Langkah 5 — preview dulu, jangan langsung kirim

Jalankan discovery dan 10 gerbang terlebih dahulu. Setelah kandidat lolos,
preview sesi dengan target miner tersebut memakai parameter sesi yang sama
seperti rencana nyata, tetapi **tanpa flag pengiriman/konfirmasi otomatis**
yang biasa dipakai wrapper-mu. Bentuk umumnya:

```bash
node kfa.mjs spend \
  --budget 2 --sessions 1 --per-session 2 --max-per-session 2 \
  --model qwen/qwen3-14b \
  --miner <alamat-SS58-atau-host-kandidat> \
  --prompt <file-prompt-panjang> \
  --max-tokens 1024
```

Sesuaikan nama flag escrow dengan versi upstream dan wrapper-mu. Periksa
pada preview:

- log filter menunjukkan kandidat menyempit, bukan tetap semua kandidat;
- miner terpilih benar-benar kandidat yang lolos gerbang;
- model, escrow, fee realistis, finality, dan total locked masih memenuhi
  aturan di [GUIDE.md](../GUIDE.md);
- tidak ada proses `kfa.mjs` lain berjalan.

Bila preview memilih miner lain atau filter menghasilkan nol kandidat,
**jangan kirim**. Nilai ulang discovery dan patch-nya.

## Langkah 6 — cara revert

Kembalikan dua file dari backup, lalu syntax check lagi:

```bash
cd ~/flop-agent
cp -a lib.mjs.bak-operator lib.mjs
cp -a kfa.mjs.bak-operator kfa.mjs
node --check lib.mjs
node --check kfa.mjs
```

Setelah revert, opsi `--miner` tidak tersedia lagi. Jangan menghapus backup
sebelum kamu yakin patch dan sesi pertamanya berperilaku benar. Bila
upstream diperbarui, anggap patch harus diterapkan dan diuji ulang dari
awal; jangan menimpa file upstream baru dengan file lama hasil patch.

## Batasan penting: kandidat discovery belum tentu ada di daftar tool

Patch filter hanya bisa memilih miner yang **sudah ada** di daftar
kandidat internal tool. Pada sesi nyata 13 Desember 2026, kandidat
flopmesh `m20` lolos gerbang discovery, tetapi tidak ada di daftar
kandidat tool: daftar miner GitHub yang dipakai tool saat itu hanya memuat
kelompok quantnode `m01`–`m08`. Akibatnya target terbaik yang benar-benar
bisa dipilih adalah `m01`, bukan `m20`.

Pelajaran operasionalnya:

1. Jalankan discovery untuk menemukan kandidat yang sehat.
2. Periksa apakah kandidat itu juga ada di daftar kandidat/preview tool.
3. Bila tidak ada, jangan menganggap filter gagal; itu batas sumber daftar
   tool. Pilih kandidat lolos gerbang terbaik yang memang tersedia, atau
   diam bila tidak ada yang memenuhi syarat.

## Hasil sesi nyata dengan patch (13 Desember 2026)

Target yang bisa dipilih: `m01` — reliability 70,4%, pembayaran terakhir
3,2 menit sebelumnya, probe `/health` menjawab 401 (proses hidup, butuh
auth), slot bebas 3, `in_progress` 17.

Sesi escrow 2 FLOP:

- channel berhasil terbuka dan miner merespons;
- cooperative settlement tidak terverifikasi karena koneksi WebSocket RPC
  putus, sehingga hasil masuk jalur `RECONCILIATION_UNKNOWN`;
- escrow 2 FLOP kembali penuh sebagai refund;
- fee aktual 0,202104 FLOP;
- `miner_paid` 0 dan refill faucet 0;
- saldo berubah 20,403925 → 20,201821 FLOP;
- pending akhir 0.

Artinya patch berhasil mengarahkan sesi ke miner pilihan, tetapi memilih
miner yang sehat tidak menjamin settlement terverifikasi. Setelah hasil
seperti ini, verifikasi state on-chain, catat angkanya, dan nilai ulang
sebelum sesi berikutnya. Jangan membuka channel pengganti secara membabi
buta dan jangan mengklaim refill tanpa `miner_paid` yang memenuhi syarat.

## Ringkasan Inggris

Local, non-upstream patch for kriptolia/flop-agent (MIT): back up
`lib.mjs`/`kfa.mjs` as `.bak-operator`, add `"miner"` to `KNOWN_OPTIONS`,
and filter candidates in `loadCandidates` by case-insensitive miner
address/host substring before ranking, logging `X/<total>` matches. Fee,
journal, settlement, recovery, and claim logic stay untouched. Run
`node --check`, preview with `--miner`, and verify the selected miner
before sending; revert by restoring both backups. The filter can only
choose miners already present in the tool's candidate list. In the real
13 Dec 2026 test, flopmesh candidate `m20` passed discovery but was absent
from the tool list (quantnode `m01`–`m08` only), so `m01` was targeted.
Its 2 FLOP session opened and the miner responded, but cooperative
settlement could not be verified after an RPC WebSocket disconnect
(`RECONCILIATION_UNKNOWN`); escrow refunded in full, actual fee was
0.202104 FLOP, miner_paid/refill were 0, balance went
20.403925 → 20.201821 FLOP, and pending ended at 0.
