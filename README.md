# SIGAP — Sistem Informasi Gawat Darurat & Kesiapsiagaan Bencana Desa Cibenda

Platform monitoring lingkungan dan kesiapsiagaan bencana untuk Desa Cibenda, Kecamatan Parigi, Kabupaten Pangandaran. SIGAP mengolah data resmi **BMKG** (gempa, potensi tsunami, prakiraan cuaca) dan **Open-Meteo** menjadi status kesiapsiagaan yang sederhana bagi warga, dilengkapi peta evakuasi, kontak darurat, panduan kesiapsiagaan, notifikasi web push, serta gateway untuk perangkat indikator IoT di titik strategis desa (kontrol sirine masih dalam pengembangan).

SIGAP adalah platform **monitoring dan peringatan berbasis aturan**, bukan sistem prediksi bencana. Sesuai desain, aktivasi sirine selalu dilakukan oleh operator, tidak pernah otomatis. SIGAP dikembangkan sebagai bagian dari program capstone multi-sistem bersama **SID** dan **Cibenda Mart**, dengan domain, database, dan deployment terpisah.

Dibangun sebagai monorepo npm workspaces: frontend PWA React 19 (TypeScript, Vite) dan backend REST API Express 5 (TypeScript, Prisma 7) di atas PostgreSQL.

---

## Tech Stack

| Layer | Komponen / Teknologi |
|---|---|
| Frontend | React 19 + TypeScript 6 + Vite 8, React Router 7, TanStack Query, Zustand |
| Styling & UI | Tailwind CSS v4 + Lucide React Icons |
| PWA & Notifikasi | vite-plugin-pwa (Workbox) + Web Push (VAPID, `web-push`) |
| Backend | Node.js 24 + Express 5 (TypeScript), validasi Zod, autentikasi JWT + RBAC |
| ORM & Database | Prisma 7 (`@prisma/adapter-pg`) + PostgreSQL 18 |
| Scheduler Peringatan Dini | Polling BMKG di dalam proses backend (default setiap 60 detik), rule-based alert |
| Sumber Data Eksternal | BMKG (gempa, tsunami, prakiraan cuaca) & Open-Meteo (cuaca) |
| Maps | Leaflet + React Leaflet, peta dasar self-host PMTiles dari data OpenStreetMap (`protomaps-leaflet`, ADR-051), citra satelit Esri opsional |
| IoT | Device gateway REST (`register`, `heartbeat`, `status`) dengan header `x-device-token`; firmware Unit Utama ESP32-C3 (PlatformIO) di `firmware/main_device/`; kontrol sirine masih dalam pengembangan |
| Container & Web Server | Docker Compose, Caddy (menyajikan SPA dan meneruskan `/api` ke backend) |

---

## Alokasi Port Server

Stack SIGAP hanya membuka **satu port**, dan hanya di loopback: container `web` di `127.0.0.1:8200`. HTTPS, domain, dan firewall ditangani reverse proxy di server (Nginx/Caddy milik pengelola), yang meneruskan seluruh path (termasuk `/api`) ke port tersebut.

### 1. Port Publik (Firewall / Inbound Server)
Port yang dibuka pada firewall server (dikelola pengelola server, bukan oleh stack SIGAP):

| Port | Protokol | Layanan | Keterangan |
|---|---|---|---|
| 80 | TCP | HTTP | Redirect otomatis ke HTTPS (port 443) |
| 443 | TCP | HTTPS | Pintu masuk Web App (warga & admin), API, dan perangkat IoT |
| 22 | TCP | SSH | Akses remote administration terminal |

### 2. Port Internal Docker (Loopback 127.0.0.1)
Port yang hanya diakses reverse proxy di server dan tidak diekspos ke publik:

