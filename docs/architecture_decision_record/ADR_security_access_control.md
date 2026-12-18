# Architecture Decision Record - Keamanan & Kontrol Akses

| | |
|---|---|
| **Document Type** | Architecture Decision Record (ADR) |
| **Domain** | Security & Access Control |
| **Status** | Approved |
| **Version** | 1.0 |
| **Date** | 20 July 2026 |
| **Author** | Tech Lead, SIGAP |
| **Applies To** | `docs/api_spec/`, `docs/architecture_data_and_schema/`, `apps/backend/src/middleware/` |

---

## ADR-005: Kategorisasi Akses Dua Tingkat (Public/Protected)

### Latar Belakang Keputusan
SIGAP melayani dua kelompok pengguna dengan kebutuhan akses berbeda: warga desa yang mengonsumsi informasi tanpa login, dan admin/operator yang memerlukan otentikasi untuk mengelola konten dan memvalidasi alert. Setiap endpoint API perlu diklasifikasikan sebelum implementasi backend dimulai.

### Alternatif yang Dipertimbangkan
1. Kategorisasi granular berbasis sensitivitas data per endpoint (lebih dari dua tingkat).
2. Kategorisasi biner berdasarkan kebutuhan token: Public (tanpa token) dan Protected (wajib token valid).

### Keputusan yang Dipilih
Opsi 2 - dua kategori: **Public** dan **Protected**, dengan prefix URL eksplisit (`/api/public/*`, `/api/protected/*`) yang mencerminkan kategori langsung dari path.

### Alasan Pemilihan
- Model dua kategori cukup untuk kebutuhan SIGAP saat ini dan lebih sederhana diimplementasikan serta diaudit dibanding model granular yang belum tentu diperlukan pada skala sistem ini.
- Penentuan hak akses granular di dalam kategori Protected didelegasikan ke lapisan RBAC (ADR-006), bukan ke kategorisasi route itu sendiri - memisahkan concern "butuh token atau tidak" dari "punya izin spesifik apa".

### Dampak Terhadap Sistem
- Middleware otentikasi cukup memeriksa prefix path untuk menentukan apakah validasi token diperlukan, sebelum masuk ke pemeriksaan permission granular.
- Penambahan endpoint baru mewajibkan keputusan eksplisit di titik pembuatan: masuk `/public/` atau `/protected/` - tidak ada kategori default implisit.

---

## ADR-006: RBAC Penuh Menggantikan Kolom Role Tunggal

### Latar Belakang Keputusan
Rancangan awal `users` menggunakan satu kolom `role` (VARCHAR) dengan nilai tunggal per pengguna. Permission matrix admin pada PRD masih berstatus belum final saat skema pertama kali dirancang, sehingga struktur otorisasi granular sempat ditunda.

### Alternatif yang Dipertimbangkan
1. Mempertahankan kolom `role` tunggal, menunda granularitas hingga permission matrix final divalidasi ke mitra desa.
2. Membangun struktur RBAC penuh (`roles`, `permissions`, `role_permissions`, `user_roles`) sejak awal, terlepas dari kapan personel per role ditentukan.

### Keputusan yang Dipilih
Opsi 2 - struktur RBAC penuh dibangun sekarang sebagai fondasi arsitektur final, bukan sebagai solusi sementara.

### Alasan Pemilihan
- Migrasi dari kolom `role` tunggal ke struktur RBAC penuh setelah sistem berjalan (data pengguna sudah ada, kode aplikasi sudah bergantung pada struktur lama) jauh lebih mahal dibanding membangunnya di awal.
- Struktur arsitektur (skema tabel) tidak bergantung pada kapan keputusan personel-per-role diambil - keduanya adalah keputusan yang independen. Menunda struktur arsitektur karena menunggu keputusan personel adalah kekeliruan kategori.
- Selaras dengan prinsip standardisasi lintas sistem program (auth pattern wajib seragam dan future-ready).

