# Architecture Decision Record - Arsitektur IoT & Sirine

| | |
|---|---|
| **Document Type** | Architecture Decision Record (ADR) |
| **Domain** | IoT & Siren Actuation Architecture |
| **Status** | Approved |
| **Version** | 1.0 |
| **Date** | 20 July 2026 |
| **Author** | Tech Lead, SIGAP |
| **Applies To** | `docs/architecture/05_iot_architecture.md`, `docs/sigap-phase-2/planned_data_model.md`, dokumentasi hardware Tim IoT |

---

## ADR-011: Safeguard Level Aktivasi Sirine - Hanya Oranye dan Merah

### Latar Belakang Keputusan
Status kesiapsiagaan SIGAP memiliki 4 level (ADR-003). Perlu ditentukan level mana yang diizinkan memicu aktivasi sirine fisik, mengingat aktivasi sirine berdampak langsung ke masyarakat (potensi kepanikan bila dipicu tanpa dasar yang memadai).

### Alternatif yang Dipertimbangkan
1. Seluruh level non-Hijau (Kuning, Oranye, Merah) dapat memicu sirine dengan kategori bunyi berbeda.
2. Hanya level Oranye dan Merah yang dapat memicu sirine; Kuning murni indikator visual tanpa opsi aktivasi.

### Keputusan yang Dipilih
Opsi 2 - sirine hanya dapat diaktifkan pada level Oranye dan Merah.

### Alasan Pemilihan
- Level Kuning (Waspada) merepresentasikan kondisi kewaspadaan dini yang belum memerlukan respons akustik ke seluruh warga - aktivasi sirine pada level ini berisiko menimbulkan kepanikan yang tidak proporsional terhadap tingkat ancaman aktual.
- Mempersempit kondisi pemicu sirine dari 3 level non-Hijau menjadi 2 level mengurangi permukaan risiko kesalahan aktivasi tanpa mengurangi kemampuan sistem merespons kondisi yang benar-benar mendesak.

### Dampak Terhadap Sistem
- Constraint ini ditegakkan di dua lapis: `CHECK` constraint pada kolom `level_at_trigger` di tabel `siren_action_log` (database), dan validasi bisnis pada endpoint `trigger-siren` (aplikasi) - tidak hanya diasumsikan pada satu lapis saja.
- Perangkat fisik (Perangkat 1) menonaktifkan status tombol pemicu sirine pada level Hijau dan Kuning, konsisten dengan constraint di sisi backend.

---

## ADR-012: Arsitektur Hybrid Aktivasi Sirine - Lokal Fisik dan Remote Aplikasi

### Latar Belakang Keputusan
Aktivasi sirine adalah aksi keselamatan yang harus tetap berfungsi meski jaringan/internet terganggu - kondisi yang justru mungkin terjadi bersamaan dengan bencana. Di sisi lain, terdapat kebutuhan operasional agar operator yang sedang tidak berada di lokasi (dinas luar) tetap dapat memicu sirine.

### Alternatif yang Dipertimbangkan
1. **Lokal fisik saja** - tombol terhubung langsung ke rangkaian sirine, tanpa kemampuan remote.
2. **Remote-mediated saja** - seluruh aktivasi melalui platform, memerlukan konektivitas jaringan.
3. **Hybrid** - jalur lokal fisik selalu tersedia sebagai jalur utama; kemampuan remote ditambahkan sebagai jalur pelengkap.

### Keputusan yang Dipilih
Opsi 3 - hybrid, dengan jalur lokal fisik sebagai fondasi utama yang harus selalu berfungsi tanpa bergantung jaringan. Kemampuan remote aplikasi disiapkan sebagai kemampuan tambahan, namun **implementasinya sengaja ditangguhkan** - belum dirancang lebih lanjut karena kondisi operasional saat kemampuan ini dibutuhkan belum dapat dipastikan sejak sekarang.

### Alasan Pemilihan
- Opsi 2 ditolak karena menjadikan fungsi keselamatan inti bergantung sepenuhnya pada ketersediaan jaringan - risiko yang tidak dapat diterima untuk sistem peringatan bencana.
- Opsi 1 saja tidak mengakomodasi kebutuhan operasional nyata (operator dapat berada di luar lokasi saat kondisi darurat terjadi).
- Menangguhkan desain detail jalur remote (bukan membatalkannya) adalah keputusan sadar - merancang mekanisme remote secara prematur, sebelum kondisi operasional nyata diketahui, berisiko menghasilkan desain yang harus dirombak ulang.