| Service Container | Port Host | Port Container | Fungsi |
|---|---|---|---|
| web | 127.0.0.1:8200 | 80 | Caddy: frontend PWA + reverse proxy `/api/*` ke backend |
| backend | - | 3000 | REST API Express + scheduler peringatan dini BMKG |
| db | - | 5432 | PostgreSQL 18 (network internal, tanpa akses internet) |
| migrate | - | - | Job sekali jalan `prisma migrate deploy` sebelum backend start |

Ketentuan:
- Port host diatur lewat `SIGAP_HTTP_BIND` dan `SIGAP_HTTP_PORT` di `deploy/compose.env` (default `8200`). Port harus unik per sistem di server bersama: **hindari 8000, 8080 (CibendaMart) dan 8100 (SID)**.
- Backend butuh akses keluar (HTTPS) ke `api.bmkg.go.id`, `data.bmkg.go.id`, `api.open-meteo.com`, dan layanan push browser (mis. `fcm.googleapis.com`, `updates.push.services.mozilla.com`).
- Backend hanya boleh berjalan **1 replika**: scheduler, rate limiter, dan cache masih in-memory.

---

## Fitur Utama

- **Warga (Publik, tanpa login)**:
  - Status kesiapsiagaan desa (Aman/Waspada/Siaga/Awas) yang diperbarui otomatis dari data BMKG.
  - Peta sebaran gempa BMKG dan info gempa terkini (Pangandaran, Jawa Barat, Indonesia).
  - Status potensi tsunami dan cuaca terkini serta prakiraan cuaca desa.
  - Peta titik evakuasi beserta navigasi rute melalui Google Maps.
  - Kontak darurat dan panduan kesiapsiagaan bencana.
  - Notifikasi gempa via web push, serta dapat dipasang sebagai aplikasi (PWA).
- **Admin & Operator (Dashboard Admin)**:
  - Command center: ringkasan alert, kesiapsiagaan, jumlah pelanggan web push, dan status perangkat IoT.
  - Riwayat alert dan catatan tinjauan (dikonfirmasi, ditindaklanjuti, atau ditolak) yang tidak mengubah level.
  - Kelola kontak darurat, titik evakuasi, dan panduan kesiapsiagaan.
  - Manajemen akun dan role (RBAC `admin`/`operator`).
  - Halaman kontrol sirine & IoT (modul masih dalam pengembangan, menunggu integrasi perangkat keras).
  - Pengaturan sistem dan pemantauan kesehatan layanan.
- **Sistem & Keamanan**:
  - Scheduler peringatan dini di dalam backend, dengan heartbeat opsional untuk monitoring eksternal.
  - Endpoint health untuk orchestrator: `/api/healthz` (liveness) dan `/api/readyz` (readiness DB).
  - Gateway perangkat IoT: registrasi dan heartbeat perangkat (autentikasi `x-device-token`), serta status perangkat untuk dashboard.
  - Rate limiting per IP, CORS whitelist, header keamanan, dan revokasi sesi JWT.
  - Validasi environment saat startup (fail-fast) tanpa membocorkan nilai secret.

---

## Deployment Server (Staging)

Staging berjalan di server organisasi (Akademik Kampus). Deployment dijalankan dengan **Docker Compose** lewat satu script operasional, `deploy/sigap.sh`. Image di-build langsung di server dari git tag rilis. HTTPS ditangani reverse proxy di server.

### Isi Folder `deploy/`

| File | Fungsi |
|---|---|
| `sigap.sh` | Script operasional: deploy per tag + rollback otomatis, migrasi, backup/restore, log, status |
| `compose.reference.yml` | Definisi service `web`, `backend`, `migrate`, `db` |
| `docker/` | `backend.Dockerfile`, `frontend.Dockerfile`, `Caddyfile` |
| `compose.env.example` | Variabel compose: nama proyek, tag awal, bind & port host |
| `sigap.env.example` | Environment runtime aplikasi + kredensial container DB |
| `sigap.external.env.example` | Override koneksi DB bila memakai PostgreSQL di luar container (mode external) |

