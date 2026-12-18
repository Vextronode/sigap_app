# Architecture Decision Record - Cakupan Produk dan Kebijakan Alert

| | |
|---|---|
| **Document Type** | Architecture Decision Record (ADR) |
| **Domain** | Product Scope & Alert Policy |
| **Status** | Approved |
| **Version** | 1.0 |
| **Date** | 7 November 2026 |
| **Author** | Tech Lead, SIGAP |
| **Applies To** | `docs/PRD.md`, `docs/Rules_Alerts.md`, `docs/architecture/`, `apps/backend/src/` |

---

## ADR-031: Sumber Data Eksternal BMKG dan Open-Meteo

### Latar Belakang Keputusan
PRD v4.0 menetapkan BMKG, USGS, dan OpenWeatherMap sebagai sumber data. Implementasi hanya memakai BMKG untuk gempa, tsunami, dan prakiraan, serta Open-Meteo untuk cuaca. USGS dan OpenWeatherMap tidak pernah dipanggil.

### Alternatif yang Dipertimbangkan
1. Membangun integrasi USGS dan OpenWeatherMap sesuai PRD v4.0.
2. Menetapkan BMKG dan Open-Meteo sebagai sumber data.

### Keputusan yang Dipilih
Opsi 2.

### Alasan Pemilihan
BMKG adalah sumber resmi untuk wilayah Indonesia dan mencukupi kebutuhan gempa serta tsunami. Open-Meteo sudah berjalan untuk cuaca tanpa kredensial berbayar. Menambah USGS dan OpenWeatherMap tidak memberi manfaat yang sebanding dengan biaya pemeliharaannya.

### Dampak Terhadap Sistem
Seluruh dokumen memakai BMKG dan Open-Meteo. Rancangan `environmental_data` pada `sigap-phase-2/planned_data_model.md` mengikuti dua sumber ini.

---

## ADR-032: Cakupan Evakuasi - Titik dan Navigasi Google Maps

### Latar Belakang Keputusan
PRD v4.0 mencantumkan jalur evakuasi pada peta beserta CRUD-nya. Implementasi menyediakan titik evakuasi, pengurutan titik terdekat, dan navigasi melalui Google Maps.

### Alternatif yang Dipertimbangkan
1. Membangun jalur evakuasi tergambar dan pengelolaannya.
2. Menetapkan titik evakuasi dan navigasi Google Maps sebagai cakupan.

### Keputusan yang Dipilih
Opsi 2. Peta memakai Leaflet dengan tile Google Maps.

### Alasan Pemilihan
Kondisi yang berjalan sudah memungkinkan warga mencapai titik evakuasi dengan rute dari lokasi mereka sendiri.

### Dampak Terhadap Sistem
Metrik UAT pada PRD diukur terhadap penemuan titik evakuasi terdekat. `GET /api/public/evacuation-routes` mengembalikan daftar kosong.

---

## ADR-033: Data Historis Lingkungan dan Alert Cuaca Dipindahkan ke Roadmap

### Latar Belakang Keputusan
PRD v4.0 menempatkan grafik data historis serta alert banjir, kekeringan, dan cuaca ekstrem pada MVP. Keduanya belum diimplementasikan, dan rancangan awalnya masih mengacu pada sumber data yang sudah tidak dipakai.

### Keputusan yang Dipilih
Keduanya dipindahkan ke Area 6 pada `sigap-phase-2/ROADMAP_TAHAP_2.md`, dengan rancangan yang ditinjau terhadap kondisi saat ini.

### Alasan Pemilihan
Riwayat gempa dan alert sudah tersedia. Alert cuaca memerlukan sumber klasifikasi resmi yang belum ditetapkan, sehingga tidak dapat dibangun tanpa melanggar prinsip SIGAP untuk tidak membuat ambang bahaya sendiri.

### Dampak Terhadap Sistem
Decision Engine tetap hanya mengevaluasi gempa dan tsunami.

---

## ADR-034: Web Push Langsung ke Seluruh Subscriber Tanpa Validasi Manual

### Latar Belakang Keputusan
Rules_Alerts v1.2 mengatur level Waspada dan Siaga dikirim ke perangkat desa dan menunggu validasi, sedangkan warga menerima notifikasi pada level Awas. Implementasi mengirim Web Push ke seluruh subscriber untuk setiap level selain Aman, tanpa validasi manual. Subscription bersifat anonim per browser, sehingga sistem tidak dapat membedakan perangkat desa dari warga.

### Alternatif yang Dipertimbangkan
1. Membangun segmentasi penerima dan alur validasi sesuai Rules_Alerts v1.2.
2. Meresmikan pengiriman langsung ke seluruh subscriber.

### Keputusan yang Dipilih
Opsi 2.

### Alasan Pemilihan
Warga tidak memiliki akun, dan validasi manual menambah jeda pada informasi yang sensitif terhadap waktu.

### Dampak Terhadap Sistem
Rules_Alerts v2.0 mencatat aturan ini. Review alert bersifat klasifikasi setelah notifikasi terkirim. Integrasi SID pada ADR-022 sampai ADR-025 dapat menjadi kanal tambahan.

---

## ADR-035: Filter Relevansi Gempa 100 km dan 7 Hari, Masa Aktif Alert 24 Jam

### Latar Belakang Keputusan
Rules_Alerts v1.2 mencatat filter relevansi 150 km dan 14 hari, sedangkan implementasi memakai 100 km dan 7 hari. Implementasi juga memiliki masa aktif alert 24 jam yang belum terdokumentasi.

### Alternatif yang Dipertimbangkan
1. Mengubah implementasi menjadi 150 km dan 14 hari.
2. Menetapkan 100 km dan 7 hari.

### Keputusan yang Dipilih
Opsi 2. Masa aktif alert gempa 24 jam dicatat sebagai aturan.

### Alasan Pemilihan
Nilai 100 km dan 7 hari adalah perilaku yang berjalan dan telah dipakai tim.

### Dampak Terhadap Sistem
Rules_Alerts v2.0 mencatat nilai ini. Pra-filter 100 km pada `earthquake.service.ts` bernilai tetap, sehingga menaikkan `PANGANDARAN_RADIUS_KM` di atas 100 hanya berpengaruh pada gempa yang menyebut Pangandaran.

**Catatan implementasi:** pra-filter tersebut kemudian diubah agar mengikuti `PANGANDARAN_RADIUS_KM`, dengan nilai default tetap 100 km.

---

## ADR-036: Review Ditolak Tidak Menurunkan Status Tsunami Resmi

**Status implementasi:** disetujui, menunggu perubahan kode.

### Latar Belakang Keputusan
Saat ini review `Ditolak` membuat alert yang berlaku tampil sebagai `GREEN` untuk warga dan perangkat, termasuk alert yang berasal dari status tsunami resmi. Route review hanya memeriksa validitas token. Dokumen sebelumnya menyatakan review bersifat administratif.

### Alternatif yang Dipertimbangkan
1. Mempertahankan perilaku saat ini.
2. Menjadikan seluruh review murni administratif.
3. Membiarkan `Ditolak` berlaku untuk alert hasil estimasi dan gempa, namun tidak untuk status tsunami resmi, serta mewajibkan permission `alert.validate`.

### Keputusan yang Dipilih
Opsi 3.

### Alasan Pemilihan
Operator perlu dapat menangani alarm palsu dari hasil otomatis. Status resmi tidak boleh hilang dari tampilan warga akibat satu tindakan akun.

