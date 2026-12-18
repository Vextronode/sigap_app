# Alert & Broadcast Rules

| Field | Detail |
|---|---|
| Project | SIGAP (Sistem Informasi dan Kesiapsiagaan Bencana Desa Cibenda) |
| Versi | 2.2 |
| Tanggal | 13 November 2026 |
| Status | Aktif |
| Implementasi | `apps/backend/src/services/decisionEngine.service.ts`, `alertSequence.service.ts`, `alert.service.ts`, `bmkg.service.ts`, `earthquake.service.ts`, `notification.service.ts`, `utils/bmkgEarthquake.util.ts`, `scheduler/alert.scheduler.ts` |

# 1. Tujuan

Dokumen ini mendefinisikan aturan yang digunakan SIGAP untuk menentukan status kesiapsiagaan dan mendistribusikannya berdasarkan informasi BMKG. SIGAP tidak melakukan prediksi bencana maupun analisis kebencanaan mandiri.

# 2. Sumber Data

| Data | Sumber |
|---|---|
| Gempa terbaru | BMKG `autogempa.json` |
| Daftar gempa | BMKG `gempaterkini.json` dan `gempadirasakan.json` |
| Potensi tsunami | Field `Potensi` pada data gempa BMKG |
| Status tsunami resmi | Variabel `BMKG_TSUNAMI_STATUS`, diisi operator berwenang dari kanal resmi |
| Riwayat gempa | Tabel `earthquake_records` |

Ketiga feed gempa disatukan per kejadian (`DateTime` sama). `Dirasakan` diambil dari `autogempa.json` atau `gempadirasakan.json`, `Potensi` dari `gempaterkini.json` atau `autogempa.json`, dan Shakemap dari `autogempa.json`. Item dengan waktu, koordinat, atau magnitudo yang tidak valid tidak dipakai.

Open-Meteo hanya dipakai untuk informasi cuaca dan tidak memengaruhi level kesiapsiagaan.

# 3. Tingkat Status

| Level | Label | Warna |
|---|---|---|
| `GREEN` | Aman | Hijau |
| `YELLOW` | Waspada | Kuning |
| `ORANGE` | Siaga | Oranye |
| `RED` | Awas | Merah |
| `UNKNOWN` | Data Tidak Tersedia | Abu-abu |

`UNKNOWN` hanya muncul pada alert yang berlaku dan tidak disimpan ke database.

# 4. Filter Relevansi Gempa

Gempa dianggap relevan untuk Desa Cibenda bila memenuhi salah satu syarat berikut:

1. Episentrum berada dalam `PANGANDARAN_RADIUS_KM` (default 100 km).
2. Field `Dirasakan` menyebut wilayah Cibenda atau Pangandaran, berapa pun jaraknya.

Gempa dianggap dirasakan di sekitar desa bila `Dirasakan` menyebut Cibenda atau Pangandaran berapa pun jaraknya, atau menyebut Parigi dengan episentrum dalam `PANGANDARAN_RADIUS_KM`. Pencocokan dilakukan per nama wilayah, sehingga "Kecamatan Parigi" terhitung tetapi "Parigi Moutong" tidak. BMKG juga menulis "Parigi" untuk Parigi di Sulawesi Tengah.

Kartu gempa Pangandaran menampilkan gempa relevan terbaru yang berumur paling lama `PANGANDARAN_MAX_AGE_DAYS` (default 7 hari). Batas umur yang sama berlaku untuk titik peta sebaran gempa yang berasal dari `earthquake_records`; titik dari feed BMKG ditampilkan apa adanya. Pin peta dibedakan menurut magnitudo: titik kecil untuk M 3 atau kurang, lingkaran sedang berlabel untuk di atas M 3 sampai di bawah M 7, dan pin bertanda untuk M 7 atau lebih. Pin berdenyut selama masa aktif 24 jam sejak kejadian. Radius adalah filter relevansi, bukan penentu tingkat bahaya. Jarak dihitung dengan rumus Haversine dari koordinat `VILLAGE_LAT` dan `VILLAGE_LON` (default `-7.6838`, `108.5610`) ke episentrum.

