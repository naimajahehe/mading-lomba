# Dokumentasi Kode — Backend CampusHub

Backend REST API berbasis **Express 5 + TypeScript 7 + MongoDB (Mongoose 9)** dengan arsitektur modular 6-lapis (`routers → controllers → services → validations → models → responses`).

## Menjalankan Proyek

```bash
cp .env.example .env   # lengkapi konfigurasi .env
npm install            # install dependensi
npm run dev            # dev server (tsx watch)
npm run build          # compile TypeScript ke dist/
npm start              # jalankan hasil build (node dist/src/main.js)
npm test               # jalankan unit & integration test (vitest)
```

## Modul & Fitur Inti

- `auth`: registrasi, login, Google OAuth (anti *pre-hijacking*), verifikasi email, reset password OTP (TTL 10 menit, maks 5 percobaan, token reset sekali pakai via `jti`), rotasi refresh token, serta pemisahan klaim `purpose` pada setiap JWT (`access`, `refresh`, `verify-email`, `reset-password`).
- `user`: profil `/me` (`hasPassword`, `hasGoogleLinked`), ubah password (cabut seluruh sesi), profil publik `/:username` tanpa PII, leaderboard kontributor, serta manajemen role admin (dilindungi dari *self-demotion*).
- `competition`: CRUD lomba, `GET /mine`, `GET /:id`, pencarian full-text & regex aman (`escapeRegex`), moderasi approve/reject, audit log, statistik, serta *cascade delete* pada `Bookmark`, `Comment`, `TeamPost`, dan objek poster MinIO.
- `bookmark`, `comment`, `achievement` (Wall of Fame + delete + notifikasi), `teampost` (voting aman konkurensi + komentar + relasi lomba), `notification` + `ReminderService` (cron H-7/H-3/H-1 dengan klaim atomik), `upload` (validasi *magic bytes* JPG/PNG + rate limit), dan `chat` (Ollama proxy + konteks DB paralel & aman).

## Konsep Keamanan Utama

1. **JWT Purpose Isolation:** Token verifikasi email dan token reset password tidak dapat digunakan sebagai access token di `authMiddleware`; sebaliknya access token tidak dapat dipakai di `/reset-password`.
2. **Proteksi OTP & Anti-Takeover:** `/forgot-password` tidak pernah mengembalikan kode OTP di body HTTP, OTP dibuat dengan `crypto.randomInt`, berlaku 10 menit, terkunci setelah 5 percobaan salah, dan seluruh endpoint auth dibatasi `express-rate-limit`.
3. **Database Hygiene:** Indeks unik `googleId` memakai `partialFilterExpression`, `Session` memakai TTL index MongoDB yang sinkron dengan umur JWT refresh (15 hari), serta query debug Mongoose mati secara default dengan redaksi field sensitif.
4. **Input & Output Safety:** Validasi URL wajib `http://`/`https://` mencegah Stored XSS `javascript:`, validasi upload memakai *magic bytes* biner asli, template email memakai `escapeHtml()`, dan Express dilengkapi security headers serta CORS berbasis allowlist (`CORS_ORIGINS`).