### Dampak Terhadap Sistem
`alert.service.ts` membedakan alert dengan sumber `BMKG InaTEWS`, `alert.route.ts` memakai `requirePermission("alert.validate")`, dan teks modal review disesuaikan. Dokumen formal diperbarui setelah kode berubah.

---

## ADR-037: Status UNKNOWN Saat Data Tidak Tersedia

**Status implementasi:** diterapkan. Firmware perlu mengenali nilai ini mengikuti kontrak perangkat.

### Latar Belakang Keputusan
Saat database dan BMKG sama-sama gagal, sistem menampilkan `GREEN` dengan pesan kondisi aman, dan nilai tersebut diteruskan ke perangkat. Hal ini bertentangan dengan prinsip fail-safe pada ADR-004.

### Alternatif yang Dipertimbangkan
1. Mempertahankan `GREEN`.
2. Menampilkan level terakhir yang diketahui.
3. Menambahkan status `UNKNOWN`.

### Keputusan yang Dipilih
Opsi 3.

### Alasan Pemilihan
Ketiadaan data bukan bukti kondisi aman. Status tersendiri mencegah rasa aman yang keliru dan dapat dibedakan oleh warga maupun perangkat.

### Dampak Terhadap Sistem
Backend, frontend, dan payload `GET /api/public/device/status` menangani nilai `UNKNOWN`. `UNKNOWN` bukan nilai enum tersimpan karena hanya menggambarkan kondisi saat data tidak tersedia. Firmware perlu mengenali nilai ini, sehingga perubahannya dikoordinasikan dengan kontrak perangkat.

---

## ADR-038: Hosting Staging di Server Organisasi

### Latar Belakang Keputusan
Hosting sebelumnya berstatus TBD, dengan lingkungan sementara di Vercel yang sudah dinonaktifkan pada 1 November 2026.

### Keputusan yang Dipilih
Hosting dilakukan di staging server organisasi (Akademik Kampus) dengan Docker Compose, scheduler di dalam proses backend, dan reverse proxy milik pengelola server.

### Alasan Pemilihan
Proses backend yang berjalan terus menghilangkan kebutuhan pemicu cron eksternal, dan database berada dalam stack yang sama.

### Dampak Terhadap Sistem
Topologi dicatat pada `architecture/08_deployment_view.md`. Hosting production belum ditetapkan.

---

## ADR-040: Level Akhir Mengambil yang Tertinggi antara Tsunami dan Gempa

### Latar Belakang Keputusan
Decision Engine sebelumnya berhenti pada status tsunami selain `NORMAL`. Estimasi tsunami dibatasi `WASPADA`, sehingga gempa berpotensi tsunami yang juga dirasakan warga hanya menghasilkan `YELLOW`, padahal aturan gempa yang dirasakan menghasilkan `ORANGE`.

### Alternatif yang Dipertimbangkan
1. Mempertahankan status tsunami sebagai penentu tunggal.
2. Mengambil level tertinggi antara tsunami dan gempa.

### Keputusan yang Dipilih
Opsi 2. Bila level sama, sumber dan deskripsi tsunami yang dipakai. Bila level gempa lebih tinggi, deskripsi tsunami disertakan pada alert.

### Alasan Pemilihan
Status yang lebih rendah tidak boleh menutupi kondisi yang lebih tinggi. Batas `WASPADA` pada estimasi tsunami tetap berlaku, karena kenaikan ke `ORANGE` berasal dari laporan `Dirasakan` BMKG, bukan dari estimasi.

### Dampak Terhadap Sistem
`decisionEngine.service.ts` mengevaluasi tsunami dan gempa terpisah. Level `RED` tetap hanya berasal dari `BMKG_TSUNAMI_STATUS`.

---

## ADR-041: Review Alert Sebagai Catatan Pasca-Kejadian

Menggantikan ADR-036.

### Latar Belakang Keputusan
Review alert awalnya dirancang sebagai persetujuan sebelum broadcast untuk level tinggi. Persetujuan itu tidak efektif karena menunda peringatan, sehingga notifikasi dikirim otomatis (ADR-034) dan review kehilangan fungsi utamanya. Pada implementasi, `Dikonfirmasi` dan `Ditindaklanjuti` hanya mencatat label. `Ditolak` menurunkan level ke `GREEN` hanya sampai siklus scheduler berikutnya, lalu kondisi yang sama membuat alert baru dan mengirim push ulang. Dashboard admin menempatkan review sebagai tugas yang menunggu, dan modalnya menampilkan pesan aktivasi sirine tanpa perintah yang benar-benar dikirim.

### Alternatif yang Dipertimbangkan
1. Review sebagai catatan pasca-kejadian yang tidak mengubah level.
2. Menyembunyikan seluruh aksi review lewat konfigurasi.
3. Membuat `Ditolak` berfungsi penuh dengan penandaan per kejadian gempa.
4. ADR-036: `Ditolak` berlaku untuk alert hasil estimasi dan gempa, tidak untuk status tsunami resmi.

### Keputusan yang Dipilih
Opsi 1. Status review hanya mencatat tinjauan dan tidak memengaruhi level, notifikasi, maupun perangkat. Aksi review berada di halaman Riwayat Alert. Dashboard admin tidak lagi menampilkan aksi, antrean, atau badge verifikasi. Route review memakai permission `alert.validate`.

### Alasan Pemilihan
SIGAP meneruskan data BMKG, sehingga menolak data tersebut bukan peran operator. Estimasi tsunami sudah dibatasi `WASPADA`, sehingga risiko alarm palsu berat sudah kecil. Jejak penanganan tetap tersimpan untuk laporan pasca-kejadian.

### Dampak Terhadap Sistem
- Operator tidak memiliki cara menurunkan alert secara manual. Alert berakhir mengikuti masa aktif 24 jam.
- Komponen `DoubleConfirmationModal` lama telah dihapus dari basis kode dan digantikan sepenuhnya oleh `AlertReviewModal`.
- Kontrol sirine dari aplikasi tetap mengikuti FS-09 dan belum tersedia.

---

## ADR-042: Estimasi Tsunami Mengikuti Masa Aktif Alert 24 Jam

### Latar Belakang Keputusan
Estimasi tsunami memakai filter umur gempa relevan 7 hari, sedangkan alert yang tersimpan berlaku 24 jam. Gempa berpotensi tsunami dapat memicu alert baru dan push ulang setiap 24 jam selama 7 hari.

### Keputusan yang Dipilih
Estimasi `WASPADA` hanya berlaku selama gempa berumur paling lama 24 jam.

### Alasan Pemilihan
Satu kejadian tidak boleh menghasilkan notifikasi berulang. Masa aktif yang sama dengan alert gempa membuat perilaku level konsisten.

### Dampak Terhadap Sistem
`GET /api/public/tsunami/status` mengembalikan `NORMAL` setelah 24 jam. Status dari `BMKG_TSUNAMI_STATUS` tidak terpengaruh. Data gempa tetap tampil pada kartu gempa sampai batas umur 7 hari.

---

## ADR-043: Status UNKNOWN Saat BMKG Tidak Dapat Dijangkau

Memperluas ADR-037.

### Latar Belakang Keputusan
ADR-037 mencakup kondisi saat database dan BMKG sama-sama gagal. Bila hanya BMKG yang gagal dan database tetap hidup, sistem menampilkan rekaman terakhir, atau `GREEN` setelah rekaman berumur lebih dari 24 jam, sehingga dapat menyatakan aman tanpa data baru.