### Dampak Terhadap Sistem
- Skema database (`siren_action_log.trigger_source`) sudah mengakomodasi kedua jalur (`lokal_fisik`, `remote_aplikasi`) sejak awal, sehingga penambahan jalur remote di masa depan tidak memerlukan migrasi skema.
- Endpoint API `trigger-siren` sudah terdefinisi dalam kontrak API (ADR-016), namun implementasi aktualnya menunggu keputusan lanjutan - dicatat sebagai backlog, bukan kebutuhan MVP saat ini.
- Dokumentasi hardware Tim IoT perlu diperbarui untuk secara eksplisit menyatakan bahwa jalur remote belum diimplementasikan, mencegah asumsi keliru bahwa kemampuan ini sudah aktif.

---

## ADR-013: Protokol Komunikasi Platform ↔ Perangkat - REST Polling Langsung ke Backend

> **Catatan revisi:** ADR ini merevisi keputusan awal yang sempat mengusulkan Firebase Realtime Database sebagai protokol komunikasi. Revisi dilakukan setelah implementasi prototipe aktual dari Tim IoT diperiksa - prototipe sudah berfungsi menggunakan HTTP Polling, bukan Firebase.

### Latar Belakang Keputusan
Perangkat IoT (indikator level) memerlukan mekanisme untuk menerima pembaruan level kesiapsiagaan dari backend secara berkala. Keputusan awal dibuat berdasarkan efisiensi implementasi di atas kertas, sebelum status implementasi prototipe yang sudah berjalan diperiksa kembali.

### Alternatif yang Dipertimbangkan
1. **Firebase Realtime Database** - dipertimbangkan pada tahap awal karena sudah tercantum di tech stack dan menjanjikan reconnect/offline handling bawaan tanpa infrastruktur tambahan.
2. **REST Polling langsung ke backend** - perangkat memanggil endpoint backend secara berkala (interval tetap), tanpa komponen infrastruktur tambahan.
3. MQTT, WebSocket, LoRa, SMS/GSM - dipertimbangkan pada tahap perbandingan awal, tidak dipilih karena menambah komponen infrastruktur baru tanpa kebutuhan mendesak yang membenarkannya.

### Keputusan yang Dipilih
Opsi 2 - REST Polling, perangkat memanggil endpoint backend secara langsung.

### Alasan Pemilihan
- Prototipe perangkat yang sudah dibangun oleh Tim IoT **telah berfungsi** menggunakan HTTP Polling (interval 15 detik) memanggil backend secara langsung - mengganti mekanisme ini ke Firebase RTDB berarti pekerjaan ulang firmware yang sudah berjalan, tanpa manfaat proporsional terhadap effort yang dikeluarkan.
- Keputusan awal (Firebase RTDB) dibuat tanpa memeriksa status implementasi aktual terlebih dahulu - begitu status ini diperiksa, REST Polling terbukti sudah menjadi solusi yang berfungsi, sehingga mempertahankannya lebih konsisten dengan prinsip Delivery > Complexity dibanding memaksakan migrasi ke pendekatan yang "lebih elegan" di atas kertas.

### Dampak Terhadap Sistem
- Kolom `firebase_ref_path` pada tabel `iot_devices` (ditambahkan berdasarkan keputusan sebelumnya) perlu **dihapus dari skema** - dicatat sebagai tindak lanjut, belum dieksekusi dalam ADR ini.
- Endpoint yang dipanggil perangkat untuk polling bersifat **device-facing**, bukan bagian dari kategori Public/Protected berbasis token pengguna (ADR-005) - perangkat tidak memiliki token JWT pengguna. Kebutuhan kategori akses ketiga (device-to-platform) perlu didefinisikan terpisah pada spesifikasi API.
- Interval polling 15 detik pada implementasi Tim IoT menetapkan batas bawah latensi: pembaruan level dari backend baru akan terdeteksi perangkat maksimal 15 detik kemudian - parameter ini perlu didokumentasikan sebagai Non-Functional Requirement yang sudah ditentukan oleh hardware, bukan oleh backend.