### Dampak Terhadap Sistem
- Empat tabel baru ditambahkan ke skema (`roles`, `permissions`, `role_permissions`, `user_roles`), menggantikan kolom `users.role`.
- Setiap endpoint Protected pada spesifikasi API memerlukan pemetaan eksplisit ke kode permission (mis. `content.manage`, `alert.validate`), bukan sekadar pengecekan "sudah login atau belum".
- Penentuan **personel** yang memegang role tertentu tetap merupakan kebijakan operasional mitra desa, di luar cakupan keputusan arsitektur ini.

---

## ADR-007: Seed Role Default - Admin dan Operator

### Latar Belakang Keputusan
Struktur RBAC (ADR-006) memerlukan data awal (seed) agar sistem dapat digunakan sejak deployment pertama, tanpa menunggu proses administrasi permission yang terpisah.

### Alternatif yang Dipertimbangkan
1. Tidak menyediakan seed role sama sekali - role dan permission dikonfigurasi manual pasca-deployment.
2. Menyediakan seed dua role dasar yang mencerminkan pembagian kerja tim yang sudah teridentifikasi: admin (pengelolaan konten) dan operator (verifikasi level dan sirine).

### Keputusan yang Dipilih
Opsi 2 - dua role default dengan permission yang telah dipetakan:
- **admin**: `content.manage`, `alert.validate`, `device.view`, `device.manage`, `siren.view`, `user.manage`
- **operator**: `alert.validate`, `device.view`, `siren.view`, `siren.trigger`

### Alasan Pemilihan
- Mencerminkan pembagian kerja yang telah diidentifikasi pada tim SIGAP (peran administratif vs peran lapangan/operasional), sehingga sistem langsung dapat dipakai tanpa konfigurasi tambahan di awal.
- Struktur permission granular (bukan role monolitik) memungkinkan penambahan role baru di kemudian hari tanpa mengubah skema, cukup menambah baris data.

### Dampak Terhadap Sistem
- `006_rbac.sql` menyertakan `INSERT` seed data sebagai bagian dari skema, bukan hanya struktur tabel kosong.
- Permission `siren.trigger` disertakan sebagai permission *reserved* pada role operator meski endpoint yang mengonsumsinya (`trigger-siren` untuk jalur remote) belum sepenuhnya aktif - menghindari migrasi permission tambahan ketika jalur remote direalisasikan.

---

## ADR-008: Algoritma Rate Limiting - Token Bucket

### Latar Belakang Keputusan
Route Public dapat diakses tanpa otentikasi, sehingga rentan terhadap penyalahgunaan (scraping massal, permintaan berlebihan ke endpoint yang memicu biaya eksternal seperti AI Summary). Algoritma pembatasan laju permintaan perlu ditentukan sebelum middleware diimplementasikan.

### Alternatif yang Dipertimbangkan
1. **Fixed Window Counter** - sederhana, overhead rendah, namun rawan burst di batas window.
2. **Sliding Window** - lebih akurat, namun lebih berat secara komputasi.
3. **Token Bucket** - mengizinkan burst wajar dalam batas tertentu, tetap membatasi penggunaan berkelanjutan.
4. **Leaky Bucket** - laju keluaran tetap, dapat menambah latency akibat antrian.

### Keputusan yang Dipilih
Token Bucket.

### Alasan Pemilihan
- Pola pemakaian dashboard SIGAP secara wajar melibatkan beberapa panggilan endpoint hampir bersamaan saat halaman pertama kali dimuat (burst alami) - Token Bucket mengakomodasi pola ini tanpa memerlukan pelonggaran limit secara keseluruhan.
- Dibanding Fixed Window, Token Bucket tidak memiliki celah burst di batas window yang dapat dieksploitasi untuk melampaui limit yang dimaksud.

### Dampak Terhadap Sistem
- Implementasi middleware memerlukan dua parameter per endpoint (ukuran bucket dan laju pengisian ulang), bukan satu angka tunggal seperti Fixed Window - sedikit menambah kompleksitas konfigurasi, namun ditanggung pada lapisan middleware, tidak memengaruhi desain API.

---

## ADR-009: Rate Limiting Diterapkan pada Dua Lapis

