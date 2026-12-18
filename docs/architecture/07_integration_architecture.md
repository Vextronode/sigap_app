# 7. Integration Architecture

## 7.1 Integrasi yang Berjalan

| Sistem | Arah | Protokol | Fungsi |
|---|---|---|---|
| BMKG `api.bmkg.go.id` | SIGAP ke BMKG | HTTPS | Prakiraan cuaca |
| BMKG `www.bmkg.go.id/publik/gempa` | SIGAP ke BMKG | HTTPS | Data gempa (`/publik/gempa`, `/m5`, `/dirasakan`) |
| BMKG `data.bmkg.go.id/DataMKG/TEWS/<file>.mmi.jpg` | Browser ke BMKG | HTTPS | Gambar shakemap di kartu gempa dan notifikasi push. Sejak Desember 2026 BMKG mengalihkan alamat ini dan menolak gambar dimuat dari situs lain; kartu gempa menampilkan tautan ke situs BMKG |
| Open-Meteo `api.open-meteo.com` | SIGAP ke Open-Meteo | HTTPS | Cuaca terkini dan prakiraan harian |
| Layanan push browser | SIGAP ke layanan push | Web Push (VAPID) | Notifikasi ke warga |
| SIDUTama `/api/integrations/v1` | SIGAP ke SID | HTTPS, Bearer token | Peringatan bencana di halaman publik dan notifikasi akun warga SID |
| Google Maps | Browser ke Google | HTTPS | Navigasi ke titik evakuasi |
| Esri World Imagery (`ibasemaps-api.arcgis.com`) | Browser ke Esri | HTTPS, API key berizin Basemaps | Citra satelit (opsional, hanya bila `VITE_ESRI_API_KEY` diisi) |

Permintaan ke BMKG dan Open-Meteo memakai timeout dan retry yang dapat dikonfigurasi (`HTTP_TIMEOUT_MS`, `HTTP_RETRY_COUNT`, `HTTP_RETRY_DELAY_MS`).

## 7.2 Alur Notifikasi

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant E as Decision Engine
    participant DB as PostgreSQL
    participant N as Notification Service
    participant P as Layanan Push
    participant W as Warga

    S->>E: Evaluasi status tsunami dan seluruh gempa aktif
    E-->>S: Level dan ringkasan rentetan
    S->>DB: Bandingkan dengan alert terakhir atau alert yang belum tersimpan
    S->>DB: Simpan alert baru atau perpanjang alert yang berlaku
    opt Alert baru dengan notifikasi
        S->>N: Bangun notifikasi dari alert yang disimpan
        N->>P: Web Push dengan TTL dan urgency ke seluruh subscriber
        P->>W: Notifikasi
        N->>DB: Catat notification_logs
    end
    opt GREEN setelah notifikasi SIAGA atau AWAS
        S->>N: Kirim notifikasi kembali aman
        N->>P: Web Push ke seluruh subscriber
        N->>DB: Catat notification_logs
    end
```

Notifikasi dikirim untuk alert baru pada level naik, rentetan baru, atau kenaikan magnitudo paling sedikit 1,0 pada level yang sama. Penurunan level gempa dan perpanjangan rentetan tidak mengirim notifikasi (`Rules_Alerts.md` bagian 7). Judul, gambar, TTL, urgency, notifikasi kembali aman, dan penanganan database gagal mengikuti `Rules_Alerts.md` bagian 7.2 dan 10.

## 7.3 Integrasi SID

SIGAP mengirim peringatan gempa dan tsunami ke SIDUTama mengikuti kontrak integrasi SIDUTama v1 (ADR-049). SIGAP menentukan kejadian, isi, dan siklus peringatan; SID menampilkan peringatan sebagai bar di halaman publiknya dan mengirim notifikasi ke akun warga SID.

```mermaid
sequenceDiagram
    participant S as Scheduler
    participant Q as Antrean SID
    participant D as SIDUTama

    S->>Q: Antrekan PUT setelah keputusan alert (terpisah dari Web Push)
    Q->>D: PUT /alerts/{external_id}
    alt 200 atau 201
        D-->>Q: Peringatan dibuat atau diperbarui
    else 5xx, timeout, atau 429
        Q->>Q: Ulang setelah 30 detik, 2 menit, 5 menit atau Retry-After
    else 401, 403, atau 422
        Q->>Q: Dihentikan tanpa pengulangan
    end
    opt GREEN dengan data BMKG terbaca
        S->>Q: Antrekan /end untuk setiap peringatan aktif
        Q->>D: POST /alerts/{external_id}/end
    end
