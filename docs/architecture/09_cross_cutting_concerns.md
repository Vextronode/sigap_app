# 9. Cross-Cutting Concerns

## 9.1 Ketahanan Data

| Komponen | Perilaku |
|---|---|
| Data gempa | Feed BMKG disatukan per kejadian; item tidak valid tidak dipakai. Gempa aktif 24 jam digabung dengan `earthquake_records`, yang juga dipakai saat data BMKG tidak tersedia |
| Cuaca | Menggabungkan BMKG dan Open-Meteo dengan cadangan antarsumber |
| Permintaan eksternal | Timeout dan retry dapat dikonfigurasi |
| Alert yang berlaku | Dihitung langsung dari BMKG saat tabel `alerts` kosong atau gagal dibaca; bernilai `UNKNOWN` bila tidak ada alert aktif dan data BMKG gagal diambil |
| Status tsunami | Bernilai `UNKNOWN` bila `BMKG_TSUNAMI_STATUS` kosong dan data gempa BMKG gagal diambil |
| Scheduler | Siklus baru dilewati bila siklus sebelumnya belum selesai. Status siklus dicatat di memori; saat scheduler terlambat, gagal, atau tidak aktif, alert yang berlaku dihitung langsung dari BMKG |
| Shutdown | Menghentikan scheduler, menunggu request berjalan, lalu menutup database |

## 9.2 Cache

| Data | Lokasi | Masa Berlaku |
|---|---|---|
| Alert yang berlaku | Memori backend | 60 detik |
| Ringkasan status perangkat | Memori backend | 30 detik |
| Daftar gempa | Memori backend | `EARTHQUAKE_CACHE_TTL_MS`, default 30 detik |
| Kesehatan sistem | Memori backend | 120 detik |
| Respons `/api/public/*` | Service worker | Network first, timeout 5 detik, tanpa batas umur. Respons yang disajikan dari cache diberi header `x-sigap-cached-at` berisi header `Date` respons tersimpan |

## 9.3 Pembaruan Data Frontend

Frontend memakai TanStack Query dengan polling, bukan koneksi real-time (ADR-059). Alert terkini diperbarui setiap `VITE_ALERT_REFETCH_INTERVAL_MS` (default 60 detik). Status tsunami diperbarui setiap 60 detik dan dilayani dari cache backend 60 detik (ADR-063); scheduler dan evaluasi alert membaca status tsunami tanpa cache. Alert terkini dan status tsunami juga diperbarui saat tab kembali aktif, bila data sudah lebih lama dari separuh interval alert (alert) atau 30 detik (tsunami).

| Kondisi | Perilaku |
|---|---|
| Pembaruan gagal setelah data pernah dimuat | Kartu alert, gempa, tsunami, peta gempa, cuaca, dan status perangkat tetap menampilkan data terakhir dengan penanda "Data belum diperbarui" beserta jam terakhir berhasil (WIB), dengan tanggal bila bukan hari ini. Penanda tidak tampil saat perangkat offline karena pemberitahuan offline sudah tampil |
| Server lambat (lebih dari 5 detik) atau tidak terjangkau saat perangkat online | Service worker menyajikan data dari cache. Kartu yang sama menampilkan penanda "Data belum diperbarui" beserta waktu respons tersimpan dibuat server |
| Pembaruan gagal sebelum data pernah dimuat | Kartu menampilkan keadaan galat |
| Respons `429` | Tidak diulang. GET publik ke URL yang sama tidak dikirim sampai waktu `RateLimit-Reset` atau `Retry-After`; bila header tidak terbaca, 60 detik |

Langganan notifikasi warga:

- Bila browser sudah berlangganan, subscription dikirim ulang ke `POST /api/public/notifications/subscribe` setiap halaman dibuka.
- Bila server belum menerima subscription, ajakan notifikasi menampilkan "Notifikasi belum terdaftar di server" dengan tombol "Coba lagi", bukan status aktif.
- Service worker mendaftarkan subscription baru ke server saat layanan push menggantinya (`pushsubscriptionchange`).

## 9.4 Aksesibilitas

Level kesiapsiagaan ditampilkan dengan teks dan ikon, tidak hanya warna. Kartu alert menampilkan waktu pembaruan terakhir.

## 9.5 Kesehatan Layanan

| Endpoint | Fungsi |
|---|---|
| `/api/healthz` | Liveness tanpa akses database |
| `/api/readyz` | Readiness dengan `SELECT 1`, batas 2 detik |
| `/api/public/system-health` | Status data gempa BMKG, prakiraan BMKG dan Open-Meteo, Web Push, SID, database, dan scheduler untuk dashboard admin. Pengecekan jaringan di-cache 120 detik; status scheduler dihitung setiap permintaan. Status SID: `STANDBY` bila belum dikonfigurasi atau belum ada pengiriman, selain itu `ONLINE` atau `OFFLINE` sesuai hasil pengiriman terakhir |

## 9.6 Zona Waktu

| Aspek | Ketentuan |
|---|---|
| Penyimpanan dan API | Waktu disimpan dan dikirim dalam ISO 8601 UTC |
| Waktu lokal BMKG | `local_datetime` adalah WIB tanpa offset; perhitungan waktu memakai `utc_datetime` |
| Label hari dan tanggal di backend | Dihitung dari tanggal kalender WIB, tidak bergantung zona waktu server. Container backend berjalan dalam UTC |
| Tampilan frontend | Seluruh tanggal dan jam diformat dengan `timeZone: "Asia/Jakarta"` melalui `utils/date.ts`, termasuk perbandingan hari ini dan kemarin |
| Pengaman | Aturan lint frontend menolak format tanggal dan jam tanpa `timeZone`; tes backend dijalankan pada beberapa zona waktu |