---

## ADR-014: Integrity Constraint pada Audit Trail Aktivasi Sirine

### Latar Belakang Keputusan
Dengan dua jalur aktivasi sirine (ADR-012), identitas operator hanya dapat diketahui secara digital pada jalur remote aplikasi (operator terautentikasi lewat token), sedangkan jalur lokal fisik tidak memiliki mekanisme identifikasi digital. Perlu dipastikan data yang tersimpan konsisten dengan kenyataan ini, bukan menyisakan ambiguitas.

### Alternatif yang Dipertimbangkan
1. Mengandalkan validasi di lapisan aplikasi saja untuk memastikan `operator_id` hanya terisi pada jalur remote.
2. Menegakkan aturan ini langsung di lapisan database melalui `CHECK` constraint.

### Keputusan yang Dipilih
Opsi 2 - `CHECK` constraint pada tabel `siren_action_log` yang mewajibkan `operator_id` terisi jika dan hanya jika `trigger_source = remote_aplikasi`.

### Alasan Pemilihan
- Validasi di lapisan aplikasi saja rentan terlewat apabila ada jalur penulisan data lain di masa depan (mis. skrip migrasi, integrasi baru) yang tidak melalui logika aplikasi yang sama.
- Menegakkan aturan di database menjadikannya berlaku universal, terlepas dari jalur mana pun data ditulis - konsisten dengan prinsip bahwa data yang menyangkut audit trail keselamatan tidak boleh bergantung pada disiplin implementasi semata.

### Dampak Terhadap Sistem
- Percobaan menyisipkan data yang melanggar aturan ini akan ditolak langsung oleh database dengan error constraint, bukan menghasilkan data tidak konsisten yang baru diketahui saat audit.
- Untuk aksi jalur lokal fisik, tidak tersedia audit trail identitas operator secara digital - ini adalah konsekuensi yang disadari dan diterima (lihat ADR-012), bukan kekurangan yang belum diketahui.

---

## ADR-015: Representasi Visual LED - Penggabungan Level Hijau dan Kuning

### Latar Belakang Keputusan
Status kesiapsiagaan memiliki 4 level (ADR-003), namun perangkat indikator fisik memiliki keterbatasan jumlah warna LED yang dapat ditampilkan secara jelas dan mudah dibedakan oleh warga di lapangan.

### Alternatif yang Dipertimbangkan
1. Menyediakan 4 warna LED berbeda untuk merepresentasikan keempat level secara visual berbeda satu sama lain.
2. Menggabungkan representasi visual level Hijau dan Kuning menjadi satu warna LED yang sama, sambil tetap membedakan Oranye dan Merah secara visual.

### Keputusan yang Dipilih
Opsi 2 - level Hijau dan Kuning ditampilkan dengan warna LED yang sama pada perangkat fisik. Level Oranye ditampilkan dengan warna LED tersendiri, diberi label eksplisit "Oranye" (bukan "Kuning") untuk mencegah kerancuan penamaan dengan level Kuning yang berbeda.

### Alasan Pemilihan
- Berdasarkan pertimbangan risiko, perbedaan kondisi antara Hijau (Aman) dan Kuning (Waspada) dinilai tidak cukup signifikan secara operasional di lapangan untuk membenarkan kebutuhan warna LED terpisah - keduanya sama-sama tidak memerlukan tindakan segera dari warga.
- Level Oranye dan Merah, sebaliknya, merepresentasikan kondisi yang memerlukan potensi tindakan (termasuk kemungkinan aktivasi sirine pada ADR-011) sehingga tetap wajib dibedakan secara visual secara jelas.
- Penggabungan ini adalah keputusan sadar pada **lapisan tampilan perangkat fisik saja** - tidak memengaruhi model data, yang tetap menyimpan dan membedakan keempat level secara penuh di backend (ADR-003 tidak berubah).

### Dampak Terhadap Sistem
- Dokumentasi hardware Tim IoT perlu diperbarui: label warna LED untuk level Oranye diganti dari "Kuning menyala" menjadi "Oranye menyala", untuk menghindari tabrakan penamaan dengan level Kuning.
- Dashboard web dan API tidak terpengaruh oleh penyederhanaan ini - keduanya tetap menampilkan dan membedakan keempat level secara eksplisit sesuai data yang tersimpan; penyederhanaan hanya berlaku pada tampilan LED fisik di lapangan.

