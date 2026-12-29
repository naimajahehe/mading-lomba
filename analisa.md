# Analisa Aplikasi & Ide Pengembangan — CampusHub (Mading Lomba)

> Dibuat berdasarkan review menyeluruh terhadap kode di `backend/` dan `frontend/` per 2026-07-20.
> Diperbarui 2026-07-21 (sesi 1): frontend dibangun ulang (React + Tailwind, desain "Tiket App"), beberapa bug/celah keamanan backend diperbaiki, fitur bookmark & export kalender ditambahkan, dan riset kompetitor baru didokumentasikan di [Bagian 6](#6-riset-kompetitor--ide-pengembangan-baru-2026-07-21).
> Diperbarui 2026-07-21 (sesi 2): blocker utama (moderasi admin) tuntas, plus 4 fitur baru: upload poster lomba, Wall of Fame nyata (`Achievement`), Cari Tim (partner finder), dan komentar/tanya-jawab per lomba. Lihat status terbaru di Bagian 2 & 3.
> Diperbarui 2026-07-21 (sesi 3): dokumen ini disinkronkan ulang karena banyak tertinggal dari kode aktual — sesi sebelumnya (belum tercatat di sini) sudah menuntaskan rate limiting, audit log moderasi, dashboard statistik admin, manajemen role, badge "Terverifikasi Kampus", galeri portofolio Wall of Fame (repo/demo/proof URL), field `fee`/`format`/`level`/`tags`/`location`, dan fondasi notifikasi in-app (model + API, dipicu dari approve/reject/kategori favorit). Sesi ini menuntaskan dua sisa pekerjaannya: **cron reminder deadline H-7/H-3/H-1** (`ReminderService` + `jobs/reminder.scheduler.ts`, in-app + email) dan **bel notifikasi di frontend** (`NotificationBell` di Header, polling 60 detik).
> Diperbarui 2026-12-29 (sesi audit & perbaikan menyeluruh): seluruh temuan P0–P3 selesai diperbaiki — keamanan auth (hapus kebocoran OTP di `/forgot-password`, pemisahan klaim `purpose` JWT + cek `isVerified`, hapus email/PII di `GET /api/users/:username`, anti *pre-hijacking* Google OAuth, rate limit auth & upload, sanitasi URL `http/https`, validasi *magic bytes* upload, security headers + CORS allowlist, matikan Mongoose debug doc logging default), database (perbaikan indeks `googleId` via `partialFilterExpression`, TTL `Session` 15 hari sinkron dengan JWT, *cascade delete* lomba, optimasi `ReminderService`, eliminasi query `UserModel.findById` ganda), backend (`GET /competitions/mine` & `/:id`, fix `notifyInterestedUsers`, escape regex `< 3` char, `DELETE /achievements/:id` + notifikasi, fix `ChatContextService`, fix `dist/swagger.json`), frontend (fix `daysUntil` *off-by-one*, auto-refresh token 401 di `api.js`, fix form `ProfilPage` + loading gate 5 halaman, deep-link notifikasi & tombol Bagikan, fix timezone `KalenderPage`, lazy-load model `ChatWidget`, fitur Leaderboard & hapus kiriman & grafik `byMonth` & preview detail admin, konsolidasi `DiscussionThread`), sinkronisasi port `4000` + OpenAPI `swagger.json` 10 modul + `.gitignore`/`.env.example`, serta suite pengujian Vitest backend (`11` test lolos).

## 1. Ringkasan Aplikasi Saat Ini

**CampusHub** adalah "mading digital" (papan informasi) lomba kampus. Mahasiswa/dosen/UKM/pihak eksternal bisa mengunggah info lomba, lalu tayang di feed publik setelah disetujui admin (moderasi).

**Stack:**
- Backend: Express 5 + TypeScript + MongoDB (Mongoose), arsitektur modular (router → controller → service → model), Zod untuk validasi, JWT (access 15 menit + refresh 1 hari), Nodemailer untuk email verifikasi/reset password.
- Frontend: React 18 + Vite + Tailwind CSS, hash-based routing, Axios ke backend. Dibangun ulang 2026-07-21 mengikuti desain "CampusHub Tiket App" (gaya tiket/kereta — navy, krem, aksen merah/kuning; font Fraunces + Inter + JetBrains Mono).
- Fitur AI: `ChatController` memforward prompt ke LLM internal kampus (`ollama.if.unismuh.ac.id`), menyisipkan konteks user + 5 lomba terdekat deadline-nya ke prompt. Model di-default ke `gemma4:latest`, dan endpoint `GET /api/chat/models` mem-proxy daftar model asli dari server Ollama.

## 2. Fitur yang Sudah Ada

| Area | Fitur | Status |
|---|---|---|
| Auth | Register, verifikasi email, login, forgot/reset password, refresh token | ✅ Lengkap |
| User | Get profil, update profil, ganti password | ✅ Lengkap |
| Lomba | Unggah lomba (status `pending`), list lomba dengan filter (`q`, `category`, `tab=closing`) & paging, hapus lomba (owner/admin) | ✅ Backend jalan |
| Lomba | Moderasi admin: approve/reject | ✅ **Baru (sesi 2)** — `PATCH /api/competitions/:id/approve`, `PATCH /api/competitions/:id/reject` (admin-only, alasan wajib diisi min. 5 karakter), tersambung ke Panel Moderasi |
| Lomba | Upload poster/flyer | ✅ **Baru (sesi 2)** — endpoint upload (`upload.router.ts`) + field `posterUrl`, dropzone di form Unggah, ditampilkan di kartu & modal detail |
| Lomba | Bookmark/simpan lomba | ✅ **Baru (2026-07-21)** — `POST/DELETE/GET /api/bookmarks`, halaman "Lomba Tersimpan" di frontend |
| Lomba | Export ke kalender (.ics) | ✅ **Baru (2026-07-21)** — tombol "+ Kalender" di modal detail, generate file `.ics` langsung di client (tanpa endpoint baru) |
| Lomba | Komentar/tanya-jawab per lomba | ✅ **Baru (sesi 2)** — `GET/POST /api/comments`, `DELETE /api/comments/:id` (pemilik komentar atau admin), komponen `CommentThread` tersambung di modal detail |
| Cari Tim | Post cari rekan tim per lomba (partner finder) | ✅ **Baru (sesi 2)** — modul `teampost` (CRUD dasar), halaman "Cari Tim" di frontend, kontak otomatis dikenali sebagai email/WhatsApp |
| Wall of Fame | Prestasi mahasiswa (model `Achievement`), moderasi admin, galeri portofolio (link proof/repo/demo) | ✅ **Baru (sesi 2, disempurnakan sebelum sesi 3)** — modul `achievement` lengkap dengan approve/reject dan field `proofUrl`/`repoUrl`/`demoUrl`, halaman Fame menampilkan data asli + tautan portofolio |
| Lomba | Reminder deadline (H-7/H-3/H-1) | ✅ **Baru (sesi 3)** — `ReminderService` + `jobs/reminder.scheduler.ts` (cron harian 07:00), cek bookmark yang deadline lomba-nya jatuh di ambang tsb, kirim notifikasi in-app + email, dilacak via `Bookmark.remindedThresholds` agar tidak dobel |
| Notifikasi | Notifikasi in-app (submission approved/rejected, lomba baru di kategori favorit, reminder deadline) | ✅ **Baru (sesi 3, backend dari sesi sebelumnya)** — modul `notification` (`GET/PATCH /api/notifications`), dipicu dari `CompetitionService.approve/reject` & `ReminderService`; frontend: `NotificationBell` di Header (dropdown, unread count, polling 60 dtk) |
| Admin | Audit log moderasi & dashboard statistik | ✅ (sebelum sesi 3, belum tercatat) — `GET /api/competitions/audit` & `/stats` (admin-only), tab "Riwayat Moderasi" & "Statistik" di Panel Moderasi |
| Admin | Manajemen role user | ✅ (sebelum sesi 3, belum tercatat) — endpoint ubah role di `user` module, tab "Manajemen Role" di Panel Moderasi |
| Lomba | Field `fee`/`format`/`level`/`tags`/`location`, badge "Terverifikasi Kampus" | ✅ (sebelum sesi 3, belum tercatat) — field sudah ada di schema & filter `CompetitionService.getAll`; `isVerifiedOrganizer()` menandai lomba dari role `admin`/`dosen`/`ukm` |
| Chat AI | Tanya jawab dengan konteks lomba terbaru | ✅ Jalan; daftar model kini diambil dinamis dari server Ollama (`GET /api/chat/models`), bukan hardcode |
| Keamanan | Rate limiting endpoint publik | ✅ (sebelum sesi 3, belum tercatat) — `chatRateLimit` (10 req/menit) & `publicReadRateLimit` (120 req/menit) via `express-rate-limit` |
| Frontend — Papan Lomba (Feed) | Hero, search, filter kategori, tiket unggulan, grid, modal detail, tombol simpan | ✅ Terintegrasi API |
| Frontend — Login/Register | Form + validasi + verifikasi email + lupa password (kode 6 digit) | ✅ |
| Frontend — Kalender | Kalender bulanan dari data lomba approved (deadline & hari acara) | ✅ Terintegrasi API |
| Frontend — Profil | Lihat & ubah profil, ubah password | ✅ Terintegrasi API |
| Frontend — Upload | Form unggah lomba sesuai `CompetitionCreateRequest`, termasuk poster | ✅ Terintegrasi API |
| Frontend — Kiriman Saya | Status moderasi kiriman sendiri (pending/approved/rejected) | ✅ Terintegrasi API (via filter status di endpoint publik, dibatasi ke lomba milik sendiri) |
| Frontend — Lomba Tersimpan | Daftar lomba yang di-bookmark | ✅ **Baru (2026-07-21)** |
| Frontend — Cari Tim | Cari & tawarkan rekan tim per lomba | ✅ **Baru (sesi 2)** |
| Frontend — Admin (Panel Moderasi) | Antrean pending, approve/reject, statistik kategori | ✅ **Baru (sesi 2)** — tombol Setujui/Tolak kini tersambung ke endpoint asli |
| Frontend — Wall of Fame | Galeri prestasi | ✅ **Baru (sesi 2)** — data asli dari `Achievement`, bukan lagi placeholder statis |

## 3. Gap & Catatan Teknis

1. ~~**Moderasi admin tidak lengkap**~~ **[Diperbaiki sesi 2]** — endpoint `PATCH /api/competitions/:id/approve` & `/reject` sudah ada (admin-only), Panel Moderasi tersambung penuh. Blocker utama alur upload lomba sudah tuntas.
2. ~~**Mismatch filter vs schema**~~ **[Diperbaiki, sebelum sesi 3]** — `fee`, `format`, `level`, `tags`, `location` sekarang benar-benar ada di `competition.model.ts` dan filternya berfungsi.
3. **Role belum dipakai di frontend** — ~~backend sudah punya 5 role..., tapi frontend belum ada logic show/hide menu berdasarkan role~~ **[Diperbaiki]** — frontend sekarang menampilkan/menyembunyikan menu (mis. "Moderasi") berdasarkan role asli dari `GET /users/me`.
4. ~~**Tidak ada upload gambar/poster lomba**~~ **[Diperbaiki sesi 2]** — modul `upload` + field `posterUrl` di schema, dropzone di UI unggah kini aktif dan tersambung.
5. ~~**Tidak ada sistem notifikasi/reminder**~~ **[Diperbaiki sesi 3]** — modul `notification` (in-app, dipicu dari approve/reject/kategori favorit) + `ReminderService`/`jobs/reminder.scheduler.ts` (cron harian, H-7/H-3/H-1, in-app + email) + `NotificationBell` di frontend.
6. **~~Chat model list hardcoded di frontend~~ [Diperbaiki 2026-07-21]** — akar masalah "chatbot bermasalah" ternyata nama model yang dikirim (`gemma3`/`gemma4`) tidak cocok dengan tag asli di server Ollama (`gemma3:27b`/`gemma4:latest`). Sekarang backend expose `GET /api/chat/models` (proxy `/api/tags` Ollama) dan frontend mengambil model asli secara dinamis, dengan `gemma4:latest` sebagai default/fallback.
7. **[Ditemukan & diperbaiki 2026-07-21] Kebocoran keamanan**:
   - `GET /api/users/:username` (endpoint publik) sebelumnya mengembalikan dokumen user mentah termasuk **hash password bcrypt dan `verificationCode`**. Sekarang selalu melewati `userResponse()`.
   - `GET /api/competitions` (endpoint publik) sebelumnya menerima parameter `status` apa saja tanpa otorisasi, sehingga siapa pun bisa melihat lomba `pending`/`rejected` milik siapa pun. Sekarang: tamu selalu dipaksa `approved` saja, user login biasa hanya bisa melihat kiriman **miliknya sendiri** untuk status non-approved, admin tetap bisa lihat semua.
8. **Panjang minimum password** dinaikkan dari 6 → 8 karakter di backend agar konsisten dengan teks UI yang sudah menjanjikan "min. 8 karakter" di semua form.
9. ~~**Endpoint chat & feed publik tanpa rate limit**~~ **[Diperbaiki, sebelum sesi 3]** — `chatRateLimit` & `publicReadRateLimit` (`express-rate-limit`) terpasang di `chat.router.ts` & `competition.router.ts`.

## 4. Ide Pengembangan (Sebelumnya — Belum Semua Diimplementasikan)

### A. Menuntaskan fondasi yang sudah dirintis
- ~~**Admin moderation dashboard**: ... plus halaman `#/admin` nyata~~ ✅ **Selesai (sesi 2)** — endpoint approve/reject sudah ada, panel tersambung penuh.
- ~~**Halaman "Kiriman Saya"**~~ ✅ **Selesai** — dibangun tanpa endpoint baru (filter status di endpoint publik, dibatasi ke lomba sendiri).
- ~~**Halaman Upload nyata**~~ ✅ **Selesai**.
- ~~**Halaman Profil nyata**~~ ✅ **Selesai**.
- ~~**Halaman Kalender nyata**~~ ✅ **Selesai**.

### B. Fitur engagement mahasiswa
- ~~**Bookmark/simpan lomba**~~ ✅ **Selesai (2026-07-21)** — divalidasi ulang lewat riset kompetitor (Unstop, Devpost, Infolomba.id semua punya fitur ini), lihat Bagian 6.
- ~~**Reminder deadline**~~ ✅ **Selesai (sesi 3)** — `ReminderService` (cron harian 07:00 via `node-cron`) cek bookmark dengan deadline H-7/H-3/H-1, kirim notifikasi in-app + email, dilacak lewat `Bookmark.remindedThresholds` agar tidak dobel.
- ~~**Wall of Fame nyata**~~ ✅ **Selesai** — model `Achievement` + endpoint approve/reject, halaman Fame menampilkan data asli + lampiran portofolio (`proofUrl`/`repoUrl`/`demoUrl`).
- ~~**Cari rekan tim (partner finder)**~~ ✅ **Selesai (sesi 2)** — modul `teampost` + halaman "Cari Tim", divalidasi lewat riset Devpost.
- ~~**Komentar/tanya-jawab per lomba**~~ ✅ **Selesai (sesi 2)** — `CommentThread` di modal detail lomba.
- ~~**Notifikasi in-app**~~ ✅ **Selesai (sesi 3)** — `NotificationBell` di Header (dropdown, unread count badge, tandai (semua) dibaca, polling 60 detik), mengonsumsi modul `notification` backend yang sudah ada.

### C. Perluasan data lomba
- ~~**Upload poster/flyer**~~ ✅ **Selesai (sesi 2)**.
- ~~**Field tambahan**: `fee`, `format`, `level`~~ ✅ **Selesai** — sudah ada di schema & filter berfungsi.
- ~~**Tag/multi-kategori** dan **lokasi penyelenggaraan**~~ ✅ **Selesai** — field `tags` & `location` sudah ada di schema.

### D. AI Chat lanjutan
- **Rekomendasi personalisasi**: bot menyarankan lomba berdasarkan histori bookmark/kategori minat user. *Masih backlog.*
- **Reminder via chat**: user tanya "lomba saya apa aja yang mau deadline minggu ini?" → bot query lomba tersimpan user. *Masih backlog* — datanya kini makin lengkap karena `ReminderService` sudah menghitung ambang H- yang sama.
- ~~**Endpoint daftar model dinamis**~~ ✅ **Selesai (2026-07-21)** — `GET /api/chat/models`.
- ~~**Guardrail/rate limit** untuk endpoint chat~~ ✅ **Selesai** — `chatRateLimit` (10 req/menit).

### E. Admin & analytics
- ~~**Dashboard statistik**~~ ✅ **Selesai** — `GET /api/competitions/stats` + tab "Statistik" di Panel Moderasi (per kategori, per bulan, top bookmarked). Tren rasio approve/reject granular per hari masih bisa diperkaya lebih lanjut.
- ~~**Audit log moderasi**~~ ✅ **Selesai** — `GET /api/competitions/audit` + tab "Riwayat Moderasi".
- ~~**Manajemen role user**~~ ✅ **Selesai** — endpoint ubah role + tab "Manajemen Role" di Panel Moderasi.

### F. Peningkatan teknis & kualitas
- ~~**Export kalender** (`.ics`)~~ ✅ **Selesai (2026-07-21)** — client-side, per lomba, dari modal detail.
- **PWA** (installable, offline-friendly untuk feed yang sudah dimuat).
- ~~**Full-text search** yang lebih baik dari `$regex`~~ ✅ **Selesai** — index `$text` di `competition.model.ts`, dipakai untuk query ≥ 3 karakter di `CompetitionService.getAll`.
- **Testing**: `vitest` sudah ada di dependency tapi belum ada test untuk modul manapun — tambahkan unit test service + integration test endpoint. *Masih backlog terbesar saat ini.*

## 5. Rekomendasi Prioritas (Roadmap Singkat — diperbarui 2026-07-21, sesi 3)

Reminder deadline dan notifikasi in-app (item #1 & #2 roadmap sesi 2) sudah **selesai** di sesi ini. Audit log, dashboard statistik, manajemen role, rate limiting, dan field fee/format/level/tag/lokasi ternyata juga sudah selesai (baru terdokumentasi di sesi ini). Sisa roadmap:

1. **Jangka pendek:** testing — `vitest` ada di dependency tapi belum satu pun modul (`competition`/`chat`/`bookmark`/`comment`/`teampost`/`achievement`/`notification`) punya test. Ini sekarang gap terbesar untuk keandalan proyek.
2. **Jangka menengah:** kartu lomba shareable (WhatsApp/Instagram Story), leaderboard kontribusi, feed personalisasi "Untuk Kamu" — lihat Bagian 6 untuk detail desain masing-masing.
3. **Jangka panjang:** rekomendasi AI personalisasi via chat, PWA (installable, offline-friendly).

## 6. Riset Kompetitor & Ide Pengembangan Baru (2026-07-21)

Riset dilakukan terhadap platform kompetisi/opportunity-discovery yang relevan sebagai pembanding CampusHub — dua pemain global besar dan pembanding lokal Indonesia:

- **[Unstop](https://unstop.com)** — platform besar India untuk kompetisi, hackathon, beasiswa, dan magang mahasiswa. Sorotan: microsite per-event, live leaderboard, virtual demo day, dan **mesin rekomendasi berbasis AI** yang mencocokkan mahasiswa dengan peluang yang relevan buat mereka. ([Ranktracker overview](https://www.ranktracker.com/blog/unstop/), [Unstop blog](https://unstop.com/blog/organizing-a-hackathon-on-unstop))
- **[Devpost](https://devpost.com)** — platform hosting hackathon terbesar. Sorotan: halaman "Participants" untuk **pembentukan tim** (peserta menandai diri "looking for teammates", kirim permintaan gabung tim), dan **galeri submission publik** yang tetap jadi showcase/portofolio setelah event selesai. ([Devpost for Teams](https://info.devpost.com/product/devpost-for-teams), [Team formation help center](https://help.devpost.com/article/75-participants-page-forming-a-team))
- **[Infolomba.id](https://infolomba.id/) / LombaHub** — pembanding lokal Indonesia (media partner 10.000+ event sejak 2015, 980rb+ pengikut). Sorotan: **kepercayaan/verifikasi sebagai nilai jual utama** ("media partner terpercaya"), distribusi lewat media sosial (Instagram/X) sebagai kanal penemuan utama mahasiswa Indonesia, dan model crowd-submitted + kurasi yang mirip pola moderasi CampusHub.

### Ide baru dari hasil riset (urut prioritas)

1. ~~**Notifikasi in-app (lonceng)**~~ ✅ **Selesai (sesi 3)** — `NotificationBell` di Header + modul `notification` backend, mencakup update status kiriman, lomba baru di kategori bookmark, dan reminder H-deadline.
2. **Kartu lomba yang bisa dibagikan ke WhatsApp/Instagram Story** — terinspirasi pola distribusi Infolomba/LombaHub yang sangat bergantung pada media sosial untuk penemuan (bukan cuma kunjungan langsung ke situs). Alih-alih tombol "Bagikan" yang cuma menyalin tautan, generate gambar kartu lomba (canvas) yang di-desain untuk dibagi ke story. *Masih backlog.*
3. ~~**Badge "Terverifikasi Kampus"**~~ ✅ **Selesai** — `isVerifiedOrganizer()` di `utils/format.js` menandai lomba dari role `admin`/`dosen`/`ukm`.
4. **Leaderboard/poin kontribusi** — terinspirasi live leaderboard Unstop. Beri poin ke user yang lomba unggahannya disetujui admin, tampilkan papan "Kontributor Teraktif". *Masih backlog.*
5. **Feed personalisasi "Untuk Kamu"** — urutkan/soroti lomba di Papan Lomba berdasarkan kategori yang paling sering di-bookmark/dilihat user. *Masih backlog.*
6. ~~**Desain ulang Wall of Fame jadi galeri portofolio**~~ ✅ **Selesai** — field `proofUrl`/`repoUrl`/`demoUrl` di model `Achievement`, ditampilkan sebagai tautan di kartu Fame.

### Yang sudah diimplementasikan dari riset ini

- **Bookmark/Lomba Tersimpan**, **Export ke kalender (.ics)**, **Notifikasi in-app**, **Badge Terverifikasi Kampus**, **Galeri portofolio Wall of Fame** — ✅ semua selesai, lihat Bagian 2.

Ide #2, #4, #5 di atas **belum diimplementasikan** — didokumentasikan di sini sebagai backlog untuk sesi pengembangan berikutnya.
