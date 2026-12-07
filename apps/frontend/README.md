# SIGAP Frontend

PWA SIGAP untuk dashboard warga dan panel admin, dibangun dengan React, TypeScript, dan Vite.

## Menjalankan

Dari root repositori:

```bash
npm run dev --workspace=apps/frontend
```

Aplikasi berjalan di port 5173 dan membaca `VITE_API_BASE_URL` dari `apps/frontend/.env.local`.

## Perintah

| Perintah | Fungsi |
|---|---|
| `npm run dev --workspace=apps/frontend` | Server pengembangan |
| `npm run build --workspace=apps/frontend` | Typecheck dan build |
| `npm run lint --workspace=apps/frontend` | Lint |

## Dukungan Browser

Tailwind CSS v4 dan build Vite membutuhkan browser yang mendukung module script, `oklch()`, `color-mix()`, dan `@layer`. Versi minimum:

| Browser | Versi minimum |
|---|---|
| Chrome, Edge, dan browser berbasis Chromium | 111 |
| Safari dan seluruh browser di iOS | 16.4 |
| Firefox | 128 |

Browser yang tidak mendukung fitur tersebut menampilkan banner ajakan memperbarui browser. Banner yang ditutup tidak tampil lagi selama versi browser tidak berubah. Pemeriksaannya berada di `index.html` dan berjalan sebelum bundle dimuat (ADR-057).

## Dokumentasi

Panduan penyiapan lengkap berada di `README.md` pada root repositori. Desain berada di `docs/DESIGN.md` dan `docs/DESIGN_ADMIN.md`.