### Latar Belakang Keputusan
Rate limiting yang hanya diterapkan pada satu lapis (aplikasi saja) berarti seluruh trafik - termasuk trafik berlebihan atau serangan skala besar - tetap harus diproses hingga mencapai kode aplikasi sebelum ditolak.

### Alternatif yang Dipertimbangkan
1. Rate limiting hanya di lapisan aplikasi (middleware).
2. Rate limiting berlapis: aplikasi dan infrastruktur/reverse proxy.
3. Menambahkan lapisan ketiga (API Gateway/CDN) sejak awal.

### Keputusan yang Dipilih
Opsi 2 - dua lapis: middleware aplikasi sebagai kontrol granular per endpoint, dan reverse proxy sebagai lapisan pertahanan kedua sebelum trafik mencapai aplikasi.

### Alasan Pemilihan
- Middleware aplikasi tidak dapat mencegah beban trafik mencapai proses aplikasi itu sendiri - pada volume serangan yang cukup besar, ini dapat membebani resource server meski setiap request akhirnya ditolak.
- Opsi 3 (API Gateway/CDN) dianggap berada di luar skala kebutuhan dan kapasitas anggaran proyek saat ini - dicatat sebagai opsi masa depan, bukan kebutuhan sekarang.

### Dampak Terhadap Sistem
- Konfigurasi rate limiting perlu dilakukan di dua tempat terpisah (kode aplikasi dan konfigurasi reverse proxy/DevOps), menambah satu titik koordinasi antara Tech Lead dan DevOps Coordinator.

---

## ADR-010: Batas Rate Limit per Endpoint

### Latar Belakang Keputusan
Setelah algoritma (ADR-008) dan strategi layering (ADR-009) ditentukan, diperlukan angka konkret sebagai titik mulai implementasi.

### Alternatif yang Dipertimbangkan
Angka rate limit idealnya ditentukan dari data trafik nyata, yang belum tersedia pada tahap ini. Alternatif yang dipertimbangkan adalah antara menunda seluruh implementasi rate limiting hingga data tersedia, atau menetapkan angka awal yang masuk akal sebagai baseline yang dapat direvisi.

### Keputusan yang Dipilih
Baseline awal ditetapkan per kategori endpoint:

| Endpoint | Limit | Alasan |
|---|---|---|
| `POST /api/public/auth/login` | 5 request / 15 menit / IP | Mencegah brute-force kredensial admin |
| `GET /api/public/*` (data umum) | 100 request / menit / IP | Mengakomodasi pemakaian dashboard wajar |
| `GET /api/public/ai-summary` | 20 request / menit / IP | Setiap request memicu panggilan berbayar ke AI API eksternal |

### Alasan Pemilihan
- Menunda seluruh implementasi hingga data trafik nyata tersedia berarti sistem berjalan tanpa proteksi sama sekali pada periode awal yang justru paling rentan (belum ada pola trafik yang dikenali sebagai "normal").
- Endpoint login diberi limit paling ketat karena merupakan target paling umum untuk serangan brute-force. Endpoint AI Summary diberi limit lebih ketat dibanding endpoint data umum karena setiap pemanggilannya membawa konsekuensi biaya langsung ke pihak ketiga.

### Dampak Terhadap Sistem
- Angka-angka ini bersifat baseline, bukan keputusan permanen - perlu ditinjau ulang setelah tersedia data trafik dari penggunaan awal.
- Tidak ada perubahan pada kontrak API (`openapi.yaml`) akibat keputusan ini - rate limiting beroperasi di lapisan middleware/infrastruktur, transparan terhadap skema request/response.

---

## ADR-026: Revisi Permission Operator - Menambahkan `content.manage`

### Latar Belakang Keputusan
ADR-007 menetapkan operator hanya memegang `alert.validate`, `device.view`, `siren.view`, `siren.trigger` - tidak termasuk `content.manage`. Pada penyusunan ulang FS-03/FS-04/FS-05 (Tahap 2), ditetapkan bahwa operator turut bertanggung jawab mengelola kontak darurat, titik/jalur evakuasi, dan panduan kesiapsiagaan - bukan hanya admin.

