# Panduan Uji Alur Alert dengan BMKG Tiruan

| Field | Detail |
|---|---|
| Branch | `uji/bmkg-tiruan-v1.4.0` (kode v1.4.0 ditambah BMKG tiruan; tidak di-merge, dihapus setelah uji) |
| Lingkungan | VPS uji Vextronode. Jangan dipakai di server produksi |
| Perintah | `bash deploy/sigap.sh bmkg-tiruan <perintah>` |

BMKG tiruan menggantikan feed gempa BMKG (`autogempa.json`, `gempaterkini.json`, `gempadirasakan.json`). Bagian lain berjalan seperti produksi: scheduler 60 detik, alert, Web Push ke seluruh subscriber, SID, dan perangkat. Status tsunami resmi tetap diubah operator lewat `BMKG_TSUNAMI_STATUS`.

Semua gempa tiruan berlabel `[SIMULASI]` pada lokasi, sehingga terlihat di dashboard, riwayat, isi push, dan SID. Rekaman tersebut tetap ada di database setelah uji.

# 1. Persiapan

1. Pastikan subscriber push di VPS hanya perangkat tim, dan SID tujuan adalah SID di VPS yang belum dipublikasi.
2. Bila alat tidak boleh terpicu, catat `DEVICE_SHARED_KEY`, ganti sementara dengan nilai acak, jalankan `up`, lalu pastikan alat offline dan tidak menerima level sebelum menerbitkan gempa. Bila alat ikut diuji, beri tahu orang di sekitarnya: sirine dapat berbunyi pada lakon C2 (RED).
3. Di VPS:

```bash
cd <folder sigap_app>
git fetch origin uji/bmkg-tiruan-v1.4.0
git checkout uji/bmkg-tiruan-v1.4.0
```

4. Tambahkan ke `deploy/sigap.env`:

```bash
BMKG_TEWS_BASE_URL=http://bmkg-tiruan:8080/DataMKG/TEWS/
BMKG_SHAKEMAP_BASE_URL=https://<domain VPS>/assets/image/
SID_INTEGRATION_ENABLED=true
SID_API_BASE_URL=<URL API SID di VPS>
SID_API_TOKEN=<token SID di VPS>
SIGAP_PUBLIC_BASE_URL=https://<domain VPS>
```

`sigap.sh` menolak berjalan bila `BMKG_TEWS_BASE_URL` terisi dan `SIGAP_PUBLIC_BASE_URL` berisi domain produksi. Selama uji, mode demo boleh mengirim ke SID.

5. Deploy dari checkout branch ini:

```bash
bash deploy/sigap.sh deploy uji-v1.4.0-1        # tambah --migrate bila diminta
bash deploy/sigap.sh status                     # "Sumber gempa : BMKG TIRUAN (uji)"
bash deploy/sigap.sh bmkg-tiruan periksa        # awal: GREEN
```

# 2. Perintah

| Perintah | Fungsi |
|---|---|
| `daftar` | Katalog skenario dan gempa yang sedang terbit |
| `terbit <skenario> [...]` | Menerbitkan gempa. Scheduler menangkapnya pada siklus berikutnya |
| `revisi <skenario> <field=nilai> ...` | Merevisi gempa yang sudah terbit (DateTime sama). Field: `magnitudo`, `kedalaman`, `dirasakan` |
| `gangguan normal\|mati\|lambat\|rusak` | Feed normal, HTTP 503, balasan 8 detik, atau disisipi item tidak valid |
| `kosongkan` | Menghapus gempa simulasi dari feed. Riwayat awal dan database tidak berubah |
| `picu` | Menjalankan satu siklus scheduler sekarang. Feed di-cache backend 30 detik |
| `periksa` | Alert berlaku, level perangkat, 5 alert dan 5 log notifikasi terakhir, log scheduler dan SID |
| `berhenti` | Menghentikan container BMKG tiruan |

Waktu tunggu tanpa `picu`: push sekitar 1,5 menit setelah `terbit`, level perangkat sekitar 2,5 menit (cache feed 30 detik, siklus 60 detik, cache alert berlaku 60 detik, poll perangkat 15 detik).

Feed tiruan tidak pernah kosong: ada riwayat awal berupa salinan feed BMKG asli 9 Desember 2026 yang tidak relevan untuk Desa Cibenda.

# 3. Urutan Lakon

Lakon gempa membuat alert aktif selama 24 jam. Karena itu urutannya C, D, B, E, A. Lakon C, D, B, dan E butuh kondisi awal GREEN tanpa gempa aktif.

## Lakon C: Status tsunami resmi (operator)

| # | Langkah | Yang diharapkan |
|---|---|---|
| C1 | Isi `BMKG_TSUNAMI_STATUS=SIAGA` di `deploy/sigap.env`, lalu `bash deploy/sigap.sh up` | Alert ORANGE bersumber `BMKG InaTEWS`. Push `[SIAGA] Status tsunami dari BMKG` tanpa gambar. SID tipe `tsunami` level `siaga`. Perangkat ORANGE |
| C2 | Ubah ke `AWAS`, lalu `up` | Alert RED. Push `[AWAS] Status tsunami dari BMKG`. Perangkat RED, sirine berbunyi |
| C3 | Ubah ke `NORMAL`, lalu `up` | GREEN. Push `[AMAN] Peringatan telah berakhir` satu kali. SID `/end`. Perangkat GREEN |

`restart backend` tidak membaca ulang `sigap.env`; `up` membuat ulang container backend dengan env baru.

## Lakon D: Gangguan sumber BMKG