```

| Endpoint SID | Fungsi |
|---|---|
| `GET /ping` | Tes koneksi dan token |
| `PUT /alerts/{external_id}` | Membuat atau memperbarui peringatan |
| `POST /alerts/{external_id}/end` | Mengakhiri peringatan; final, pembaruan berikutnya untuk id yang sama diabaikan SID |

- Autentikasi: Bearer token Sanctum milik client integrasi SIGAP dengan ability `alerts:write`, disimpan di `SID_API_TOKEN`. Batas SID 60 request per menit.
- Integrasi aktif bila `SID_INTEGRATION_ENABLED`, `SID_API_BASE_URL`, dan `SID_API_TOKEN` terisi.
- Isi, `external_id`, masa tayang, dan kapan peringatan diakhiri mengikuti `Rules_Alerts.md` bagian 10.1.
- Admin dan operator dapat memeriksa status integrasi dan isi antrean melalui `GET /api/protected/integrations/sid/status`, serta menguji koneksi melalui `POST /api/protected/integrations/sid/ping`.
- Kegagalan pengiriman ke SID tidak menghentikan siklus scheduler maupun Web Push (ADR-025).

## 7.4 Peta Dasar

Peta pada dashboard gempa, peta evakuasi warga dan admin, serta pemilih lokasi titik evakuasi memakai peta dasar self-host (ADR-051). Peta digambar di browser oleh `protomaps-leaflet` dari file PMTiles yang disajikan SIGAP sendiri, sehingga membuka peta tidak memanggil penyedia tile pihak ketiga.

| File | Cakupan | Zoom data | Dipakai oleh |
|---|---|---|---|
| `regional-<versi>.pmtiles` | 60-180 BT, 50 LS-45 LU (India sampai Pasifik barat, termasuk Australia) | 0-4 | Peta sebaran gempa |
| `indonesia-<versi>.pmtiles` | Indonesia | 0-8 | Peta sebaran gempa |
| `pangandaran-z15-<versi>.pmtiles` | Kabupaten Pangandaran | 0-15 | Peta sebaran gempa, peta evakuasi, pemilih lokasi |

- File dibuat oleh `scripts/maps/build-basemap.sh` dari build harian Protomaps (data OpenStreetMap), disimpan di repositori pada `apps/frontend/public/maps/` sebagai berkas biner, dan dicatat beserta sha256 dan build sumbernya pada `manifest.json` di folder yang sama.
- `scripts/maps/verify-basemap.mjs` mencocokkan file dengan manifest di CI dan saat build image web; build gagal bila file hilang atau sha256 tidak cocok. Caddy menyajikan `/maps/*` tanpa fallback SPA (file yang tidak ada dibalas `404`), file `.pmtiles` sebagai immutable, dan mendukung range request.
- Peta evakuasi dan pemilih lokasi dibatasi ke wilayah Kabupaten Pangandaran, zoom 11-18.
- Setelah data dashboard selesai dimuat, browser menyimpan file Pangandaran utuh di cache `sigap-basemap` (sekali per versi, dilewati pada mode hemat data). Service worker melayani range request dari salinan itu, sehingga peta evakuasi tampil saat offline. Hanya respons yang ukurannya sesuai manifest dan diawali magic number PMTiles yang disimpan. Lapisan regional dan Indonesia tidak disimpan untuk offline.
- Peta sebaran gempa memakai lapisan regional sampai zoom 4, lapisan Indonesia zoom 5-8, dan lapisan detail Pangandaran mulai zoom 9 (ADR-053). Peta ini menetapkan zoom minimum 0 secara eksplisit agar pemasangan ulang lapisan saat tema atau mode berganti tidak mengubah zoom.
- Mode satelit menampilkan citra Esri dengan label dari peta dasar di atasnya, hanya saat online; tombol Jalan/Satelit tidak tampil bila `VITE_ESRI_API_KEY` kosong. Bila tile citra gagal dimuat sebelum ada yang berhasil, peta kembali ke mode jalan sampai koneksi berganti.
- Atribusi: OpenStreetMap contributors dan Protomaps; Esri saat mode satelit aktif.