### Keputusan yang Dipilih
`content.manage` ditambahkan ke role `operator`, menyusul (bukan menggantikan) permission yang sudah ada di ADR-007.

### Alasan Pemilihan
Pembagian kerja lapangan operator ternyata mencakup pembaruan konten kesiapsiagaan langsung (mis. update kontak darurat pasca-insiden), bukan hanya verifikasi status - keputusan ADR-007 sebelumnya terlalu sempit terhadap kebutuhan operasional nyata yang baru teridentifikasi.

### Dampak Terhadap Sistem
- Seed data di `006_rbac.sql`/`DD_rbac.md` diperbarui untuk menyertakan `content.manage` pada baris `role_permissions` milik operator.
- ADR-007 tetap dipertahankan apa adanya sebagai catatan historis keputusan awal - tidak diedit ulang. Perubahan didokumentasikan di sini (ADR-016) mengikuti prinsip immutable decision record.

---

## ADR-039: Rate Limiting Sesuai Implementasi

### Latar Belakang Keputusan
ADR-008, ADR-009, dan ADR-010 menetapkan Token Bucket, dua lapis pembatasan, dan batas 5 per 15 menit untuk login serta 100 per menit untuk data publik. Implementasi memakai `express-rate-limit` pada lapisan aplikasi dengan batas berbeda, ditambah lockout per akun. Batas 100 per menit dinilai terlalu ketat karena satu kali muat dashboard memanggil sekitar 9 endpoint dan warga dapat berbagi satu IP publik saat kondisi darurat.

### Alternatif yang Dipertimbangkan
1. Mengubah implementasi mengikuti ADR-008 sampai ADR-010.
2. Menetapkan implementasi yang berjalan sebagai keputusan.

### Keputusan yang Dipilih
Opsi 2: `express-rate-limit` pada lapisan aplikasi dengan batas umum 300 per menit per IP, login 15 percobaan gagal per 15 menit per IP, kesehatan sistem 60 per menit per IP, dan lockout akun 15 menit setelah 5 kali gagal. Pembatasan pada reverse proxy mengikuti kebijakan pengelola server.

### Alasan Pemilihan
Implementasi yang berjalan mengakomodasi pola pemakaian dashboard, dan lockout per akun menutup percobaan yang memutar IP. Pendekatan ini konsisten dengan ADR-013 dan ADR-027.

### Dampak Terhadap Sistem
- Penyimpanan penghitung berada di memori proses, sehingga backend berjalan satu replika.
- ADR-008, ADR-009, dan ADR-010 digantikan oleh keputusan ini dan tetap dipertahankan sebagai catatan historis.

---

## ADR-048: Batas Baca Publik Terpisah untuk Akses Bersamaan dari Satu IP

### Latar Belakang Keputusan
ADR-039 menetapkan satu batas umum 300 request per menit per IP untuk seluruh `/api/public` dan `/api/protected`. Dashboard warga melakukan polling sekitar 7 request per menit dan sekitar 12 request saat pertama dibuka. Operator seluler memakai CGNAT dan warga dapat berbagi Wi-Fi desa, sehingga sekitar 40 warga di belakang satu IP publik sudah mencapai batas. Saat kejadian bencana, ketika banyak warga membuka dashboard bersamaan, sebagian warga menerima `429` dan kartu dashboard kehilangan data terakhir.

### Alternatif yang Dipertimbangkan
1. Menaikkan batas umum untuk seluruh endpoint.
2. Batas terpisah untuk GET publik yang dilayani dari cache backend, batas umum dan login tetap.
3. Cache respons publik di reverse proxy.
4. Endpoint gabungan dashboard yang mengurangi jumlah request per warga.

### Keputusan yang Dipilih
Opsi 2. GET `/alerts`, `/alerts/current`, `/earthquakes` beserta subpath-nya, `/tsunami`, `/tsunamis`, dan `/device/status` memakai limiter baca publik 3.000 request per menit per IP, dihitung dari target 250 warga di belakang satu IP publik dengan sekitar 12 request per warga per menit. Request publik lain dan `/api/protected` tetap memakai batas umum 300 per menit dengan satu penghitung bersama; login, kesehatan sistem, dan lockout akun tidak berubah. Request baca publik ter-cache tidak dihitung oleh batas umum. Frontend tetap menampilkan data terakhir dengan penanda saat pembaruan gagal, tidak mengulang request yang dibalas `429`, dan menunda GET publik ke URL yang sama sampai batas direset.