### Alternatif yang Dipertimbangkan
1. Mempertahankan `GREEN`.
2. Menampilkan `UNKNOWN` setiap kali BMKG gagal, termasuk saat ada alert aktif.
3. Menampilkan `UNKNOWN` hanya saat tidak ada alert aktif.

### Keputusan yang Dipilih
Opsi 3. Alert aktif yang berumur paling lama 24 jam tetap ditampilkan. Tanpa alert aktif, `GREEN` hanya berlaku bila minimal satu daftar gempa BMKG berhasil diambil.

### Alasan Pemilihan
Ketiadaan data bukan bukti kondisi aman. Sebaliknya, peringatan yang sudah tercatat tetap valid dan tidak boleh hilang karena gangguan pada sumber data.

### Dampak Terhadap Sistem
- `AlertService.getCurrentAlert` memeriksa ketersediaan BMKG saat tidak ada alert aktif, dengan hasil disimpan dalam cache 60 detik.
- Saat BMKG tidak merespons, permintaan yang memicu pemeriksaan dapat tertahan sekitar 12 detik, sesuai timeout dan retry pada `EarthquakeService`.
- Aturan yang sama berlaku untuk status tsunami: tanpa `BMKG_TSUNAMI_STATUS` dan tanpa data gempa BMKG, status tsunami bernilai `UNKNOWN`, bukan `NORMAL`.
- Status dari `BMKG_TSUNAMI_STATUS` tetap menghasilkan alert aktif karena tidak bergantung pada BMKG.

---

## ADR-044: Respons Alert Publik Tanpa Data Peninjau dan Riwayat 30 Hari

### Latar Belakang Keputusan
Endpoint alert publik mengirim nama, email, id, dan role staf yang meninjau alert. Warga tidak memerlukan data tersebut. `GET /api/public/alerts/history` juga mengembalikan seluruh riwayat tanpa batas.

### Alternatif yang Dipertimbangkan
1. Memindahkan data peninjau ke query terpisah pada repository.
2. Menghapus data peninjau pada lapisan respons publik.

### Keputusan yang Dipilih
Opsi 2. Respons publik tidak memuat `reviewer` dan `reviewedBy`. Riwayat publik dibatasi 30 hari terakhir.

### Alasan Pemilihan
Data peninjau tetap diperlukan pada endpoint Protected, sehingga pemisahan pada lapisan respons cukup dan tidak mengubah repository. Batas 30 hari mengikuti kebutuhan warga melihat kejadian terkini.

### Dampak Terhadap Sistem
Riwayat lebih lama tetap tersedia melalui `GET /api/protected/alerts`.

---

## ADR-045: Masa Berlaku Alert Status Tsunami Resmi Mengikuti BMKG_TSUNAMI_STATUS

### Latar Belakang Keputusan
Seluruh alert berakhir setelah 24 jam, dan hasil `GREEN` tidak disimpan. Akibatnya, setelah `BMKG_TSUNAMI_STATUS` dikosongkan, warga dan perangkat tetap menerima status lama sampai 24 jam. Sebaliknya, selama status masih terisi, level sempat tampil `GREEN` setiap 24 jam sampai siklus scheduler berikutnya membuat alert baru.

### Alternatif yang Dipertimbangkan
1. Menyimpan hasil `GREEN` untuk menandai akhir setiap alert.
2. Menentukan masa berlaku alert status tsunami resmi dari `BMKG_TSUNAMI_STATUS`, dan mempertahankan 24 jam untuk alert gempa.

### Keputusan yang Dipilih
Opsi 2. Alert bersumber `BMKG InaTEWS` berlaku selama `BMKG_TSUNAMI_STATUS` sama dengan levelnya, tanpa batas umur. Alert gempa dan estimasi tsunami tetap berakhir setelah 24 jam. Selama status resmi masih berlaku, alert baru dan notifikasi tetap terbit setiap 24 jam sebagai pengingat.

### Alasan Pemilihan
Status resmi memiliki penanda berakhir yang jelas, yaitu perubahan variabel oleh operator. BMKG tidak mengirim penanda berakhir untuk gempa, sehingga batas 24 jam tetap diperlukan. Menyimpan `GREEN` akan mengisi riwayat dengan rekaman yang bukan kejadian.

### Dampak Terhadap Sistem
- Status `AWAS` yang masih berlaku tidak lagi sempat tampil `GREEN`.
- Saat status dikosongkan, level turun tanpa menunggu 24 jam, dan siklus scheduler berikutnya mengevaluasi ulang gempa yang masih aktif.
- Perubahan `BMKG_TSUNAMI_STATUS` memerlukan restart backend. Scheduler menjalankan satu siklus saat proses dimulai.
- Scheduler menganggap rekaman berumur lebih dari 24 jam bukan duplikat.

## ADR-046: Penyatuan Data Gempa per Kejadian dan Aturan Rentetan Gempa

### Latar Belakang Keputusan
`gempaterkini.json` memuat `Potensi` tanpa `Dirasakan`, sedangkan `gempadirasakan.json` memuat `Dirasakan` tanpa `Potensi`. Kedua daftar digabung tanpa penyatuan, sehingga gempa M5 ke atas yang dirasakan di sekitar Desa Cibenda terbaca tidak dirasakan dan menghasilkan `YELLOW`. Decision Engine juga hanya menilai satu gempa terbaru, sehingga gempa susulan kecil menurunkan level dan memicu alert serta notifikasi baru. Penentuan duplikat memakai teks deskripsi yang berubah setiap BMKG menambah wilayah `Dirasakan`, dan masa aktif alert dihitung dari waktu simpan, bukan waktu kejadian.

Gempa besar umumnya diikuti rentetan gempa susulan. Gempa susulan terbesar biasanya lebih kecil dari gempa utama, sedangkan gempa yang lebih besar dalam rentetan dapat menandakan gempa utama baru.

### Alternatif yang Dipertimbangkan
1. Mempertahankan penilaian satu gempa terbaru dan memperbaiki penggabungan feed saja.
2. Menilai seluruh gempa aktif dengan level tertinggi, lalu mengatur penyimpanan dan notifikasi per rentetan.
3. Opsi 2 dengan notifikasi untuk setiap gempa susulan.

Untuk gempa dengan level sama dalam rentetan, dipertimbangkan: memperpanjang alert tanpa notifikasi, menyimpan alert baru tanpa notifikasi, atau menerbitkan alert dan notifikasi bila magnitudo bertambah paling sedikit 1,0. Acuan selisih magnitudo dibandingkan antara gempa sebelumnya dan magnitudo yang terakhir dikirim notifikasi.

Untuk teks `Potensi` yang belum terverifikasi, dipertimbangkan: mencatat tanpa menebak, mencocokkan pola teks, atau menganggapnya `WASPADA`.

### Keputusan yang Dipilih
Opsi 2, dengan ketentuan:
- Ketiga feed disatukan per `DateTime`. Item dengan waktu, koordinat, atau magnitudo tidak valid tidak dipakai.
- Gempa relevan bila episentrum dalam radius, atau `Dirasakan` menyebut wilayah kata kunci desa berapa pun jaraknya, dicocokkan per nama wilayah.
- Level gempa adalah level tertinggi di antara gempa aktif. Masa aktif alert dihitung dari waktu kejadian terbaru pada level tersebut.
- Level naik menerbitkan alert dan notifikasi. Level turun menerbitkan alert tanpa notifikasi.
- Level sama menerbitkan alert dan notifikasi bila magnitudo terbesar pada level itu paling sedikit 1,0 di atas magnitudo yang terakhir dikirim notifikasi. Selain itu alert diperpanjang tanpa notifikasi.
- Hanya teks `Potensi` yang terverifikasi yang dikenali. Teks lain dicatat tanpa ditebak.