# 5. Status Tsunami

| Kondisi | Status | Sumber yang dicatat |
|---|---|---|
| `BMKG_TSUNAMI_STATUS` terisi | Nilai variabel: `NORMAL`, `WASPADA`, `SIAGA`, atau `AWAS` | `BMKG InaTEWS` |
| Variabel kosong dan salah satu gempa aktif memiliki `Potensi` yang dikenali sebagai berpotensi tsunami | `WASPADA` | `BMKG (estimasi dari data gempa)` |
| Variabel kosong dan data gempa BMKG gagal diambil | `UNKNOWN` | `SIGAP` |
| Variabel kosong selain kondisi di atas | `NORMAL` | `BMKG` |

Endpoint status tsunami publik menyimpan hasil dalam cache memori selama 60 detik. Scheduler dan alert yang berlaku membaca status tsunami tanpa cache tersebut.

Estimasi otomatis dibatasi sampai `WASPADA`. Status `SIAGA` dan `AWAS` hanya berasal dari `BMKG_TSUNAMI_STATUS`. Status `UNKNOWN` tidak memengaruhi level.

Waktu pembaruan status tsunami mengikuti data sumbernya: saat backend membaca `BMKG_TSUNAMI_STATUS` untuk status resmi, waktu gempa asal untuk estimasi, dan waktu data gempa BMKG terakhir berhasil diambil untuk `NORMAL` dan `UNKNOWN`.

Hanya teks `Potensi` yang terverifikasi dari feed BMKG yang dikenali:

| Teks `Potensi` | Klasifikasi |
|---|---|
| `Tidak berpotensi tsunami` | `TIDAK_BERPOTENSI` |
| `Gempa ini dirasakan untuk diteruskan pada masyarakat` | `INFORMASI_DIRASAKAN` |
| `Potensi tsunami untuk diteruskan pada masyarakat` | `BERPOTENSI` |
| Teks lain | `TIDAK_DIKENAL`, dicatat ke log |

Pencocokan teks tidak membedakan huruf besar dan kecil, dan spasi berlebih diabaikan.

Teks `Potensi` tidak memuat wilayah ancaman, level per wilayah, maupun berakhirnya peringatan. Estimasi `WASPADA` berlaku selama gempa asalnya masih aktif (24 jam), termasuk setelah BMKG mengakhiri peringatan dini tsunami. Status sebelum 24 jam hanya dapat diubah melalui `BMKG_TSUNAMI_STATUS`.

# 6. Penentuan Level

Level tsunami dan level gempa dievaluasi terpisah, lalu level akhir adalah yang tertinggi di antara keduanya.

| Sumber | Kondisi | Level |
|---|---|---|
| Tsunami | Status `AWAS` | `RED` |
| Tsunami | Status `SIAGA` | `ORANGE` |
| Tsunami | Status `WASPADA` | `YELLOW` |
| Gempa | Aktif (berumur paling lama 24 jam) dan dirasakan di sekitar desa (bagian 4) | `ORANGE` |
| Gempa | Aktif | `YELLOW` |
| - | Tidak ada kondisi di atas | `GREEN` |

Level gempa adalah level tertinggi di antara seluruh gempa aktif, sehingga gempa susulan yang lebih kecil tidak menurunkan level selama gempa penentu masih aktif. Deskripsi alert memakai gempa terbesar pada level tersebut.

Bila level keduanya sama, alert memakai sumber dan deskripsi tsunami. Bila level gempa lebih tinggi, alert memakai sumber gempa dan deskripsinya menyertakan deskripsi tsunami.

Deskripsi alert:

| Kondisi | Deskripsi |
|---|---|
| Gempa dirasakan (`ORANGE`) | `Gempa M5.4 dirasakan di sekitar Desa Cibenda.` |
| Gempa tidak dirasakan (`YELLOW`) | `Gempa M5.2 terdeteksi di sekitar Desa Cibenda, belum dilaporkan dirasakan.` |
| Estimasi tsunami | `Gempa M7.1 berpotensi tsunami (estimasi dari data BMKG).` |
| Status tsunami resmi | `BMKG menetapkan status SIAGA tsunami untuk wilayah Pangandaran.` |
| Gempa penentu level juga gempa asal estimasi tsunami | `Gempa M7.1 dirasakan di sekitar Desa Cibenda dan berpotensi tsunami (estimasi dari data BMKG).` |
| Gempa lebih tinggi dari status tsunami selain kondisi di atas | Deskripsi gempa disusul deskripsi tsunami |

Magnitudo pada deskripsi adalah magnitudo gempa penentu level, atau gempa asal estimasi untuk deskripsi tsunami. Deskripsi status tsunami pada endpoint status tsunami tidak berubah oleh aturan ini.

Magnitudo tidak dipakai sebagai penentu level. Magnitudo hanya dipakai pada aturan notifikasi rentetan gempa (bagian 7).

# 7. Penyimpanan Alert

Scheduler menjalankan evaluasi di dalam proses backend saat `ENABLE_LOCAL_SCHEDULER=true`, dengan interval `ALERT_SCHEDULER_INTERVAL_MS` (default 60 detik). Evaluasi juga dapat dipicu melalui `/api/public/internal/run-scheduler`. Hanya satu siklus berjalan dalam satu waktu; pemicu manual saat siklus lain berjalan dibalas `409`.

- Hasil `GREEN` tidak disimpan.
- Hasil yang levelnya berasal dari status tsunami resmi disimpan ke tabel `alerts`, kecuali level, sumber, dan deskripsinya sama dengan rekaman terakhir yang berumur paling lama 24 jam.
- Hasil yang levelnya berasal dari estimasi tsunami disimpan bersama waktu gempa asalnya, kecuali level, sumber, dan gempa asalnya sama dengan rekaman terakhir. Revisi data BMKG pada gempa asal yang sama tidak menerbitkan alert baru.
- Hasil yang levelnya berasal dari gempa mengikuti aturan rentetan gempa di bawah.

## 7.1 Rentetan Gempa

Rentetan gempa adalah gempa relevan yang masih aktif. Rentetan berlanjut bila masih ada gempa aktif yang terjadi selama alert rentetan sebelumnya berlaku. Hasil evaluasi dibandingkan dengan rekaman alert terakhir:

| Kondisi | Tindakan | Notifikasi |
|---|---|---|
| Tidak ada alert aktif dan rentetan tidak berlanjut | Alert baru | Ya |
| Level naik | Alert baru | Ya |
| Level turun karena gempa penentu berakhir | Alert baru | Tidak |
| Level sama dan magnitudo terbesar pada level itu paling sedikit 1,0 di atas magnitudo yang terakhir dikirim notifikasi | Alert baru | Ya |
| Level sama selain kondisi di atas | Alert yang berlaku diperpanjang ke kejadian terbaru | Tidak |
| Tidak ada perubahan | Tidak ada | Tidak |

Revisi magnitudo atau penambahan wilayah `Dirasakan` oleh BMKG pada kejadian yang sama diperlakukan sebagai kejadian yang sama. Alert menyimpan waktu kejadian terbaru pada levelnya, magnitudo acuan notifikasi, serta jumlah, awal, dan magnitudo terbesar gempa aktif.

## 7.2 Database Gagal

Bila alert gagal disimpan, notifikasinya tetap dikirim dan alert tersebut disimpan di memori proses backend. Selama lebih baru dari rekaman terakhir di database, alert di memori menjadi pembanding aturan bagian 7 dan 7.1, sehingga notifikasi tidak terkirim ulang setiap siklus. Pada siklus berikutnya alert disimpan ulang tanpa notifikasi, lalu dihapus dari memori setelah berhasil tersimpan.