| # | Langkah | Yang diharapkan |
|---|---|---|
| D1 | `gangguan mati` | Sekitar 1 menit: alert berlaku UNKNOWN, perangkat UNKNOWN. Tidak ada push |
| D2 | `gangguan normal` | Kembali GREEN. Tidak ada push `[AMAN]` |
| D3 | `gangguan lambat` | Sama seperti D1 |
| D4 | `gangguan rusak` | GREEN. Log backend: `DateTime gempa tidak dapat dibaca, item dilewati` |
| - | `gangguan normal` | Kembalikan sebelum lakon berikutnya |

## Lakon B: Peringatan berakhir dan kembali aman (sekitar 10 menit)

Waktu kedua gempa dimundurkan sehingga masa aktif 24 jamnya habis dalam 4 dan 10 menit. Hanya bagian ini yang tidak realistis.

| # | Langkah | Yang diharapkan |
|---|---|---|
| B1 | `terbit berakhir-siaga berakhir-waspada` | Alert ORANGE baru, push `[SIAGA]` |
| B2 | Tunggu sekitar 4 menit | Alert YELLOW baru tanpa push |
| B3 | Tunggu sekitar 6 menit lagi | GREEN. Push `[AMAN]` satu kali. SID `/end`. Perangkat GREEN |

## Lakon E: Perubahan v1.4.0

Jalankan berurutan, satu kali. Tunggu GREEN sebelum langkah berikutnya. Gempa E1, E3, dan E4 berakhir sekitar 10 menit setelah terbit.

| # | Langkah | Yang diharapkan |
|---|---|---|
| E1 | `terbit potensi-tsunami` | Alert YELLOW bersumber `BMKG (estimasi dari data gempa)`. Push `[WASPADA] Estimasi potensi tsunami dari data gempa` tanpa gambar. SID tipe `tsunami` level `waspada`. Setelah berakhir: GREEN tanpa push `[AMAN]`, SID `/end` |
| E2 | `terbit parigi-sulteng` | Tetap GREEN, tanpa push dan SID |
| E3 | `terbit parigi-dekat` | Alert ORANGE. Push `[SIAGA] Gempa M5.1 ...`. SID `siaga`. Setelah berakhir: GREEN, push `[AMAN]` satu kali, SID `/end` |
| E4 | Hentikan container `db` (`docker stop <container db>`), `terbit parigi-dekat`, tunggu push, lalu `docker start <container db>` paling lambat 5 menit setelah terbit | Satu push `[SIAGA]`. Setelah database pulih: alert tersimpan tanpa push kedua |

- E4 hanya sah bila tidak ada alert aktif saat database dihentikan. Pada v1.4.0, database yang mati saat alert masih aktif mengirim satu push dan satu peringatan SID ganda (cacat yang sudah diketahui).
- `periksa` tidak dapat membaca tabel selama database mati; lihat `bash deploy/sigap.sh logs backend`.
- Mengulang E3 pada hari yang sama tidak mengirim push karena dianggap rentetan yang sama.

Penurunan SIAGA ke WASPADA dengan peringatan SID yang sama diuji pada lakon B.

## Lakon A: Rentetan gempa

| # | Langkah | Yang diharapkan |
|---|---|---|
| A1 | `terbit jauh-papua` | Tetap GREEN |
| A2 | `terbit parigi-moutong` | Tetap GREEN ("Parigi Moutong" bukan Parigi) |
| A3 | `terbit waspada-laut` | Alert YELLOW baru. Push `[WASPADA] Gempa M5.1 ...` dengan shakemap. SID `waspada`. Perangkat YELLOW |
| A4 | `terbit susulan-kecil` | Alert diperpanjang, tanpa push |
| A5 | `revisi waspada-laut magnitudo=5.3` | Tidak ada alert baru |
| A6 | `terbit siaga-cibenda` | Alert ORANGE baru. Push `[SIAGA] Gempa M5.4 ...`. SID naik ke `siaga`. Perangkat ORANGE |
| A7 | `terbit siaga-besar` | Alert ORANGE baru dan push `[SIAGA] Gempa M6.5 ...` (naik paling sedikit 1,0) |
| A8 | `terbit dirasakan-jauh` | Alert diperpanjang tanpa push (di luar radius tetapi dirasakan di Pangandaran) |
| A9 | `gangguan mati`, tunggu 2 siklus, lalu `gangguan normal` | Alert ORANGE tetap berlaku |

Setiap langkah: jalankan `periksa`, lalu catat notifikasi di HP tim, tampilan SID, dan perilaku perangkat.

# 4. Selesai Uji

```bash
bash deploy/sigap.sh bmkg-tiruan berhenti
# hapus BMKG_TEWS_BASE_URL dan BMKG_SHAKEMAP_BASE_URL dari deploy/sigap.env
# kembalikan BMKG_TSUNAMI_STATUS ke kosong, SID_* sesuai mode, dan DEVICE_SHARED_KEY ke nilai lama
git checkout <tag rilis terakhir>
bash deploy/sigap.sh deploy <tag rilis terakhir>
bash deploy/sigap.sh status                     # "Sumber gempa : BMKG asli"
```

Alert dari lakon A berlaku sampai 24 jam setelah gempa terakhir, walaupun sumbernya sudah BMKG asli. Rekaman `[SIMULASI]` tetap ada di `earthquake_records`, `alerts`, dan `notification_logs`.

# 5. Yang Tidak Diuji

- Alamat feed BMKG asli `www.bmkg.go.id/publik/gempa`, karena feed diganti BMKG tiruan selama uji.
- Penyimpanan alert yang gagal di database (Rules_Alerts bagian 7.2). Sudah dicakup `alertLifecycle.test.ts`.