### Alasan Pemilihan
Penyatuan feed mengembalikan informasi `Dirasakan` dan `Potensi` yang selama ini terpisah. Level tertinggi dari gempa aktif mencegah penurunan level oleh gempa susulan kecil. Selisih 1,0 magnitudo, setara energi sekitar 32 kali, tidak tercapai oleh gempa susulan biasa sehingga warga tidak menerima notifikasi berulang, tetapi tetap diberi tahu bila muncul gempa yang jauh lebih besar. Acuan magnitudo yang terakhir dikirim notifikasi mencegah gempa yang jauh lebih besar terlewat karena kenaikan bertahap. Teks `Potensi` yang tidak ditebak menghindari klaim potensi tsunami tanpa dasar.

### Dampak Terhadap Sistem
- Tabel `alerts` memperoleh kolom `event_time`, `reference_magnitude`, `episode_started_at`, `episode_event_count`, dan `episode_max_magnitude`.
- Alert dapat diperbarui scheduler selama rentetan berlangsung.
- Gempa aktif diambil dari data live dan `earthquake_records` 24 jam terakhir. Kejadian baru atau berubah disimpan.
- Banner warga dan bar insiden admin menampilkan ringkasan rentetan bila gempa aktif lebih dari satu.
- Estimasi tsunami `WASPADA` belum dapat aktif sampai teks `Potensi` resmi untuk gempa berpotensi tsunami ditambahkan.
- Memperluas ADR-035, ADR-040, dan ADR-042. Alert status tsunami tetap mengikuti ADR-045.

---

## ADR-047: Konsistensi Isi dan Pengiriman Notifikasi Push

### Latar Belakang Keputusan
Isi notifikasi dibangun ulang dari alert yang berlaku dan gempa Pangandaran terbaru setelah alert disimpan. Judul dan gambar shakemap dapat berasal dari gempa yang bukan penentu level, misalnya gempa susulan kecil, dan status tsunami ditampilkan dengan judul gempa. Pengiriman Web Push tidak menetapkan TTL dan urgency, sehingga perangkat yang offline dapat menerima peringatan yang sudah berakhir. Bila alert gagal disimpan, scheduler tidak memiliki pembanding dan mengirim notifikasi yang sama setiap siklus. Notifikasi dari evaluasi langsung mencatat `alert_id` yang tidak ada di tabel `alerts`. Warga juga tidak menerima pemberitahuan saat peringatan berakhir.

### Alternatif yang Dipertimbangkan
Untuk TTL: nilai tetap, atau sisa masa aktif alert.

Untuk notifikasi kembali aman: tidak dikirim, dikirim setelah setiap peringatan, atau dikirim hanya setelah `SIAGA` atau `AWAS`.

Untuk database gagal: tidak mengirim notifikasi, mengirim setiap siklus, atau mengirim sekali dan mencegah pengiriman ulang di memori.

Untuk judul: satu judul umum, atau judul per jenis ancaman.

### Keputusan yang Dipilih
- Isi notifikasi dibangun dari alert yang baru disimpan, atau dari hasil evaluasi bila alert gagal disimpan. Gambar shakemap hanya dari gempa penentu level.
- Judul per jenis ancaman: gempa dirasakan, gempa terdeteksi, status tsunami resmi, estimasi tsunami, dan kembali aman.
- TTL sama dengan sisa masa aktif alert, minimal 60 detik. Status tsunami resmi dan kembali aman memakai 24 jam. Urgency `high` untuk `ORANGE` dan `RED`.
- Notifikasi kembali aman dikirim sekali saat hasil evaluasi `GREEN`, data BMKG terbaca, dan notifikasi terakhir berlevel `ORANGE` atau `RED` paling lama 48 jam lalu.
- Alert yang gagal disimpan tetap dikirim sekali, disimpan di memori sebagai pembanding aturan rentetan, lalu disimpan ulang tanpa notifikasi pada siklus berikutnya.

### Alasan Pemilihan
Membangun isi dari alert yang disimpan menjamin notifikasi sama dengan rekaman yang ditinjau admin. TTL dari sisa masa aktif mencegah peringatan yang sudah berakhir sampai ke perangkat. Kembali aman hanya setelah `SIAGA` atau `AWAS` memberi kepastian kepada warga yang mungkin sudah bersiap evakuasi tanpa menambah notifikasi untuk `WASPADA`. Batas 48 jam (masa aktif 24 jam ditambah 24 jam) mencegah log lama memicu pesan kembali aman setelah deploy atau restart. Pembanding di memori menjaga aturan rentetan tetap berlaku saat database tidak dapat ditulis, tanpa menahan peringatan.

### Dampak Terhadap Sistem
- `notification_logs.alert_id` kosong untuk notifikasi kembali aman, alert yang gagal disimpan, dan notifikasi dari evaluasi langsung.
- `notification_logs` dapat memuat level `GREEN`.
- Log notifikasi terakhir dibaca dari database sekali sejak proses dimulai, lalu diperbarui di memori setiap pengiriman.
- Alert yang belum tersimpan hilang saat backend dimulai ulang.
- Rentetan yang diperpanjang lebih dari 48 jam setelah notifikasi terakhir tidak diikuti notifikasi kembali aman.
- Memperluas ADR-046. Pengingat status tsunami resmi tetap mengikuti ADR-045.

---

## ADR-051: Peta Dasar Self-Host dari Data OpenStreetMap

### Latar Belakang Keputusan
ADR-032 menetapkan peta Leaflet dengan tile Google Maps. Tile tersebut diambil langsung dari endpoint `mt*.google.com/vt` tanpa API key, yang bukan layanan resmi untuk aplikasi pihak ketiga dan bertentangan dengan ketentuan layanan Google Maps Platform (larangan ekstraksi dan unduhan massal konten di luar layanan). Endpoint dapat diblokir tanpa pemberitahuan, termasuk saat lonjakan akses ketika bencana, dan peta kosong saat internet putus. SIGAP adalah proyek pengabdian non-komersial tanpa anggaran layanan peta, dan Desa Cibenda berada di pesisir dengan sinyal yang tidak merata.

### Alternatif yang Dipertimbangkan
1. Google Map Tiles API resmi: memerlukan akun billing; kuota gratis 100.000 event per bulan dan sekitar 15.000 per hari terlampaui saat lonjakan akses.
2. Penyedia tile berbasis OpenStreetMap (MapTiler, Stadia): kuota gratis non-komersial sekitar 100.000-200.000 request per bulan dan layanan berhenti saat kuota habis.
3. Server tile OpenStreetMap resmi: kebijakan penggunaan melarang penggunaan berat tanpa izin.
4. Esri ArcGIS Location Platform: kuota besar dan citra satelit, tetapi tetap bergantung pada internet dan memerlukan akun.
5. Peta dasar self-host (PMTiles) dari data OpenStreetMap, dengan citra satelit Esri sebagai lapisan opsional.