Rekaman terakhir yang berhasil dibaca, disimpan, atau diperpanjang juga disalin di memori. Bila database gagal dibaca, salinan ini menjadi pembanding aturan bagian 7 dan 7.1, sehingga alert yang sudah berlaku tidak dianggap baru dan tidak mengirim notifikasi maupun peringatan SID ulang. Alert baru dan kenaikan level tetap mengirim notifikasi. Siklus dengan level selain `GREEN` yang gagal membaca database dan tidak berhasil menyimpan alert dicatat gagal.

Kedua memori ini hilang saat backend dimulai ulang. Bila backend dimulai ulang saat database gagal dan alert masih berlaku, alert tersebut dianggap baru: peringatan SID dapat terkirim ulang dengan `external_id` baru.

Daftar subscriber notifikasi dibaca dari database setiap kali notifikasi dikirim, dan salinannya disimpan di memori proses backend. Salinan pertama dibaca saat backend dimulai. Bila database gagal dibaca, notifikasi dikirim ke salinan terakhir. Bila backend dimulai saat database gagal dan belum pernah berhasil membaca daftar subscriber, notifikasi tidak terkirim.

# 8. Alert yang Berlaku

Alert yang berlaku adalah rekaman terbaru pada tabel `alerts`, yang ditampilkan pada dashboard dan diberikan kepada perangkat, dengan ketentuan:

| Kondisi | Hasil |
|---|---|
| Rekaman bersumber `BMKG InaTEWS` dan `BMKG_TSUNAMI_STATUS` sama dengan levelnya (alert aktif) | Ditampilkan apa adanya, tanpa batas umur |
| Rekaman bersumber `BMKG InaTEWS` dan `BMKG_TSUNAMI_STATUS` berubah atau kosong, serta data BMKG terbaca | Dihitung langsung dari data BMKG terkini; `GREEN` bila tidak ada ancaman lain yang berlaku |
| Rekaman lain dengan level selain `GREEN`, paling lama 24 jam sejak waktu kejadian gempa (atau sejak disimpan bila waktu kejadian kosong) (alert aktif) | Ditampilkan apa adanya, beserta batas masa aktifnya |
| Rekaman lain yang melewati batas tersebut, serta data BMKG terbaca | Dihitung langsung dari data BMKG terkini; `GREEN` bila tidak ada ancaman lain yang berlaku |
| Scheduler terlambat, gagal, atau tidak aktif, dan tidak sedang menjalankan siklus | Dihitung langsung dari data BMKG terkini; bila BMKG juga gagal, memakai ketentuan lain pada tabel ini |
| Tidak ada rekaman atau database gagal dibaca | Dihitung langsung dari data BMKG terkini |
| Tidak ada alert aktif dan data BMKG gagal diambil | `UNKNOWN` |

Hasil disimpan dalam cache memori selama 60 detik.

# 9. Review Alert

Pengguna dengan permission `alert.validate` dapat mencatat tinjauan alert sebagai `Dikonfirmasi`, `Ditolak`, atau `Ditindaklanjuti`. Nilai awalnya adalah `Belum Ditinjau`, yang ditampilkan sebagai `Belum Diverifikasi`. Sistem mencatat peninjau dan waktu peninjauan terakhir.

Status review adalah catatan pasca-kejadian dan tidak memengaruhi level, notifikasi, maupun perangkat.

# 10. Distribusi Notifikasi

| Level | Tindakan |
|---|---|
| `UNKNOWN` | Tidak ada notifikasi |
| `GREEN` | Notifikasi kembali aman, satu kali, bila notifikasi terakhir berlevel `ORANGE` atau `RED` dan paling lama 48 jam lalu, serta data gempa dan status tsunami BMKG terbaca |
| `YELLOW`, `ORANGE`, `RED` | Web Push otomatis ke seluruh subscriber saat alert baru tercatat dengan notifikasi menurut bagian 7, tanpa validasi manual |

Penurunan level gempa dan perpanjangan rentetan tidak mengirim notifikasi. Berakhirnya peringatan `YELLOW` tidak mengirim notifikasi kembali aman.