---

## ADR-029: Granularitas `siren_action_log` - Satu Baris per Sirine, Bukan per Kejadian Broadcast

### Latar Belakang Keputusan
Protokol keamanan sirine Tahap 2 mengubah mekanisme trigger dari "pilih satu perangkat" menjadi broadcast ke seluruh Sirine terdaftar sekaligus. ADR-014 (skema audit trail) dirancang sebelum perubahan ini, mengasumsikan satu baris log merepresentasikan satu perangkat. Perlu diputuskan apakah granularitas ini tetap dipertahankan pada model broadcast, atau disederhanakan jadi satu baris per kejadian.

### Alternatif yang Dipertimbangkan
1. Satu baris per kejadian trigger (device_id dihapus) - sederhana, tapi kehilangan kemampuan melihat Sirine mana yang gagal merespons pada broadcast tertentu.
2. Satu baris per Sirine per kejadian (device_id dipertahankan) - satu klik tombol dengan N Sirine menghasilkan N baris, masing-masing dengan status ack sendiri.

### Keputusan yang Dipilih
Opsi 2 - device_id dipertahankan.

### Alasan Pemilihan
- Konsisten dengan desain `ackStatus` per-Sirine yang sudah ditetapkan pada FS-08 (Riwayat Aktivasi Sirine) - status "Diterima & Dieksekusi"/"Tidak Ada Respons" hanya bermakna jika terikat ke perangkat spesifik.
- Topologi ke depan mendukung penambahan Sirine (1..N) - migrasi dari model "1 baris per kejadian" ke "1 baris per Sirine" setelah data operasional nyata ada akan jauh lebih mahal daripada memutuskan granularitas ini sejak awal, sesuai pola pertimbangan yang sama dengan ADR-006 (RBAC).

### Dampak Terhadap Sistem
- Skema `siren_action_log` (005_iot_kesiapsiagaan.sql) mempertahankan `device_id NOT NULL`, tidak berubah dari ADR-014.
- Satu aksi trigger pengguna (satu klik/tekan tombol) dapat menghasilkan banyak baris log - frontend/laporan riwayat perlu mengelompokkan baris berdasarkan `triggeredAt` + `triggerSource` yang sama untuk merepresentasikan "satu kejadian", bukan menampilkan tiap baris sebagai kejadian terpisah.

---

## ADR-052: Kontrak Perangkat Unit Utama dan Firmware di Repositori SIGAP