### Keputusan yang Dipilih
Opsi 5:
- Peta dasar berupa dua file PMTiles: Indonesia zoom 0-8 untuk konteks peta gempa, dan Kabupaten Pangandaran zoom 0-15 (memuat bangunan dan tempat bernama) untuk peta evakuasi.
- File disajikan oleh container web SIGAP, digambar di browser dengan `protomaps-leaflet` dan gaya yang mengikuti palet SIGAP.
- File disimpan di repositori sebagai berkas biner dengan sha256 tercatat di manifest, sehingga build tidak bergantung pada layanan luar maupun visibilitas repositori.
- File Pangandaran disimpan otomatis di browser setelah data dashboard dimuat, sehingga peta evakuasi tampil saat offline.
- Citra satelit memakai tile World Imagery dari layanan basemap ArcGIS Location Platform (`ibasemaps-api.arcgis.com`) dengan API key berizin Basemaps, hanya saat online, dan tidak tampil bila key tidak diisi. Layanan Static Basemap Tiles tidak dipakai karena tidak menyediakan gaya citra tanpa label.
- Navigasi ke titik evakuasi tetap melalui tautan Google Maps.

### Alasan Pemilihan
- Tidak ada kuota maupun biaya untuk peta jalan, dan membuka peta tidak memanggil pihak ketiga, sehingga peta tidak dapat diblokir atau habis kuota saat lonjakan akses.
- Peta evakuasi tetap tampil saat internet putus, yang dibutuhkan wilayah pesisir dengan sinyal tidak merata.
- Data OpenStreetMap di sekitar Desa Cibenda memuat bangunan, jalan permukiman, nama dusun, dan fasilitas umum.
- Zoom 15 dipilih dibanding zoom 14 (2,7 MiB) karena zoom 14 tidak memuat bangunan individual, sehingga peta permukiman tampak kosong.
- Citra satelit tetap tersedia sebagai pilihan tampilan tanpa mengulang pemakaian endpoint tidak resmi.

### Dampak Terhadap Sistem
- Menggantikan bagian tile peta pada ADR-032; cakupan titik evakuasi dan navigasi Google Maps tetap berlaku.
- Perangkat warga mengunduh sekitar 8,7 MiB sekali per versi peta untuk offline. Di Safari iOS, data situs yang tidak dibuka selama 7 hari dapat dihapus, sehingga ketersediaan offline di iPhone tidak terjamin.
- Rendering peta dilakukan di perangkat, sehingga beban CPU lebih tinggi dibanding tile gambar pada perangkat lama.
- Peta perlu diperbarui berkala dengan `scripts/maps/build-basemap.sh`; setiap pembaruan menambah sekitar 15 MiB ke riwayat repositori.
- Atribusi OpenStreetMap contributors (ODbL) dan Protomaps wajib tampil; atribusi Esri tampil saat mode satelit.
- API key Esri terlihat di browser dan wajib dibatasi ke domain SIGAP.

---

## ADR-053: Lapisan Peta Dasar Regional untuk Zoom Jauh pada Peta Sebaran Gempa

### Latar Belakang Keputusan
Lapisan Indonesia (ADR-051) hanya memuat kotak 94,9-141,1 BT dan 11,2 LS-6,2 LU. Peta sebaran gempa menampilkan seluruh titik, dari Sumatra sampai Papua, sehingga di HP peta memakai zoom 2-3 dan di desktop zoom 4. Pada zoom tersebut sebagian layar berada di luar data: tampil sebagai warna latar (putih pada tema terang), dengan nama tempat negara tetangga tetap tergambar di atasnya. Pada data 27 titik, area tanpa data mencapai 7-27 persen layar di HP dan 30 persen di desktop. Build Protomaps yang dipakai file yang ada (20261118) sudah tidak tersedia di server Protomaps.

### Alternatif yang Dipertimbangkan
1. Membatasi zoom minimum peta gempa ke 4: area kosong di HP hilang pada posisi awal, tetapi 7-9 dari 27 titik tidak terlihat saat tampilan dipusatkan, area kosong di desktop tetap 30 persen, dan tetap muncul saat peta digeser ke tepi.
2. Menyamakan warna latar dengan laut dan menyembunyikan label di luar cakupan: daratan negara tetangga tampil sebagai laut dan terpotong garis lurus.
3. Lapisan regional berdetail rendah di bawah lapisan Indonesia: cakupan luas 60-180 BT dan 50 LS-45 LU, zoom 0-4 (2,1 MB) atau zoom 0-5 (3,9 MB); cakupan sedang 80-160 BT dan 35 LS-30 LU, zoom 0-5 (2,3 MB).
4. Membangun ulang seluruh lapisan dari build terbaru agar versinya seragam (sekitar 19 MB tambahan pada riwayat repositori), atau hanya menambah lapisan regional.

### Keputusan yang Dipilih
- Lapisan regional cakupan luas (60-180 BT, 50 LS-45 LU) zoom 0-4 ditambahkan ke peta sebaran gempa. Lapisan regional dipakai sampai zoom 4, lapisan Indonesia zoom 5-8, dan detail Pangandaran mulai zoom 9.
- Hanya lapisan regional yang ditambahkan, dari build 20261128. Lapisan Indonesia dan Pangandaran tetap dari build 20261118. Manifest mencatat build sumber setiap file.
- Peta sebaran gempa menetapkan zoom minimum 0 secara eksplisit.

### Alasan Pemilihan
- Cakupan luas menutup seluruh layar pada zoom 2-4 di HP dan desktop, sedangkan cakupan sedang masih menyisakan area kosong di tepi layar desktop pada zoom 4.
- Zoom 0-4 sudah mencakup seluruh tampilan "semua titik"; zoom 5 hanya menambah 1,8 MB untuk kasus peta digeser jauh ke luar Indonesia.
- Kedua build memakai skema basemap Protomaps yang sama (versi 4.15.2, Planetiler 0.10.2, lapisan data yang sama), dan lapisan regional tidak pernah tampil bersamaan dengan lapisan Indonesia, sehingga perbedaan tanggal data tidak terlihat. Menambah lapisan regional saja menghemat sekitar 17 MB riwayat repositori dibanding membangun ulang seluruh lapisan.
- Tanpa zoom minimum eksplisit, Leaflet memakai zoom minimum lapisan yang terpasang. Saat lapisan peta dasar dipasang ulang (ganti tema atau mode satelit), lapisan Indonesia dilepas lebih dulu sehingga sesaat hanya tersisa lapisan detail (mulai zoom 9), dan peta dipaksa zoom ke 9.

### Dampak Terhadap Sistem
- Repositori bertambah 2,1 MB; setiap pembaruan peta dasar menambah ukuran yang sama untuk lapisan ini. `scripts/maps/build-basemap.sh` membangun lapisan regional bersama lapisan lain.
- Peta yang digeser jauh ke luar Indonesia pada zoom 5 atau lebih masih dapat menampilkan area tanpa data.
- Lapisan regional tidak disimpan untuk offline, sama dengan lapisan Indonesia.

---

## ADR-055: Mode Deploy Demo dan Production Diatur Deployer

### Latar Belakang Keputusan
Server staging akan dipromosikan menjadi production, sementara SIGAP juga dibutuhkan untuk presentasi, pelatihan petugas, dan uji coba. Seed sebelumnya mengisi kontak darurat, titik evakuasi, dan panduan contoh yang belum diverifikasi (termasuk nomor kantor desa placeholder) dan alert GREEN buatan bersumber `system`, sedangkan data contoh gempa dan alert diatur terpisah lewat `SEED_SAMPLE_DATA`. Tidak ada pengaman yang mencegah folder deploy production dijalankan dengan perilaku demo, atau sebaliknya.