Isi notifikasi dibangun dari alert yang baru disimpan, atau dari hasil evaluasi bila alert gagal disimpan (bagian 7.2):

| Jenis | Judul | Gambar |
|---|---|---|
| Gempa `ORANGE` | `[SIAGA] Gempa M<magnitudo> dirasakan di sekitar Desa Cibenda` | Shakemap gempa penentu level |
| Gempa `YELLOW` | `[WASPADA] Gempa M<magnitudo> terdeteksi di sekitar Desa Cibenda` | Shakemap gempa penentu level |
| Status tsunami resmi | `[<STATUS>] Status tsunami dari BMKG` | Tidak ada |
| Estimasi tsunami | `[<STATUS>] Estimasi potensi tsunami dari data gempa` | Tidak ada |
| Kembali aman | `[AMAN] Peringatan telah berakhir` | Tidak ada |

Gempa penentu level adalah gempa aktif dengan magnitudo terbesar pada level alert. Isi notifikasi adalah deskripsi alert. Isi notifikasi kembali aman: "Tidak ada gempa aktif maupun status tsunami yang berlaku. Tetap pantau informasi resmi BMKG."

| Aturan pengiriman Web Push | Nilai |
|---|---|
| TTL | Sisa masa aktif alert, minimal 60 detik. Status tsunami resmi dan kembali aman: 24 jam |
| Urgency | `high` untuk `ORANGE` dan `RED`, `normal` untuk lainnya |

- Admin dapat mengirim notifikasi manual untuk alert yang berlaku melalui `/api/protected/notifications/dispatch`, dengan isi dan aturan pengiriman yang sama.
- Simulasi notifikasi (`/api/protected/notifications/simulate`, khusus admin) hanya berjalan bila `NOTIFICATION_SIMULATION_ENABLED=true`, yang ditolak `sigap.sh` pada mode production (ADR-056). Judulnya `[SIMULASI] Uji Coba Notifikasi Gempa Pangandaran`, jeda antar-simulasi 60 detik, dan penanda tray `sigap-simulasi` sehingga tidak menggantikan peringatan di perangkat. Simulasi tidak mengubah alert, tidak dikirim ke SID, dicatat dengan `triggered_by` `MANUAL_SIMULATION`, dan tidak dihitung sebagai notifikasi terakhir untuk notifikasi kembali aman.
- Web Push dikirim paling banyak 50 bersamaan, dengan batas waktu 10 detik per pengiriman.
- Subscription yang dibalas 404 atau 410 oleh layanan push dihapus. Subscription yang dibalas 400 atau 403 dihapus bila ada pengiriman lain yang berhasil pada dispatch yang sama. Subscription tersebut juga dibuang dari salinan daftar subscriber (bagian 7.2), termasuk bila penghapusan di database gagal.
- Setiap pengiriman dicatat pada tabel `notification_logs`. `alert_id` kosong untuk notifikasi kembali aman dan alert yang gagal disimpan. Pengiriman saat database gagal tidak tercatat.
- Selama `BMKG_TSUNAMI_STATUS` terisi selain `NORMAL`, alert baru dan notifikasi terbit setiap 24 jam.

## 10.1 Peringatan ke SIDUTama

Bila integrasi SID aktif, scheduler meneruskan setiap keputusan alert ke SIDUTama melalui antrean, terpisah dari Web Push (ADR-049). SID menampilkan peringatan di halaman publiknya dan mengirim notifikasi ke akun warganya; isi peringatan tidak diubah SID.

| Kejadian di SIGAP | Dikirim ke SID |
|---|---|
| Alert baru, level naik, level turun, atau magnitudo naik pada level yang sama | `PUT /alerts/{external_id}` |
| Rentetan diperpanjang | `PUT /alerts/{external_id}` dengan masa tayang baru |
| `GREEN` dengan data gempa dan status tsunami BMKG terbaca | `POST /alerts/{external_id}/end` untuk setiap peringatan aktif, satu kali |
| `GREEN` karena data BMKG gagal diambil, atau `UNKNOWN` | Tidak ada |

