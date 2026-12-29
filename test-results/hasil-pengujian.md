# Hasil Pengujian — Manajemen State & Penyimpanan Client-side (CampusHub)

**Tanggal eksekusi:** 2026-08-20
**Metode:** Playwright (Chromium, headless) — `test-results/state-management.spec.js`, dijalankan terhadap backend (Express, port 3000) + frontend (Vite dev server, port 5173) asli, dengan MongoDB **terisolasi** (lihat Metode Pengujian).
**Akun uji:** `testuser1` (role `mahasiswa`) dan `testadmin1` (role `admin`), password `TestPass123` — dibuat khusus untuk sesi ini, bukan data pengguna asli.

Semua hasil di bawah adalah hasil **aktual** dari eksekusi nyata (bukan asumsi/analisis kode). Bukti screenshot ada di `test-results/screenshots/`. Log mentah tersimpan di `test-results/raw-results.json`.

---

## A. Manajemen State

| ID | Status | Catatan | Bukti |
|---|---|---|---|
| ST-01 | ✅ Berhasil | Login → reload → tetap ter-autentikasi (tidak redirect ke halaman login), baik segera setelah reload maupun saat membuka `#/profil`. | `ST-01-before-reload.png`, `ST-01-after-reload.png` |
| ST-02 | ⚠️ **Berhasil dieksekusi — TEMUAN PENTING** | Lihat [Ringkasan Temuan](#ringkasan-temuan-penting) di bawah. | `ST-02-before-navigate.png`, `ST-02-after-reload.png` |
| ST-03 | ✅ Berhasil | Sebelum logout, `localStorage` berisi `["accessToken","refreshToken"]`. Segera setelah klik Keluar, kedua key **langsung hilang** dari `localStorage`. | `ST-03-before-logout.png`, `ST-03-after-logout.png` |
| ST-04 | ✅ Berhasil | Bookmark 1 lomba → reload → status bookmark (♥) **tetap aktif** karena di-fetch ulang dari server (`GET /api/bookmarks`), bukan dibaca dari localStorage. Waktu render ulang sampai ikon bookmark termuat: **~1205 ms** (fetch feed + fetch daftar bookmark + render). | `ST-04-after-bookmark.png`, `ST-04-after-reload.png` |
| ST-05 | ✅ Berhasil | Isi filter pencarian → buka detail (modal) → tutup via tombol **✕ in-app** → nilai filter tetap `"Uji Otomatis"` (state React tidak reset karena halaman tidak unmount). **Observasi tambahan** (di luar skenario asli): mencoba **browser back** sungguhan setelah modal terbuka — hash URL **tidak berubah** ketika modal dibuka (modal murni state client-side, tidak push history), sehingga tombol back browser tidak "menutup modal" seperti pada aplikasi berbasis route — ia menavigasi ke entri history sebelumnya di luar halaman ini. | `ST-05-filter-filled.png`, `ST-05-modal-open.png`, `ST-05-after-close-inapp.png`, `ST-05-after-browser-back.png` |
| ST-07 | ✅ Berhasil | Admin approve 1 lomba pending (`Lomba Uji Otomatis B`) → dibuka di **tab browser baru** yang belum pernah memuat lomba tsb → lomba **langsung muncul** di feed publik `#/lomba` tanpa perlu aksi tambahan. | `ST-07-before-approve.png`, `ST-07-after-approve.png`, `ST-07-public-tab.png` |
| ST-08 | ✅ Berhasil dieksekusi — **temuan arsitektur** | Aplikasi ini **tidak punya route `#/lomba/:id`** — detail lomba dirender sebagai modal client-side di atas halaman `#/lomba`, bukan halaman ber-URL sendiri. Skenario dijalankan dengan interpretasi paling dekat: buka modal detail di `#/lomba`, lalu reload di URL yang sama (tanpa ID apa pun di URL, karena memang tidak ada). Hasil: setelah reload, **modal tertutup** (state hilang — sesuai ekspektasi karena bukan state yang di-encode ke URL) dan **daftar feed termuat kembali dengan benar**. Bukan kegagalan aplikasi, melainkan konsekuensi desain routing (hash flat, tanpa parameter) yang perlu dicatat untuk laporan. | `ST-08-before-reload-modal-open.png`, `ST-08-after-reload.png` |
| ST-09 | ✅ Berhasil (opsional) | Toggle bookmark 5× berturut-turut pada kartu yang sama — tidak ada error di console maupun freeze UI yang teramati. **Catatan:** observasi ini manual dari screenshot before/after, **bukan** hasil instrumentasi React DevTools Profiler otomatis (Playwright tidak punya akses native ke Profiler API) — jika dibutuhkan angka re-render per komponen yang presisi untuk laporan, perlu sesi manual terpisah dengan React DevTools dibuka langsung di browser. | `ST-09-before-toggle.png`, `ST-09-after-toggle.png` |
| ST-10 | ✅ Berhasil | Diukur di **akhir sesi** (setelah logout di ST-03) — `localStorage`: 0.428 KB, `sessionStorage`: 0.002 KB, **total 0.430 KB**. Angka ini mencerminkan storage yang sudah dibersihkan pasca-logout, bukan kondisi puncak saat aktif login (lihat catatan di bagian Kendala/Keterbatasan). | — (angka di `raw-results.json`) |

## B. Penyimpanan Client-side

| ID | Status | Catatan | Bukti |
|---|---|---|---|
| CS-01 | ✅ Berhasil | Setelah login, `localStorage.getItem('accessToken')` terisi (172 karakter, format JWT). | `CS-01-localstorage-application-tab.png` |
| CS-02 | ✅ Berhasil | `Object.keys(sessionStorage).length === 0` — terkonfirmasi, **sesuai temuan analisis kode sebelumnya**. | — |
| CS-03/04 | ✅ Berhasil | Response header selama request `POST /api/auth/login` **tidak mengandung `Set-Cookie`** — konsisten dengan kode backend (tidak ada `cookie-parser`, tidak ada `res.cookie()` di manapun). Autentikasi murni token-based via header `X-API-TOKEN`/`Authorization`, bukan cookie. | — |
| CS-05 | ✅ Berhasil | Setelah logout: `localStorage` = `{}`, `sessionStorage` = `{}`, `document.cookie` = `""` — semua bersih dari sisi auth. | `ST-03-after-logout.png` (sama dengan bukti ST-03) |

---

## Ringkasan Temuan Penting

### ST-02 — Refresh token TIDAK berjalan otomatis (dikonfirmasi via eksekusi nyata)

**Metode pengujian:** Karena expiry access token (`15m`) ternyata **hardcoded** di `backend/src/utils/jwt.ts` (bukan dari environment variable seperti `JWT_ACCESS_EXPIRES` — variabel itu tidak ada di kode ini), token expired disimulasikan tanpa mengubah kode aplikasi sama sekali: sebuah access token yang **sudah kedaluwarsa** (`expiresIn: '-10s'`) dibuat menggunakan `JWT_ACCESS_SECRET` yang sama persis dengan yang dipakai backend (dibaca dari `backend/.env`), lalu disuntikkan ke `localStorage.accessToken` menggantikan token asli. Refresh token asli (masih valid) tetap dibiarkan apa adanya.

Percobaan pertama sempat memberi hasil yang **menyesatkan**: menavigasi lewat `page.goto('/#/profil')` (ganti hash saja) ternyata **tidak** memicu reload nyata di SPA ini — browser memperlakukan perubahan hash sebagai *same-document navigation*, sehingga `AuthContext`'s `useEffect` (yang memanggil `/api/users/me` sekali saat mount) tidak pernah terpanggil ulang, dan token yang sudah di-override **tidak pernah benar-benar diuji**. Setelah diperbaiki dengan memaksa **reload penuh halaman** (`page.reload()`) — barulah token expired benar-benar dipakai untuk request `/me`.

**Hasil nyata setelah reload penuh:**
- `GET /api/users/me` dipanggil dan **ditolak backend dengan status 401** (dua kali tercatat — kemungkinan dari React StrictMode / retry).
- **Tidak ada request ke endpoint refresh token** (`/api/auth/refresh-token`) yang terjadi secara otomatis di manapun dalam alur ini.
- `accessToken` dan `refreshToken` di `localStorage` **langsung dihapus** oleh aplikasi.
- Halaman menampilkan heading "Masuk dulu, yuk." — user dianggap **logout paksa**, bukan direfresh diam-diam.

**Kesimpulan:** Ya, **dikonfirmasi lewat eksekusi nyata** (bukan cuma pembacaan kode) — CampusHub **tidak** melakukan refresh access token otomatis saat token kedaluwarsa. `frontend/src/services/api.js` tidak punya interceptor 401→refresh sama sekali, dan `AuthContext.loadUser()` langsung membersihkan sesi begitu `/me` gagal, tanpa mencoba `refreshToken` yang sebenarnya **masih valid** di localStorage saat itu (refresh token berumur 1 hari, jauh lebih panjang dari access token 15 menit). Ini konsisten dengan hasil analisis kode sebelumnya, dan sekarang punya bukti perilaku nyata (log network 401, log console, screenshot) untuk mendukungnya di laporan akademik.

### ST-08 — Tidak ada route detail lomba (`#/lomba/:id`)

Ditemukan saat merancang skenario: routing aplikasi murni flat hash-lookup (`#/papan`, `#/lomba`, `#/admin`, dst.), dan detail lomba selalu berupa **modal di atas halaman list**, bukan halaman tersendiri. Ini valid secara desain (SPA modal-based), tapi berarti detail lomba **tidak bisa di-bookmark/dibagikan sebagai URL langsung** dan **tidak bertahan dari reload** — konsekuensi yang relevan dicatat sebagai temuan manajemen state, bukan kegagalan implementasi.

### ST-05 — Modal detail tidak terhubung ke browser history

Konsekuensi dari temuan di atas: karena modal tidak mengubah hash URL, tombol **back** browser tidak berfungsi sebagai "tutup modal" (berbeda dari ekspektasi umum aplikasi modern). Untuk menutup detail, pengguna wajib pakai tombol ✕ in-app atau klik area luar modal.

---

## Kendala Teknis & Metode Pengujian (transparansi penuh)

1. **MongoDB lokal ternyata ADA, bukan tidak ada** — pengecekan awal (`mongod --version`) tidak mendeteksi apa pun karena binary tidak ada di PATH, tapi ternyata ada **Windows Service "MongoDB Server"** yang otomatis aktif di port 27017 **berisi data proyek asli** (user sungguhan, bukan data uji). Saat pertama kali menyalakan `mongodb-memory-server` di port yang sama (27017) untuk isolasi, ia **kalah rebutan port** terhadap service asli tanpa error yang jelas — akibatnya backend dan skrip seeding sempat **tersambung ke database asli** selama beberapa menit di awal sesi, dan 2 akun uji sempat tertulis di sana.
   - **Mitigasi:** begitu ditemukan (lewat `netstat`/`Get-Service`), seluruh proses dihentikan, 2 akun uji yang sempat tertulis (`testuser1`, `testadmin1`) **langsung dihapus** dari database asli (dikonfirmasi 0 sisa), dan tidak ada data lain yang tersentuh. Sesi dilanjutkan dengan `mongodb-memory-server` di port **27018** (bukan 27017) dan backend dijalankan dengan environment override `MONGODB_URI` mengarah ke sana — sepenuhnya terisolasi dari database asli untuk sisa sesi pengujian.
2. **Mismatch konfigurasi yang sudah ada di proyek (bukan dibuat untuk sesi ini):** `frontend/vite.config.js` men-proxy `/api` ke `http://localhost:3000` (hardcoded), sementara `backend/.env` men-set `PORT=4000`. Agar frontend bisa bicara ke backend selama pengujian, backend dijalankan dengan environment override `PORT=3000` (bukan mengedit `.env` atau `vite.config.js`) — murni override di command yang menjalankan proses, tidak ada file konfigurasi yang diubah.
3. **Tidak ada env var untuk expiry token** (`JWT_ACCESS_EXPIRES` dll. tidak ada di kode) — lihat metode ST-02 di atas untuk cara pengujian yang dipakai sebagai gantinya (craft token expired, bukan edit kode).
4. Setup Playwright sempat butuh 2 penyesuaian infrastruktur kecil (tidak menyentuh kode aplikasi): `test-results/package.json` berisi `{"type":"module"}` (agar file `.spec.js` bisa pakai `import`), dan junction `test-results/node_modules → frontend/node_modules` (agar Node bisa menemukan `@playwright/test` dari lokasi file spec sesuai permintaan, tanpa install ulang paket di root baru).
5. Beberapa error selector di draf awal skrip Playwright sempat menyebabkan test timeout/hang (tombol "Masuk" ambigu, deteksi modal yang salah menangkap elemen nav-drawer yang selalu ada di DOM) — sudah diperbaiki sebelum hasil final di atas direkam; tidak memengaruhi validitas hasil akhir.

## Keterbatasan

- **ST-10** diukur di akhir sesi (setelah logout), sehingga mencerminkan storage minimal, bukan kondisi puncak saat aktif login dengan bookmark tersimpan dll. Jika dibutuhkan angka storage saat kondisi "penuh", perlu pengukuran terpisah sebelum langkah logout.
- **ST-09** adalah observasi kualitatif manual (tidak ada freeze/error terlihat), bukan pengukuran re-render presisi per komponen — Playwright tidak native terhubung ke React DevTools Profiler.
- Endpoint MinIO (upload poster) tidak tersedia selama sesi ini (`ECONNREFUSED 127.0.0.1:9000`) — tidak memengaruhi skenario di atas karena tidak ada yang menguji upload file, tapi dicatat untuk kelengkapan log backend.

## Cleanup Setelah Sesi

Setelah laporan ini dibuat: proses backend, frontend dev server, dan `mongodb-memory-server` (semua dijalankan sebagai proses terpisah selama sesi, bukan bagian permanen dari proyek) akan dihentikan. Tidak ada perubahan permanen pada `backend/.env`, `frontend/vite.config.js`, atau kode di `backend/src/`/`frontend/src/`. File yang ditambahkan ke repo untuk keperluan pengujian ini: `backend/scripts/test-mongo-memory.mjs`, `backend/scripts/test-seed-users.mjs`, `frontend/playwright.config.js`, `test-results/` (spec, screenshot, laporan ini).