### Alternatif yang Dipertimbangkan
1. Dua cabang kode `demo` dan `production`.
2. Mode di dalam aplikasi: variabel mode dibaca backend, penanda mode di database (tabel baru), endpoint informasi mode, dan fitur yang berbeda per mode.
3. Mode di lapisan deploy: variabel mode dibaca `sigap.sh` dan seed saja, aplikasi identik di kedua mode.

### Keputusan yang Dipilih
Opsi 3:
- `SIGAP_MODE=demo|production` wajib diisi di `deploy/sigap.env` dan dikunci per folder deploy pada perintah pertama di `deploy/.state/mode`. Perbedaan nilai ditolak sampai `sigap.sh set-mode` dijalankan dengan konfirmasi.
- Seed mengikuti mode: production mengisi role, permission, akun admin, dan perangkat; demo menambahkan data inti desa contoh serta data contoh gempa dan alert. `SEED_SAMPLE_DATA` dan alert GREEN buatan dihapus dari seed.
- Mode demo menolak integrasi SID aktif. Mode production menolak `reset`, dan `clear-history` meminta konfirmasi tambahan.
- Konfirmasi `seed` berupa nama mode, dan `status` serta `deploy` menampilkan mode.

### Alasan Pemilihan
- Dua cabang kode membuat perbaikan harus dibawa dua kali dan demo lama-kelamaan berbeda dari aplikasi yang dipakai warga.
- Mode di dalam aplikasi memerlukan perubahan skema, endpoint baru, dan percabangan perilaku runtime. Perbedaan yang dibutuhkan saat ini hanya pada data awal dan operasi deploy, yang seluruhnya dijalankan deployer lewat `sigap.sh`.
- Data inti desa pada production harus berasal dari data terverifikasi, karena kontak darurat dan titik evakuasi adalah informasi keselamatan.
- Alert GREEN buatan tampil sebagai alert yang berlaku beserta waktu pembuatannya, sehingga banner menampilkan waktu seed, bukan waktu data BMKG terakhir. Saat tabel alert kosong, alert yang berlaku dihitung langsung dari BMKG.
- Peringatan dari stack demo tidak boleh sampai ke SID, karena SID menampilkannya kepada warga.

### Dampak Terhadap Sistem
- Aplikasi tidak dapat mendeteksi stack yang diarahkan ke database mode lain; pengaman berada pada folder deploy dan pemisahan stack (`SIGAP_PROJECT`, kunci, dan database berbeda).
- Server yang berjalan sebelum keputusan ini cukup menambahkan `SIGAP_MODE` ke `sigap.env`; data yang ada tidak diubah.
- Fitur khusus demo pada aplikasi, seperti simulasi notifikasi, memerlukan keputusan tersendiri.

---

## ADR-056: Simulasi Notifikasi untuk Demo Diaktifkan Lewat Environment

### Latar Belakang Keputusan
PR #140 menambahkan tombol simulasi notifikasi di dashboard admin untuk presentasi, yang mengirim notifikasi "[SIMULASI]" ke seluruh perangkat yang berlangganan. Tinjauan menemukan bahwa di production fitur ini mengirim notifikasi uji ke ponsel warga, dapat dipicu operator, hanya dibatasi jeda di frontend, menggantikan peringatan sungguhan di tray karena memakai penanda yang sama, dan mencatat dirinya sebagai notifikasi terakhir sehingga notifikasi kembali aman setelah SIAGA dapat tidak terkirim (ADR-047). ADR-055 menetapkan bahwa aplikasi tidak membaca mode deploy.

### Alternatif yang Dipertimbangkan
1. Simulasi selalu aktif dengan perbaikan bug saja.
2. Simulasi hanya dikirim ke perangkat admin yang menekan tombol.
3. Simulasi diaktifkan deployer lewat environment, dengan penolakan pada mode production oleh `sigap.sh`.

### Keputusan yang Dipilih
Opsi 3:
- Backend menjalankan simulasi hanya bila `NOTIFICATION_SIMULATION_ENABLED=true`; `sigap.sh` menolak nilai tersebut pada folder bermode production.
- Simulasi khusus role admin, dengan jeda 60 detik di backend yang berlaku untuk seluruh admin.
- Simulasi tidak memperbarui catatan notifikasi terakhir di memori, dan log bertanda `MANUAL_SIMULATION` dilewati saat catatan itu dibaca dari database.
- Payload membawa penanda tray `sigap-simulasi` dan gambar milik SIGAP.
- Saat simulasi tidak aktif atau pengguna bukan admin, tombol tetap tampil dalam keadaan nonaktif beserta alasannya.

### Alasan Pemilihan
- Opsi 1 tetap mengirim notifikasi uji ke warga, sehingga peringatan sungguhan berisiko diabaikan.
- Opsi 2 tidak memenuhi kebutuhan presentasi, yaitu notifikasi tampil di ponsel audiens.
- Opsi 3 menjaga prinsip ADR-055: perbedaan demo dan production diatur deployer, dan pengaman production berada di `sigap.sh`.

### Dampak Terhadap Sistem
- Endpoint baru `GET /api/protected/notifications/simulate` untuk status simulasi dan sisa jeda.
- Jeda simulasi disimpan di memori proses backend dan kembali nol saat backend dimulai ulang.
- Stack yang menjalankan backend tanpa `sigap.sh` tidak mendapat penolakan mode; nilai bawaan variabel ini adalah nonaktif.

## ADR-057: Peringatan Browser Lama Tanpa Menurunkan Versi Stack Frontend

### Latar Belakang Keputusan
Frontend memakai Tailwind CSS v4 dan Vite 8. CSS hasil build bergantung pada `@layer`, `oklch()`, `@property`, dan `color-mix()`, dan bundle JavaScript dimuat sebagai module script. Browser yang lebih lama dari Chrome 111, Safari 16.4, atau Firefox 128 mengabaikan sebagian besar aturan CSS tersebut atau gagal memuat bundle, sehingga halaman tampil berantakan atau kosong tanpa penjelasan. Sebagian warga Desa Cibenda diperkirakan memakai ponsel dengan browser yang jarang diperbarui.

### Alternatif yang Dipertimbangkan
1. Mendokumentasikan versi minimum tanpa perubahan pada aplikasi.
2. Menampilkan peringatan pada browser yang tidak mendukung fitur yang dibutuhkan.
3. Menurunkan Tailwind CSS ke v3.4 agar mendukung browser lebih lama.

### Keputusan yang Dipilih
Opsi 2:
- Script ES5 inline di `apps/frontend/index.html` memeriksa dukungan module script, `oklch()`, `color-mix()`, dan `@layer` sebelum bundle dimuat.
- Bila satu pemeriksaan gagal, banner bergaya inline tampil di atas halaman dengan ajakan memperbarui browser. Halaman tetap dimuat sebisanya.
- Banner dapat ditutup. Penutupan disimpan di `localStorage` bersama `navigator.userAgent`, sehingga banner tetap tersembunyi pada browser yang sama dan tampil kembali bila versi browser berubah namun masih di bawah minimum.
- Banner hanya berisi ajakan memperbarui browser, tanpa salinan informasi darurat.

### Alasan Pemilihan
- Opsi 1 tidak memberi penjelasan kepada warga yang melihat halaman rusak.
- Opsi 3 memerlukan migrasi konfigurasi dan sintaks di seluruh antarmuka dengan risiko regresi.
- Pemeriksaan ditempatkan di luar React karena browser yang dituju dapat gagal menjalankan bundle, sehingga pesan dari React tidak akan tampil.
- Banner tidak menghalangi konten, sehingga penutupan permanen per versi browser tidak mengganggu warga yang belum dapat memperbarui browser, sementara pembaruan yang belum mencapai versi minimum tetap diberitahukan.
- Informasi darurat tidak disalin ke HTML statis agar tidak berbeda dengan data yang dikelola admin.