| Field | Nilai |
|---|---|
| `external_id` | `gempa-<awal rentetan>` untuk rentetan gempa baru, `tsunami-<waktu gempa asal>` untuk estimasi tsunami, `tsunami-<waktu terbit>` untuk status tsunami resmi. Rentetan yang berlanjut (bagian 7.1), termasuk saat level turun, memakai id yang sama. Disimpan pada kolom `sid_external_id` |
| `type` | `tsunami` untuk status tsunami resmi dan estimasi tsunami, `gempa` untuk lainnya |
| `level` | `YELLOW`, `ORANGE`, `RED` menjadi `waspada`, `siaga`, `awas` |
| `title`, `message` | Judul dan isi notifikasi Web Push untuk alert yang sama |
| `expires_at` | Batas masa aktif alert (bagian 8); status tsunami resmi 24 jam sejak dikirim. Alert yang masa aktifnya sudah lewat tidak dikirim |
| `magnitude`, `depth_km`, `location` | Dari gempa penentu level |
| `link_url` | Dashboard warga pada `SIGAP_PUBLIC_BASE_URL` |

- SID mengirim notifikasi hanya untuk peringatan baru dan kenaikan level. Kenaikan magnitudo pada level yang sama dan kembali aman tidak menghasilkan notifikasi di SID.
- Notifikasi manual admin, simulasi notifikasi, dan `simulate:alert` tidak dikirim ke SID.
- Pengiriman yang gagal diulang setelah 30 detik, 2 menit, dan 5 menit dengan timeout 10 detik. Respons 401, 403, dan 422 tidak diulang, 404 pada `/end` dianggap selesai, dan 429 diulang setelah `Retry-After`. `/end` yang masih gagal setelah percobaan terakhir diantrekan lagi pada siklus aman terkonfirmasi berikutnya.
- Antrean dan daftar peringatan aktif disimpan di memori proses backend. Setelah backend dimulai ulang, termasuk setelah `BMKG_TSUNAMI_STATUS` diubah, daftar aktif dibangun ulang dari `sid_external_id` alert yang dibuat atau diperpanjang dalam 24 jam terakhir pada siklus aman terkonfirmasi pertama, sehingga peringatannya tetap diakhiri (ADR-058, ADR-060). Alert yang belum tersimpan ke database saat backend dimulai ulang dan antrean yang belum terkirim tidak ikut dibangun ulang; peringatannya berhenti tampil di SID saat `expires_at` habis.

# 11. Parameter Konfigurasi

| Variabel | Default | Fungsi |
|---|---|---|
| `PANGANDARAN_RADIUS_KM` | 100 | Radius relevansi gempa Pangandaran |
| `PANGANDARAN_MAX_AGE_DAYS` | 7 | Umur maksimum gempa relevan pada kartu Pangandaran dan titik riwayat peta sebaran gempa |
| `WEST_JAVA_RADIUS_KM` | 350 | Radius tampilan gempa Jawa Barat; kartu ini tidak memiliki batas umur |
| `VILLAGE_LAT`, `VILLAGE_LON` | `-7.6838`, `108.5610` | Koordinat acuan desa |
| `BMKG_TSUNAMI_STATUS` | kosong | Status tsunami resmi |
| `ENABLE_LOCAL_SCHEDULER` | kosong | Mengaktifkan scheduler di dalam proses backend |
| `ALERT_SCHEDULER_INTERVAL_MS` | 60000 | Interval scheduler, minimal 15000. Juga acuan batas terlambat (3 kali interval), termasuk untuk siklus dari pemicu eksternal |

# 12. Batasan

SIGAP bukan sistem prediksi bencana maupun sistem peringatan dini mandiri. Keputusan evakuasi tetap mengikuti arahan resmi BMKG, BPBD, BNPB, dan Pemerintah Daerah.