### Ringkasan Menjalankan Docker
Prasyarat: Docker Engine dengan Docker Compose ≥ 2.20, git, dan curl.

1. Ambil source code pada tag rilis:
   ```bash
   git clone <repo-url> sigap && cd sigap
   git checkout <tag-rilis>
   ```
2. Salin dan isi konfigurasi environment (semua placeholder `<...>` wajib diganti):
   ```bash
   cp deploy/compose.env.example deploy/compose.env
   cp deploy/sigap.env.example deploy/sigap.env
   chmod 600 deploy/compose.env deploy/sigap.env

   openssl rand -hex 32               # untuk JWT_SECRET, CRON_SECRET, DEVICE_SHARED_KEY, password DB
   npx web-push generate-vapid-keys   # untuk VAPID_PUBLIC_KEY & VAPID_PRIVATE_KEY
   ```
   Isi `ALLOWED_ORIGINS=https://<hostname-sigap>`. Tanpa itu, login dan semua request tulis ditolak CORS. Isi juga `SIGAP_MODE` dengan `demo` atau `production` (lihat [Mode Demo dan Production](#mode-demo-dan-production)).
3. Deploy (build image, backup DB, migrasi dengan konfirmasi `ya`, start, lalu smoke test):
   ```bash
   bash deploy/sigap.sh deploy <tag-rilis> --migrate
   ```
4. Seed data awal (sekali, pada database baru; tidak dijalankan otomatis saat deploy). Isinya mengikuti `SIGAP_MODE`: production berisi role, permission, akun admin, dan perangkat; demo menambahkan kontak darurat, titik evakuasi, dan panduan contoh serta data contoh gempa dan alert. Seed hanya membuat data yang belum ada dan tidak menimpa data yang sudah diedit admin. Konfirmasi dengan mengetik nama mode:
   ```bash
   bash deploy/sigap.sh seed
   ```
   - Password admin acak ditampilkan **sekali** di terminal (tidak disimpan di file atau log). Catat, lalu ganti setelah login pertama di `/admin/login`.
   - Opsi lewat environment shell: `SEED_ADMIN_EMAIL` (default `admin@cibenda.desa.id`) dan `SEED_ADMIN_PASSWORD` (8–128 karakter). Akun admin yang sudah ada hanya di-reset bila `SEED_ADMIN_PASSWORD` diisi, untuk memulihkan akses admin.
   - Pada mode production, kontak darurat, titik evakuasi, dan panduan diisi lewat panel admin dengan data terverifikasi. Seed tidak dijalankan ulang setelah data inti diedit lewat panel, karena seed mencocokkan data berdasarkan nama.
5. Cek status dan kesehatan:
   ```bash
   bash deploy/sigap.sh status
   bash deploy/sigap.sh smoke
   ```

### Perintah `sigap.sh`

| Perintah | Fungsi |
|---|---|
| `deploy <tag> [--migrate] [--no-build]` | Build dan jalankan tag baru; otomatis kembali ke tag sebelumnya bila smoke test gagal. Deploy ulang tag yang sedang berjalan menyimpan image lama sebagai `<tag>-sebelum` dan kembali ke image itu bila smoke test gagal |
| `up [--db local\|external]` | Jalankan stack dengan tag aktif (ditolak bila ada migrasi pending) |
| `down` / `restart [service]` | Hentikan (volume data tetap) / restart stack |
| `logs [service]` / `status` | Ikuti log / lihat tag aktif, status container, dan riwayat deploy |
| `migrate` | Backup DB, tampilkan migrasi pending, konfirmasi, lalu jalankan |
| `seed` | Isi data awal yang belum ada sesuai `SIGAP_MODE` (konfirmasi: ketik nama mode); opsi `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` |
| `health` / `smoke` | Cek `/api/healthz` dan `/api/readyz` / smoke test endpoint publik dan halaman SPA |
| `backup [label]` / `restore <file.dump>` | `pg_dump` ke `deploy/backups/` (+ checksum) / restore dengan verifikasi checksum |
| `clear-history` | Kosongkan riwayat alert dan log notifikasi serta perangkat lama `ESP32-01`, misalnya sebelum launch (dengan konfirmasi; backend dan web di-restart lalu smoke test) |
| `shell <service>` / `reset` | Shell ke container / hapus stack beserta volume DB (dengan konfirmasi; ditolak di mode production) |
| `set-mode demo\|production` | Ganti mode terkunci folder ini setelah `SIGAP_MODE` di `sigap.env` diubah (dengan konfirmasi; database tidak diubah) |

Bantuan lengkap: `bash deploy/sigap.sh help`.

### Mode Demo dan Production

Satu tag rilis dapat dijalankan sebagai dua stack terpisah, masing-masing dari folder repositori sendiri (ADR-055). Modenya diatur deployer lewat `SIGAP_MODE` di `deploy/sigap.env`; aplikasi tidak membaca variabel ini.

| | Demo | Production |
|---|---|---|
| Kegunaan | Presentasi, pelatihan petugas, uji coba | Warga dan perangkat desa |
| Seed | Data inti desa contoh, data contoh gempa dan alert | Role, permission, admin, perangkat; data inti desa lewat panel admin |
| Integrasi SID | Wajib mati (`SID_INTEGRATION_ENABLED=false`) | Sesuai konfigurasi |
| `reset` | Diizinkan dengan konfirmasi | Ditolak |
| `clear-history` | Konfirmasi `kosongkan` | Konfirmasi `kosongkan` dan `production` |
| Simulasi notifikasi | Boleh diaktifkan (`NOTIFICATION_SIMULATION_ENABLED=true`) | Ditolak bila diaktifkan |

- Mode dikunci per folder pada perintah `sigap.sh` pertama (`deploy/.state/mode`). Bila `SIGAP_MODE` kemudian berbeda, semua perintah ditolak sampai `set-mode` dijalankan.
- Dua stack di satu server memakai `SIGAP_PROJECT` dan `SIGAP_HTTP_PORT` berbeda di `compose.env`, sehingga container, volume, dan database terpisah.
- Setiap stack wajib memakai `JWT_SECRET`, `CRON_SECRET`, `DEVICE_SHARED_KEY`, dan kunci VAPID sendiri, agar sesi, token perangkat, dan langganan notifikasi tidak tercampur.
- Server yang sudah berjalan sebelum mode ini ada cukup menambahkan `SIGAP_MODE` ke `sigap.env`; perintah `sigap.sh` berikutnya mengunci foldernya tanpa mengubah database.

### Memperbarui Peta Dasar

Peta dasar (PMTiles dari data OpenStreetMap) diperbarui beberapa bulan sekali, atau setelah data OSM di sekitar desa dilengkapi:

1. Bangun file dari build harian Protomaps (CLI `pmtiles` dari github.com/protomaps/go-pmtiles):
   ```bash
   bash scripts/maps/build-basemap.sh <YYYYMMDD>
   ```
   Build harian lama dihapus dari server Protomaps; gunakan tanggal beberapa hari terakhir.
2. Hapus file `.pmtiles` versi lama di `apps/frontend/public/maps/`, lalu pastikan file baru cocok dengan manifest:
   ```bash
   node scripts/maps/verify-basemap.mjs
   ```
3. Commit file `.pmtiles` baru dan `manifest.json` lewat pull request. Image web berikutnya memakai versi baru, dan cache peta versi lama di browser warga dihapus otomatis.

### Contoh Reverse Proxy (Nginx di Server)
```nginx
server {
    listen 443 ssl;
    server_name <hostname-sigap>;
    # ssl_certificate / ssl_certificate_key: sertifikat Let's Encrypt (Certbot)

    location / {
        proxy_pass http://127.0.0.1:8200;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```
Header `X-Forwarded-For` wajib diteruskan agar rate limit per IP bekerja per pengguna. Nilai `TRUST_PROXY` bawaan di `sigap.env.example` sudah sesuai untuk proxy ber-IP privat seperti ini.

---

## Menjalankan di Lokal (Development)

Untuk menjalankan project di lingkungan pengembangan lokal tanpa Docker.

### Prasyarat
- Node.js 24 & npm
- PostgreSQL (disarankan versi 18)

### Langkah Cepat
1. Clone repositori, lalu siapkan file environment **sebelum** instalasi (`npm ci` menjalankan `prisma generate`, yang membutuhkan `DATABASE_URL` dan `DIRECT_URL`):
   ```bash
   cp apps/backend/.env.example apps/backend/.env
   ```
   Isi minimal `DATABASE_URL`, `DIRECT_URL` (boleh sama dengan `DATABASE_URL`), `JWT_SECRET` (≥ 32 karakter), dan `CRON_SECRET`. Tambahkan `ENABLE_LOCAL_SCHEDULER=true` bila ingin scheduler BMKG ikut berjalan.

   Buat `apps/frontend/.env.local`:
   ```bash
   VITE_API_BASE_URL=http://localhost:3000/api
   # Opsional: mode satelit pada peta (API key ArcGIS yang referrer-nya mengizinkan localhost)
   # VITE_ESRI_API_KEY=
   ```
2. Install dependensi semua workspace dari root (file peta dasar sudah ada di repo):
   ```bash
   npm ci
   ```
3. Jalankan migrasi database dan seed data awal. Tanpa `SIGAP_MODE`, seed lokal memakai mode demo (role, permission, akun admin placeholder, data inti desa contoh, dan data contoh gempa dan alert); `SIGAP_MODE=production` hanya mengisi role, permission, admin, dan perangkat:
   ```bash
   cd apps/backend
   npx prisma migrate deploy
   npm run seed
   cd ../..
   ```
   Kredensial admin placeholder ditampilkan di output seed. Segera ganti di luar lingkungan lokal. Opsi `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, dan `SIGAP_MODE` juga berlaku di sini.
4. Jalankan layanan development (terminal terpisah):
   - Backend: `npm run dev --workspace=apps/backend` (Port 3000)
   - Frontend: `npm run dev --workspace=apps/frontend` (Port 5173, dapat diganti lewat `PORT`)
   - Preview build production: `npm run build --workspace=apps/frontend`, lalu `npm run preview --workspace=apps/frontend` (Port 4380, dapat diganti lewat `PREVIEW_PORT`). Request `/api` diteruskan ke backend `http://localhost:3000`, dapat diganti lewat `PREVIEW_API_TARGET`, sehingga backend harus berjalan lebih dulu.

Perintah lain: `npm run lint --workspace=<apps/frontend|apps/backend>`, `npm run typecheck --workspace=apps/backend`, `npm run build --workspace=<apps/frontend|apps/backend>`, `npm test --workspace=apps/backend`, `npm run check:api-spec --workspace=apps/backend`, `node scripts/check-doc-links.mjs`.

---

## Dokumentasi Terkait

- [`docs/README.md`](./docs/README.md) — jenis dokumen dan urutan acuan
- [`docs/PRD.md`](./docs/PRD.md) — Product Requirement Document
- [`docs/Rules_Alerts.md`](./docs/Rules_Alerts.md) — aturan level dan notifikasi
- [`docs/architecture/`](./docs/architecture/) — dokumen arsitektur (termasuk [arsitektur IoT](./docs/architecture/05_iot_architecture.md) dan [deployment view](./docs/architecture/08_deployment_view.md))
- [`docs/api_spec/`](./docs/api_spec/) — spesifikasi API (OpenAPI)
- [`docs/iot-connection.md`](./docs/iot-connection.md) — panduan firmware Unit Utama
- [`docs/architecture_data_and_schema/`](./docs/architecture_data_and_schema/) — data dictionary dan skema