### Dampak Terhadap Sistem
- Browser modern tidak terpengaruh; script berhenti setelah pemeriksaan lolos.
- Teks banner berada di `index.html`, terpisah dari komponen React.
- Penambahan fitur CSS atau JavaScript baru yang tidak didukung versi minimum memerlukan penyesuaian pemeriksaan di `index.html`.

## ADR-059: Dashboard Memperbarui Data dengan HTTP Polling, Bukan Koneksi Real-Time

### Latar Belakang Keputusan
Dashboard warga dan admin memperbarui data dengan polling TanStack Query sejak awal pengembangan, tetapi alasannya belum pernah dicatat. Perangkat sudah memakai REST polling (ADR-013), sedangkan peringatan yang mendesak dikirim lewat Web Push (ADR-034). Data gempa dan status tsunami tidak didorong oleh BMKG: scheduler mengambilnya setiap `ALERT_SCHEDULER_INTERVAL_MS` (default 60 detik), feed gempa di-cache 30 detik, dan alert yang berlaku di-cache 60 detik. Backend berjalan satu replika di belakang reverse proxy, dan warga dapat berbagi satu IP publik melalui CGNAT atau Wi-Fi desa (ADR-048).

### Alternatif yang Dipertimbangkan
1. HTTP polling per data dengan interval tetap.
2. WebSocket: backend mendorong perubahan alert ke setiap dashboard yang terbuka.
3. Server-Sent Events: koneksi HTTP satu arah dari backend ke dashboard.

### Keputusan yang Dipilih
Opsi 1. Interval dashboard warga:

| Data | Interval |
|---|---|
| Alert yang berlaku | `VITE_ALERT_REFETCH_INTERVAL_MS`, default 60 detik |
| Gempa Pangandaran, Jawa Barat, Indonesia, dan peta sebaran gempa | 60 detik |
| Status perangkat | 60 detik |
| Cuaca dan prakiraan | 180 detik |
| Status tsunami | 300 detik |
| Riwayat gempa Pangandaran, kontak darurat, titik evakuasi | Tanpa polling |

Polling berhenti saat tab tidak terlihat. Peringatan yang perlu segera diketahui warga tetap dikirim lewat Web Push saat alert tercatat, tanpa menunggu dashboard dibuka.

### Alasan Pemilihan
- Keterlambatan ditentukan oleh sumber data, bukan oleh dashboard. Perubahan dari BMKG baru tertangkap pada siklus scheduler berikutnya, ditambah cache feed dan cache alert. Koneksi real-time hanya memangkas interval polling dashboard dari total keterlambatan itu.
- Web Push sudah menjadi jalur dorong untuk peringatan, sehingga dashboard berfungsi sebagai tampilan rinci, bukan kanal peringatan pertama.
- Opsi 2 dan 3 menahan satu koneksi terbuka per dashboard pada satu replika backend. Saat kejadian bencana, ketika banyak warga membuka dashboard bersamaan, koneksi yang putus karena jaringan seluler atau batas waktu idle proxy tersambung ulang bersamaan. Polling tidak menyimpan state koneksi di server.
- Respons polling dapat di-cache di backend dan service worker, dan perilakunya saat gagal sudah ditetapkan: data terakhir tetap tampil dengan penanda, dan `429` ditunda sampai batas direset (ADR-048).
- Kapasitas batas baca publik ADR-048 dihitung dari jumlah request polling per warga per menit; koneksi real-time memerlukan perhitungan dan batas tersendiri.
- Mekanisme yang sama dengan perangkat (ADR-013) menjaga satu pola integrasi di backend.

### Dampak Terhadap Sistem
- Setelah alert tercatat, dashboard yang terbuka menampilkannya paling lambat sekitar 2 menit (cache alert 60 detik ditambah interval polling 60 detik), sedangkan Web Push terkirim pada siklus yang mencatat alert.
- Setiap dashboard warga mengirim sekitar 7 request per menit selama terbuka dan terlihat.
- Mengubah interval polling memengaruhi perhitungan kapasitas ADR-048.

---

## ADR-061: Estimasi Tsunami Aktif dengan Teks Potensi BMKG yang Terverifikasi

### Latar Belakang Keputusan
ADR-046 menetapkan hanya teks `Potensi` yang terverifikasi yang dikenali, sehingga estimasi tsunami `WASPADA` belum pernah aktif. Status tsunami resmi hanya berasal dari `BMKG_TSUNAMI_STATUS` yang diisi operator. Arsip `autogempa.json` pada gempa M7,6 Bitung (2 April 2026) dan M7,7 Nagekeo NTT (15 Agustus 2026), keduanya disertai peringatan dini tsunami BMKG, memuat `Potensi` `Potensi tsunami untuk diteruskan pada masyarakat`. Teks yang sama, dengan penulisan huruf berbeda, dipakai feed peringatan tsunami InaTEWS.

Feed peringatan tsunami InaTEWS (`bmkg-content-inatews.storage.googleapis.com/last30tsunamievent.xml`) memuat level `WASPADA` dan `SIAGA` per kabupaten serta buletin berakhirnya peringatan, tetapi tidak tercantum sebagai API resmi BMKG. Ketentuan penggunaan BMKG mensyaratkan izin tertulis untuk integrasi ke aplikasi pihak ketiga dan pengambilan data otomatis melalui API resmi.

Deskripsi alert gabungan gempa dan estimasi tsunami mencapai empat kalimat, sedangkan deskripsi alert ditampilkan pada banner status utama, menjadi isi notifikasi push, dan dibaca integrasi SID (magnitudo dari pola `Gempa M...`).

### Alternatif yang Dipertimbangkan
1. Tetap manual sampai ada akses resmi ke status peringatan tsunami.
2. Mengenali teks `Potensi` yang terverifikasi pada feed gempa yang sudah dipakai, dengan alur estimasi ADR-042 dan ADR-046 tanpa perubahan.
3. Membaca feed peringatan tsunami InaTEWS sebelum ada izin.

Untuk keterbacaan banner, dipertimbangkan: field judul baru pada respons alert, judul yang disusun di frontend, atau memperpendek deskripsi alert di backend.

### Keputusan yang Dipilih
Opsi 2. Teks `Potensi tsunami untuk diteruskan pada masyarakat` diklasifikasikan `BERPOTENSI`. Feed peringatan tsunami InaTEWS tidak dipakai sampai izin diperoleh melalui jalur mitra resmi.

Deskripsi alert diperpendek di backend menjadi satu kalimat per sumber, diawali `Gempa M...` untuk gempa dan estimasi tsunami. Bila gempa penentu level juga gempa asal estimasi, keduanya digabung dalam satu kalimat. Banner menampilkan deskripsi tersebut, chip status tsunami bila status tsunami berlaku tetapi deskripsi belum menyebutnya, kalimat tetap "Pantau informasi resmi BMKG.", dan tautan ke section gempa (section tsunami untuk status tsunami resmi).