### Alasan Pemilihan
Endpoint yang dipisahkan dilayani dari cache backend, sehingga batas yang lebih longgar tidak menambah beban per request secara sebanding. Endpoint yang belum ter-cache (cuaca, riwayat alert, titik evakuasi, kontak, panduan) tetap dibatasi ketat agar lonjakan tidak diteruskan ke BMKG, Open-Meteo, dan database. Opsi 1 melonggarkan endpoint tulis dan Protected. Opsi 3 memerlukan modul cache yang tidak tersedia pada Caddy bawaan, dan service worker sudah memakai network first. Opsi 4 bergantung pada snapshot yang dibangun scheduler dan dikerjakan bersama sinkronisasi data dashboard.

### Dampak Terhadap Sistem
- `rateLimit.middleware.ts` memiliki `publicReadRateLimiter` dan `publicRateLimiter`; mount `/api/public` dan alias `/api` memakai `publicRateLimiter`.
- Penyimpanan penghitung tetap di memori proses; backend tetap satu replika.
- Ketepatan batas per IP bergantung pada `TRUST_PROXY` yang sesuai topologi proxy.
- ADR-039 tetap berlaku untuk batas umum, login, kesehatan sistem, dan lockout akun.

---

## ADR-050: Batas Subscribe Notifikasi dan Pembatasan Dispatch Web Push

### Latar Belakang Keputusan
`POST /notifications/subscribe` bersifat publik dan hanya dibatasi limiter umum 300 request per menit per IP. Endpoint palsu pada host push gateway yang diizinkan lolos validasi, dan hanya subscription yang dibalas 404 atau 410 yang dihapus. Satu IP dapat menambah sekitar 432.000 baris per hari, sementara setiap baris ikut dikirimi push saat dispatch. Dispatch mengirim ke seluruh subscription sekaligus tanpa batas konkurensi dan tanpa batas waktu, sehingga subscription palsu memperlambat pengiriman ke warga tepat saat kejadian bencana. Subscribe dipanggil sekali per perangkat saat warga mengaktifkan notifikasi, dan banyak warga dapat berbagi satu IP publik (ADR-048).

### Alternatif yang Dipertimbangkan
1. Tanpa limiter khusus; hanya validasi kunci dan pembersihan subscription yang ditolak.
2. Limiter khusus per menit yang ketat, mis. 20 atau 60 request per menit per IP.
3. Limiter khusus berdasarkan jumlah perangkat sah di belakang satu IP: 300 request per 15 menit per IP.
4. Batas jumlah total subscription.

### Keputusan yang Dipilih
Opsi 3, ditambah:
- Validasi kunci Web Push: `p256dh` 65 byte dan `auth` 16 byte dalam base64url.
- Subscription yang dibalas 400 atau 403 dihapus bila ada pengiriman lain yang berhasil pada dispatch yang sama; 404 dan 410 tetap selalu dihapus.
- Dispatch paling banyak 50 pengiriman bersamaan dengan batas waktu 10 detik per pengiriman.

Limiter berlaku untuk subscribe dan unsubscribe dengan satu penghitung, dan tidak membatasi pengiriman push.

### Alasan Pemilihan
- 300 per 15 menit menampung 250 warga di belakang satu IP yang mengaktifkan notifikasi bersamaan (target ADR-048), dan menurunkan pertumbuhan subscription palsu dari sekitar 432.000 menjadi sekitar 28.800 baris per hari per IP.
- Opsi 1 tetap membiarkan pertumbuhan baris yang cepat di antara dua dispatch. Opsi 2 dapat menolak warga di belakang CGNAT saat mengaktifkan notifikasi bersamaan. Opsi 4 menolak warga sah setelah batas tercapai, termasuk saat kejadian bencana.
- Syarat ada pengiriman berhasil mencegah seluruh subscription terhapus bila request SIGAP sendiri yang salah.
- Batas konkurensi dan waktu menjaga siklus scheduler tidak tertahan oleh endpoint yang lambat.

