# Dokumentasi API — CampusHub

Base URL: `http://localhost:4000` (Swagger UI tersedia di `/api-docs`, healthcheck di `GET /api/health`).

Autentikasi endpoint terproteksi menerima header `X-API-TOKEN: <accessToken>` **atau** `Authorization: Bearer <accessToken>`.

## Format Response Umum

Semua endpoint mengembalikan `ApiResponse<T>`:

```json
{
  "success": true,
  "message": "pesan status",
  "data": {},
  "errors": null
}
```

### Pemetaan Error Standar

| Kondisi | HTTP Status | Keterangan |
|---|---|---|
| Validasi Zod gagal | `400` | `errors` berupa array `"field: pesan"` |
| Error bisnis (`ResponseError`) | `4xx` | Pesan error bisnis |
| Token tidak ada / tidak valid / purpose salah / belum verifikasi email | `401` | `Unauthorized` |
| Akses ditolak (bukan admin / bukan pemilik) | `403` | `Forbidden` |
| Data tidak ditemukan | `404` | `Not Found` |
| Duplikat kunci unik MongoDB (`E11000`) | `409` | `Conflict` |
| Melebihi batas request | `429` | `Too many requests` |
| Error internal tak terduga | `500` | Pesan generik di production |

---

## Ringkasan Modul & Endpoint

### 1. Auth (`/api/auth`) — dilindungi `authRateLimit` / `sensitiveAuthRateLimit`
- `POST /api/auth/register` — daftar user baru (`password` min. 8 karakter), kirim email verifikasi (token `purpose: verify-email`).
- `POST /api/auth/login` — login username & password; mengembalikan `accessToken` (15m) + `refreshToken` (15d, disimpan di `Session`).
- `POST /api/auth/google` — login/daftar via Google ID Token (melindungi dari *pre-account hijacking* jika akun lokal sebelumnya belum terverifikasi).
- `GET /api/auth/verify-email?token=` — verifikasi email (`purpose: verify-email`); browser otomatis diarahkan ke `${FRONTEND_URL}/#/auth?verified=1`.
- `POST /api/auth/resend-verify-email` — kirim ulang email verifikasi (respons seragam anti-enumerasi).
- `POST /api/auth/forgot-password` — kirim kode OTP 6 digit ke email (berlaku 10 menit, maks 5 percobaan). **Respons selalu `data: null` (OTP tidak pernah dikembalikan di HTTP response).**
- `POST /api/auth/verify-code?email=` — cocokkan OTP; mengembalikan token khusus `purpose: reset-password` sekali pakai (`jti`).
- `POST /api/auth/reset-password?token=` — ganti password dengan token `reset-password` sekali pakai dan mencabut seluruh sesi aktif.
- `POST /api/auth/refresh-token` — menerbitkan `token` (access token baru) sekaligus merotasi `refreshToken`.
- `POST /api/auth/logout` — mencabut refresh token dari `Session`.

### 2. Users (`/api/users`)
- `GET /api/users/me` *(auth)* — profil lengkap user (termasuk `hasGoogleLinked` dan `hasPassword`).
- `PATCH /api/users/me` *(auth)* — perbarui `firstName`, `lastName`, `username`, `gender`.
- `PATCH /api/users/me/password` *(auth)* — ubah password (wajib `oldPassword`), mencabut semua sesi.
- `GET /api/users/leaderboard` *(publik)* — 10 kontributor lomba approved terbanyak.
- `GET /api/users/:username` *(publik)* — profil publik tanpa PII (`id`, `firstName`, `lastName`, `username`, `role` — tanpa `email`).
- `GET /api/users` *(admin)* — daftar semua user terpaginasi.
- `PATCH /api/users/:id/role` *(admin)* — ubah role user (admin tidak dapat menurunkan role dirinya sendiri).

### 3. Competitions (`/api/competitions`)
- `GET /api/competitions` *(publik / optionalAuth)* — daftar lomba dengan filter `q`, `category`, `fee`, `format`, `level`, `tags`, `tab=closing`, `status`, dan paginasi.
- `GET /api/competitions/mine` *(auth)* — semua lomba kiriman user yang sedang login (semua status).
- `GET /api/competitions/:id` *(publik / optionalAuth)* — detail 1 lomba (`pending`/`rejected` hanya pemilik atau admin).
- `POST /api/competitions` *(auth)* — unggah lomba baru (`status: pending`; URL wajib `http://` atau `https://`).
- `PATCH /api/competitions/:id/approve` *(admin)* — setujui lomba, kirim notifikasi ke author & peminat kategori (tidak mengirim ke author sendiri).
- `PATCH /api/competitions/:id/reject` *(admin)* — tolak lomba dengan `rejectionReason` (min. 5 karakter) + kirim notifikasi.
- `DELETE /api/competitions/:id` *(owner/admin)* — hapus lomba beserta *cascade delete* `Bookmark`, `Comment`, lepas referensi `TeamPost`, dan hapus poster di MinIO.
- `GET /api/competitions/audit` *(admin)* — riwayat moderasi.
- `GET /api/competitions/stats` *(admin)* — statistik `byStatus`, `byCategory`, `byMonth`, `topBookmarked`.

### 4. Bookmarks (`/api/bookmarks`), Comments (`/api/comments`), Achievements (`/api/achievements`), TeamPosts (`/api/teamposts`), Notifications (`/api/notifications`), Uploads (`/api/uploads`), Chat (`/api/chat`)
Detail skema request/response lengkap tersedia di [swagger.json](../swagger.json) dan Swagger UI `/api-docs`.
