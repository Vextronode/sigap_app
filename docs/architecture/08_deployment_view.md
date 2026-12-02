# 8. Deployment View

## 8.1 Topologi

Staging berjalan di server organisasi (Akademik Kampus) sebagai stack Docker Compose (ADR-038). HTTPS dan domain ditangani reverse proxy milik pengelola server, yang meneruskan seluruh path ke `127.0.0.1:8200`.

```mermaid
flowchart TB
    Browser[Browser Warga/Admin]
    UU[Unit Utama]
    Proxy[Reverse Proxy Server
    HTTPS]

    subgraph Stack[Docker Compose SIGAP]
        Web[web - Caddy
        SPA + proxy /api]
        BE[backend - Express
        scheduler di dalam proses]
        Migrate[migrate
        prisma migrate deploy]
        DB[(db - PostgreSQL 18)]
    end

    Ext[BMKG, Open-Meteo, layanan push]

    Browser --> Proxy
    UU --> Proxy
    Proxy -->|127.0.0.1:8200| Web
    Web -->|/api| BE
    BE --> DB
    Migrate --> DB
    BE --> Ext
```

## 8.2 Layanan

| Service | Port | Jaringan | Fungsi |
|---|---|---|---|
| `web` | `127.0.0.1:8200` ke 80 | `egress` | Menyajikan SPA dan meneruskan `/api` |
| `backend` | 3000 (internal) | `internal`, `egress` | REST API dan scheduler |
| `db` | 5432 (internal) | `internal` | PostgreSQL 18 |
| `migrate` | - | `internal`, `egress` | Menjalankan migrasi lalu berhenti |

Backend berjalan satu replika.

## 8.3 Operasional

Seluruh operasi dijalankan lewat `deploy/sigap.sh`: deploy per tag dengan rollback otomatis bila smoke test gagal, migrasi, seed, backup dan restore, pengosongan riwayat alert dan log notifikasi, log, serta status. Rincian perintah berada di `README.md`. `simulate:alert` ditolak saat `NODE_ENV=production`.

Setiap folder deploy berjalan dalam mode `demo` atau `production` sesuai `SIGAP_MODE` di `sigap.env` (ADR-055). Mode dikunci per folder di `deploy/.state/mode`, menentukan isi seed, mewajibkan integrasi SID mati pada demo, serta menolak `reset` dan simulasi notifikasi pada production. Aplikasi tidak membaca mode ini.

Status scheduler terlihat di dashboard admin dan `/api/public/system-health`. `SCHEDULER_HEARTBEAT_URL` hanya dipanggil setelah siklus sukses, sehingga monitoring eksternal mendeteksi scheduler yang berhenti maupun gagal menyimpan alert. Backend production yang menjalankan scheduler tanpa variabel ini mencetak peringatan saat start.

## 8.4 Alur Rilis

| Branch | Fungsi |
|---|---|
| `dev` | Integrasi pengembangan |
| `release/<versi>` | Dibuat `scripts/release.sh` dari isi `dev` tanpa path pada `.release-exclude` |
| `main` | Isi rilis; versi ditandai dengan tag |

Image di-build di server dari tag rilis. File peta dasar ikut di repositori (bagian 7.4), sehingga build image web tidak mengunduh apa pun dari luar.

## 8.5 Migrasi Database

Skema dikelola Prisma Migrate di `apps/backend/prisma/migrations/`. `deploy/sigap.sh` mencadangkan database sebelum migrasi pada mode database lokal.

## 8.6 Environment Variables

Daftar lengkap berada di `apps/backend/.env.example` dan `deploy/sigap.env.example`. CI memeriksa kedua daftar tetap sinkron.

| Variabel | Fungsi | Wajib |
|---|---|---|
| `DATABASE_URL`, `DIRECT_URL` | Koneksi PostgreSQL | `DATABASE_URL` selalu |
| `JWT_SECRET` | Penandatanganan token, minimal 32 karakter | Selalu |
| `CRON_SECRET` | Proteksi pemicu scheduler | Selalu |
| `JWT_ISSUER`, `JWT_AUDIENCE` | Klaim token | Production |
| `DEVICE_SHARED_KEY` | Autentikasi perangkat | Production |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web Push | Production |
| `ALLOWED_ORIGINS` | Whitelist CORS | Production |
| `TRUST_PROXY` | Hop proxy yang dipercaya | Sesuai topologi |
| `ENABLE_LOCAL_SCHEDULER` | Mengaktifkan scheduler | Staging: `true` |
| `SIGAP_MODE` | Mode deploy `demo` atau `production`; dibaca `sigap.sh` dan seed | Deploy lewat `sigap.sh` |
| `NOTIFICATION_SIMULATION_ENABLED` | Mengaktifkan simulasi notifikasi di dashboard admin; ditolak `sigap.sh` pada mode production | Opsional |
| `SCHEDULER_HEARTBEAT_URL` | Heartbeat ke monitoring eksternal | Opsional |
| `SID_INTEGRATION_ENABLED`, `SID_API_BASE_URL`, `SID_API_TOKEN` | Pengiriman peringatan ke SIDUTama | Opsional; ketiganya wajib bila integrasi diaktifkan |
| `SIGAP_PUBLIC_BASE_URL` | Domain `link_url` pada peringatan SID | Opsional |

Variabel frontend: `VITE_API_BASE_URL`, `VITE_API_URL`, `VITE_ALERT_REFETCH_INTERVAL_MS`, `VITE_PWA_DEV`, dan `VITE_ESRI_API_KEY` (opsional, API key ArcGIS Location Platform untuk citra satelit; terlihat di browser, sehingga wajib dibatasi ke domain SIGAP). Untuk image web, `VITE_ESRI_API_KEY` diisi di `deploy/compose.env` dan diteruskan sebagai build arg.