### Dampak Terhadap Sistem
- `rateLimit.middleware.ts` memiliki `subscriptionRateLimiter`; request subscribe dan unsubscribe juga tetap dihitung limiter umum.
- Penghitung tersimpan di memori proses; backend tetap satu replika.
- Subscription palsu yang lolos validasi bertahan sampai dispatch berikutnya.

## ADR-064: Content-Security-Policy SPA Dimulai dengan Mode Report-Only

### Latar Belakang Keputusan
Caddy menyajikan SPA dengan `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, dan `Permissions-Policy`, tetapi tanpa Content-Security-Policy. Frontend tidak memakai `innerHTML`, `dangerouslySetInnerHTML`, atau `eval`, sehingga belum ada jalur XSS yang diketahui. Token admin tersimpan di `localStorage`, sehingga XSS yang muncul kemudian dapat membaca token tersebut. Policy yang terlalu ketat dapat memutus peta, gambar BMKG, service worker, atau script peringatan browser lama (ADR-057) di production.

### Alternatif yang Dipertimbangkan
1. Tanpa CSP; mengandalkan tidak adanya sink XSS di kode.
2. CSP langsung diberlakukan (`Content-Security-Policy`).
3. CSP mode Report-Only lebih dulu, lalu diberlakukan pada perubahan terpisah.

### Keputusan yang Dipilih
Opsi 3. Caddy mengirim `Content-Security-Policy-Report-Only` untuk SPA dengan policy:

| Directive | Nilai |
|---|---|
| `default-src` | `'self'` |
| `script-src` | `'self'` dan hash sha256 script peringatan browser lama di `index.html` |
| `style-src` | `'self' 'unsafe-inline'` |
| `img-src` | `'self' data: https://data.bmkg.go.id https://ibasemaps-api.arcgis.com` |
| `font-src` | `'self' data:` |
| `connect-src` | `'self' https://data.bmkg.go.id https://ibasemaps-api.arcgis.com` |
| `worker-src` | `'self'` (service worker) |
| `manifest-src` | `'self'` |
| `object-src` | `'none'` |
| `base-uri`, `form-action` | `'self'` |
| `frame-ancestors` | `'none'` |

Zod di frontend dijalankan dengan `z.config({ jitless: true })` agar tidak mencoba `Function("")`, yang dilarang tanpa `'unsafe-eval'`.

Policy tidak memakai `report-uri` atau `report-to`; pelanggaran terlihat di console browser.

### Alasan Pemilihan
- Opsi 1 tidak memberi lapisan pertahanan bila XSS muncul di kemudian hari.
- Opsi 2 berisiko memutus fitur yang tidak tercakup uji lokal, misalnya lapisan peta atau gambar dari origin lain di production.
- Opsi 3 memperlihatkan pelanggaran di lingkungan nyata tanpa mengubah perilaku halaman.
- Uji build production dengan policy diberlakukan pada halaman publik dan login admin tidak menghasilkan pelanggaran. Tanpa `'unsafe-inline'` pada `style-src`, style inline yang dipasang bundle frontend diblokir.

### Dampak Terhadap Sistem
- `deploy/docker/Caddyfile` memiliki header `Content-Security-Policy-Report-Only` pada blok SPA. Respons `/api/*` tetap memakai header dari helmet.
- `apps/frontend/src/config/zod.ts` diimpor pertama di `main.tsx`.
- Hash pada `script-src` harus dihitung ulang setiap kali isi script inline di `apps/frontend/index.html` berubah: `printf '%s' "<isi script>" | openssl dgst -sha256 -binary | base64`.
- Origin baru untuk gambar, data, atau peta harus ditambahkan ke policy.
- Memberlakukan policy (mengganti nama header menjadi `Content-Security-Policy`) dilakukan pada perubahan terpisah setelah console production bebas pelanggaran.