### Latar Belakang Keputusan
Roadmap Tahap 2 mencatat kontrak perangkat (autentikasi, endpoint, interval) sebagai isu terbuka. Firmware Unit Utama yang diajukan Tim IoT (PR #132) memakai asumsi yang berbeda dari backend dan dari rancangan `planned_api`: poll status 5 detik dan heartbeat 60 detik, sementara backend menghitung perangkat offline setelah 20 detik dengan anggapan heartbeat 10 detik. Firmware juga mengambil konfigurasi Wi-Fi dari endpoint backend yang tidak ada, tidak memiliki cara mengisi token perangkat, dan tertahan tanpa batas waktu saat Wi-Fi tidak tersambung. Rancangan FS-06 menyebut Sirine terhubung lewat ESP-NOW, sedangkan firmware memakai modul nRF24L01.

### Alternatif yang Dipertimbangkan
1. **Status aktif perangkat:** (a) heartbeat 10 detik sesuai anggapan backend; (b) heartbeat 60 detik dengan batas offline sekitar 150 detik; (c) poll status 15 detik sekaligus menjadi laporan aktif, dengan heartbeat 60 detik untuk data tambahan.
2. **Autentikasi:** satu kunci bersama `x-device-token` yang sudah berjalan, atau kunci per perangkat `X-Device-Key` sesuai rancangan `planned_api`.
3. **Token dan Wi-Fi pada perangkat:** endpoint konfigurasi Wi-Fi di backend, berkas `secrets.h` yang diisi saat build, pengisian lewat serial, atau portal konfigurasi di perangkat.
4. **Indikator saat data tidak dapat diambil:** tetap menampilkan level terakhir, menampilkan level terakhir dengan tanda kedip, atau mode "tidak diketahui" yang berbeda dari keempat level.
5. **Letak dan build firmware:** repositori terpisah milik Tim IoT atau `firmware/` di repositori SIGAP; PlatformIO atau arduino-cli.

### Keputusan yang Dipilih
- **Status aktif:** opsi 1(c). Unit Utama memanggil `GET /api/public/device/status` setiap 15 detik dengan header `x-device-token` dan query `deviceCode`. Backend mencatat waktu lapor di memori pada setiap laporan dan menulis `lastSeen` ke database paling sering sekali per 60 detik. Perangkat dihitung aktif bila melapor dalam 45 detik terakhir (3 poll). `POST /heartbeat` dikirim setiap 60 detik dengan `deviceCode` dan `firmwareVersion`. Tanpa header, `GET /status` tetap endpoint publik.
- **Perangkat belum terdaftar:** heartbeat dibalas `404` dan firmware melakukan registrasi ulang. Registrasi ulang perangkat yang sudah ada memperbarui `lastSeen` tanpa menimpa nama. Kegagalan mencatat laporan pada poll status tidak menahan level.
- **Autentikasi:** satu kunci bersama `x-device-token` (`DEVICE_SHARED_KEY`) dipertahankan. Kunci per perangkat ditetapkan saat Unit Utama lebih dari satu.
- **Token dan Wi-Fi:** keduanya diisi di `firmware/main_device/include/secrets.h` yang diabaikan git. Backend tidak menyimpan maupun mengirim kredensial Wi-Fi.
- **Indikator:** setelah 3 poll gagal berturut-turut (sekitar 45 detik), atau saat backend memberikan level di luar `GREEN`, `YELLOW`, `ORANGE`, `RED` (termasuk `UNKNOWN`), indikator masuk mode "tidak diketahui" sesuai ADR-004. Level terakhir hanya dipakai untuk log. Sirine tidak pernah dibunyikan otomatis karena gangguan koneksi.
- **Radio:** Unit Utama dan Sirine memakai nRF24L01 sesuai rangkaian yang terpasang, dengan kanal 90, 250 kbps, PA HIGH, CRC 16 bit, dan auto-ACK aktif.
- **Firmware:** berada di `firmware/main_device/` pada repositori SIGAP, dibangun dengan PlatformIO dengan versi platform dan library terkunci, dan dikompilasi oleh CI saat `firmware/` berubah.

### Alasan Pemilihan
- Opsi 1(a) menulis database sekitar 8.640 kali per hari per perangkat, sedangkan opsi 1(b) membuat admin baru mengetahui perangkat mati setelah sekitar 2,5 menit. Opsi 1(c) mendeteksi perangkat mati dalam 45 detik dengan sekitar 1.440 penulisan per hari, dan memakai request poll yang memang sudah ada sesuai interval ADR-013.
- Kunci per perangkat menambah kolom, alur penerbitan kunci, dan migrasi, padahal saat ini hanya ada satu Unit Utama dan Sirine tidak memanggil API.
- Endpoint konfigurasi Wi-Fi memerlukan Wi-Fi untuk mengambil konfigurasi Wi-Fi, dan menyimpan kata sandi Wi-Fi desa di server.
- ADR-004 menetapkan bahwa level dari perangkat yang tidak terhubung tidak boleh tampil sebagai level valid. Warna Hijau yang usang memberi rasa aman palsu.
- Firmware di repositori yang sama membuat perubahan kontrak API dan firmware ditinjau dalam satu pull request dan dicek oleh CI yang sama. PlatformIO berjalan lintas sistem operasi dan mengunci versi dependensi, sedangkan skrip arduino-cli yang diajukan hanya berjalan di Windows dan mengunduh versi terbaru tanpa checksum.
- Auto-ACK nRF24 memberi konfirmasi penerimaan di tingkat radio, yang dibutuhkan status ack per Sirine pada ADR-029.

### Dampak Terhadap Sistem
- Menetapkan isu terbuka "kontrak perangkat" pada roadmap Tahap 2 untuk Unit Utama. Kontrak trigger sirine digital (FS-09) dan laporan aktivasi sirine (FS-08) belum termasuk.
- Status aktif perangkat bergantung pada memori proses backend. Setelah backend restart, status memakai `lastSeen` di database sampai poll berikutnya masuk.
- Firmware Sirine wajib memakai konfigurasi radio yang sama, termasuk auto-ACK aktif.
- Pemetaan LED dan buzzer per level (ADR-015), pola mode "tidak diketahui", dan tombol fisik pemicu sirine ditetapkan bersama Tim IoT.
- Sertifikat akar server (GlobalSign Root CA R6, berlaku sampai 2034) tertanam di firmware. Pergantian penerbit sertifikat server memerlukan pembaruan firmware.
- Rancangan `planned_api` dan FS-06 mengikuti header `x-device-token`, identitas `deviceCode` di body atau query, dan radio nRF24.

---

## ADR-054: Ketahanan Koneksi Unit Utama - Beberapa Sertifikat Akar, Keep-Alive, dan Batas Waktu

### Latar Belakang Keputusan
Audit firmware setelah ADR-052 menemukan bahwa domain backend SIGAP berada di belakang Cloudflare. Firmware hanya mempercayai satu sertifikat akar (GlobalSign Root CA R6), sehingga pergantian penerbit sertifikat di Cloudflare akan memutus Unit Utama sampai firmware ditulis ulang lewat USB di lokasi. Setiap request juga membuka koneksi TLS baru dengan rantai sertifikat sekitar 6 KB, sehingga poll 15 detik dan heartbeat 60 detik memakai sekitar 1,5 GB data per bulan. Jabat tangan TLS tidak dibatasi waktunya, sedangkan watchdog 60 detik dihitung per putaran loop yang dapat berisi tiga request.

### Alternatif yang Dipertimbangkan
1. Sertifikat akar: tetap satu akar; beberapa akar dari penerbit yang dipakai server dan Cloudflare; seluruh bundel CA Mozilla; atau tanpa verifikasi sertifikat.
2. Koneksi: koneksi baru setiap request, atau koneksi dipakai ulang (keep-alive).
3. Pembaruan firmware jarak jauh (OTA) sekarang, atau setelah uji perangkat.

### Keputusan yang Dipilih
- Firmware mempercayai empat sertifikat akar: GlobalSign Root CA R6, ISRG Root X1, GTS Root R1, dan GTS Root R4.
- Satu klien HTTP dipakai ulang untuk semua request (keep-alive).
- Jabat tangan TLS dibatasi 10 detik, dan watchdog di-reset sebelum setiap request.
- OTA ditunda sampai Unit Utama lulus uji perangkat (roadmap Tahap 2 Bagian 5).

### Alasan Pemilihan
- Empat akar mencakup penerbit sertifikat server saat ini dan penerbit sertifikat otomatis Cloudflare, dengan ukuran sekitar 7,6 KB. Bundel CA lengkap jauh lebih besar untuk manfaat yang tidak dibutuhkan, dan tanpa verifikasi berarti token perangkat dapat disadap. GlobalSign Root CA (R1) tidak dipakai karena sudah tidak ada di store CA Mozilla dan GTS Root R1 sudah dipercaya langsung.
- Unit Utama terhubung ke Wi-Fi desa yang dipakai bersama. Keep-alive menurunkan perkiraan pemakaian data menjadi sekitar 0,3 GB per bulan dan mengurangi beban prosesor dari jabat tangan TLS berulang. Koneksi yang diputus server dibuka ulang pada request berikutnya, dan satu kegagalan tertampung aturan 3 poll gagal (ADR-052).
- Tanpa batas jabat tangan dan reset per request, perangkat yang tidak macet dapat restart karena tiga request lambat berturut-turut melewati 60 detik.
- OTA memerlukan endpoint, penyimpanan file firmware, panel admin, dan keputusan tanda tangan firmware; desainnya bergantung pada hasil uji perangkat.

### Dampak Terhadap Sistem
- Menggantikan poin ADR-052 tentang satu sertifikat akar; poin ADR-052 lainnya tetap berlaku.
- Penerbit sertifikat server di luar keempat akar tetap memerlukan pembaruan firmware.
- Selama OTA belum ada, setiap pembaruan firmware ditulis lewat USB di lokasi; firmware sebaiknya ditulis dengan versi terbaru sebelum pemasangan.