### Alasan Pemilihan
- Teks berasal dari feed BMKG yang sudah dipakai SIGAP dan terbukti muncul pada kejadian dengan peringatan dini tsunami resmi, sehingga tidak ditebak.
- SIGAP hanya menyalurkan informasi BMKG. Estimasi tetap dibatasi `WASPADA` dan diberi sumber estimasi, sedangkan level `SIAGA` dan `AWAS` tetap berasal dari BMKG melalui operator.
- Estimasi hanya dihitung dari gempa yang relevan untuk desa, sehingga gempa berpotensi tsunami di wilayah lain tidak mengubah status SIGAP.
- Opsi 3 memerlukan izin yang belum dimiliki.
- Deskripsi singkat dari backend membuat banner, notifikasi push, dan SID memakai teks yang sama tanpa field atau salinan logika baru. Rincian wilayah dirasakan dan estimasi tsunami tetap tersedia pada kartu gempa dan kartu status tsunami.
- Alert rentetan gempa yang diperpanjang dapat tetap memakai deskripsi tanpa informasi tsunami, sehingga chip menampilkan status tsunami yang berlaku.

### Dampak Terhadap Sistem
- Gempa relevan berpotensi tsunami menghasilkan status `WASPADA` bersumber `BMKG (estimasi dari data gempa)`, alert, notifikasi, dan badge `BERPOTENSI TSUNAMI` pada kartu gempa.
- Estimasi berlaku selama gempa asal aktif (24 jam), termasuk setelah BMKG mengakhiri peringatan. Status sebelum 24 jam hanya dapat diubah melalui `BMKG_TSUNAMI_STATUS`.
- Bila BMKG menetapkan `SIAGA` atau `AWAS` untuk wilayah Pangandaran, SIGAP menampilkan `WASPADA` sampai operator mengisi `BMKG_TSUNAMI_STATUS`.
- Section status tsunami pada dashboard warga berjudul "Monitoring Tsunami Pangandaran".
- Deskripsi alert tidak lagi memuat daftar wilayah dirasakan, sehingga revisi wilayah dirasakan oleh BMKG pada gempa yang sama tidak mengubah alert.
- Deskripsi alert status tsunami resmi berubah teks, sehingga status resmi yang sedang berlaku saat pembaruan diterapkan diterbitkan ulang satu kali.
- Melanjutkan ADR-046.

---

## ADR-062: Kata Kunci Dirasakan Parigi Dibatasi Radius Relevansi

### Latar Belakang Keputusan
ADR-046 menghitung gempa sebagai dirasakan di sekitar Desa Cibenda bila field `Dirasakan` BMKG menyebut Cibenda, Parigi, atau Pangandaran berapa pun jaraknya, dicocokkan per nama wilayah. Field `Dirasakan` berupa teks nama wilayah tanpa kode provinsi atau kabupaten. BMKG menulis "Parigi" untuk Kecamatan Parigi, Pangandaran (gempa 7 Juni 2026, 81 km barat daya Pangandaran, "II Parigi") dan untuk Parigi di Sulawesi Tengah (gempa 15 Desember 2026, 68 km barat laut Poso, "II-III Parigi"). Gempa Poso tersebut terbaca sebagai gempa Pangandaran dan memperpanjang alert `ORANGE`. Sejak ADR-061, gempa Sulawesi Tengah yang berpotensi tsunami dan dirasakan di "Parigi" juga akan menghasilkan estimasi tsunami `WASPADA`.

### Alternatif yang Dipertimbangkan
1. "Parigi" hanya dihitung bila daftar `Dirasakan` yang sama juga menyebut Cibenda atau Pangandaran, atau episentrum dalam `PANGANDARAN_RADIUS_KM`.
2. "Parigi" hanya dihitung bila daftar `Dirasakan` yang sama juga menyebut Cibenda atau Pangandaran.
3. "Parigi" hanya dihitung bila episentrum dalam `WEST_JAVA_RADIUS_KM`.
4. Kata kunci "Parigi" dihapus.

### Keputusan yang Dipilih
Opsi 1. Cibenda dan Pangandaran tetap dihitung berapa pun jaraknya. "Parigi" dihitung bila episentrum dalam `PANGANDARAN_RADIUS_KM`. Bila daftar yang sama menyebut Cibenda atau Pangandaran, gempa sudah terhitung lewat kata kunci tersebut.

### Alasan Pemilihan
- Satu-satunya data BMKG yang membedakan kedua Parigi adalah lokasi episentrum.
- `PANGANDARAN_RADIUS_KM` sudah menjadi radius relevansi desa, sehingga tidak ada ambang baru.
- Opsi 2 menurunkan gempa 7 Juni 2026 yang dirasakan di Kecamatan Parigi menjadi `YELLOW`. Opsi 3 memakai radius yang ditetapkan untuk kartu Jawa Barat. Opsi 4 menghilangkan kata kunci kecamatan desa.

### Dampak Terhadap Sistem
- Gempa di luar `PANGANDARAN_RADIUS_KM` yang hanya dilaporkan dirasakan di "Parigi" tidak relevan untuk desa, tidak tampil di kartu gempa Pangandaran, dan tidak menentukan level maupun estimasi tsunami.
- Gempa yang sudah tersimpan di `earthquake_records` dinilai ulang saat dibaca; tidak ada perubahan data.
- `PANGANDARAN_RADIUS_KM` dibaca dari konfigurasi aturan alert dan dipakai bersama oleh filter relevansi dan penentuan dirasakan.
- Mengubah sebagian ADR-046.

---

## ADR-063: Status Tsunami Diperbarui Setiap 60 Detik dengan Cache Backend

### Latar Belakang Keputusan
ADR-059 menetapkan polling status tsunami setiap 300 detik, sedangkan alert yang berlaku setiap 60 detik. Saat status tsunami berubah, banner dapat menampilkan level baru sementara kartu status tsunami masih menampilkan status lama hingga 5 menit (TK-08). Endpoint `/tsunami/status` tidak memiliki cache backend: setiap request membaca `earthquake_records` untuk estimasi tsunami. Polling 60 detik tanpa cache menaikkan pembacaan database dari endpoint ini sebanyak lima kali, sebanding dengan jumlah warga yang membuka dashboard.

### Alternatif yang Dipertimbangkan
1. Polling status tsunami 60 detik tanpa perubahan backend.
2. Polling 60 detik dengan cache backend 60 detik pada endpoint status tsunami publik.
3. Satu snapshot dashboard untuk banner, status tsunami, dan gempa yang dibangun scheduler.

### Keputusan yang Dipilih
Opsi 2. Dashboard memperbarui status tsunami setiap 60 detik (`staleTime` 30 detik). Endpoint status tsunami publik menyimpan hasil `getTsunamiStatus()` dalam cache memori 60 detik. Scheduler dan evaluasi alert yang berlaku tetap membaca status tsunami tanpa cache tersebut.

### Alasan Pemilihan
- Interval yang sama dengan banner membatasi perbedaan banner dan kartu status tsunami pada umur cache dan interval polling, sama dengan banner (sekitar 2 menit).
- Cache backend membuat pembacaan database dari endpoint ini sekitar satu kali per menit, tidak bergantung jumlah warga.
- Scheduler tanpa cache tidak menunda penyimpanan alert dan notifikasi.
- Opsi 3 mengubah kontrak API dan alur scheduler, sehingga dicatat sebagai pengembangan lanjutan TK-08.

### Dampak Terhadap Sistem
- Setiap dashboard warga mengirim sekitar 8 request per menit selama terbuka dan terlihat, masih di bawah 12 request per warga per menit yang menjadi dasar batas baca publik ADR-048.
- Status tsunami pada dashboard tertinggal paling lama sekitar 2 menit dari data sumber.
- Mengubah baris status tsunami pada tabel interval ADR-059.
