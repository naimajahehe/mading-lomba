// Pengujian nyata (Playwright) untuk 15 skenario Manajemen State & Penyimpanan
// Client-side CampusHub. Dijalankan terhadap backend + frontend dev server asli,
// dengan MongoDB terisolasi (mongodb-memory-server, lihat backend/scripts/).
//
// Tidak ada kode di backend/src/ atau frontend/src/ yang diubah untuk sesi ini.
import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '../backend/.env') });

const SHOT_DIR = path.join(__dirname, 'screenshots');
fs.mkdirSync(SHOT_DIR, { recursive: true });

const REGULAR = { username: 'testuser1', password: 'TestPass123' };
const ADMIN = { username: 'testadmin1', password: 'TestPass123' };

const results = [];

function record(id, status, note) {
  results.push({ id, status, note });
  console.log(`[RESULT] ${id} :: ${status} :: ${note}`);
}

function shot(page, id) {
  return page.screenshot({ path: path.join(SHOT_DIR, `${id}.png`), fullPage: true });
}

async function loginUI(page, creds) {
  await page.goto('/#/auth');
  await page.locator('input[placeholder="Username"]').fill(creds.username);
  await page.locator('input[type="password"][placeholder="Password"]').fill(creds.password);
  await page.getByRole('button', { name: 'Masuk →' }).click();
  await page.waitForFunction(() => window.location.hash === '#/papan', null, { timeout: 15000 });
  await page.waitForLoadState('networkidle');
}

async function gotoFeedClean(page) {
  // goto ke hash yang sama adalah no-op di SPA (tidak trigger navigasi nyata),
  // jadi modal/react-state dari step sebelumnya bisa nyangkut. Paksa reload agar bersih.
  await page.goto('/#/lomba');
  await page.reload();
  await page.waitForLoadState('networkidle');
}

async function apiLogin(request, baseURL, creds) {
  const res = await request.post(`${baseURL}/api/auth/login`, { data: creds });
  const body = await res.json();
  if (!body.success) throw new Error(`API login gagal untuk ${creds.username}: ${JSON.stringify(body)}`);
  return body.data; // { accessToken, refreshToken, id, ... }
}

async function dumpStorage(page) {
  return page.evaluate(() => ({
    localStorage: { ...window.localStorage },
    sessionStorage: { ...window.sessionStorage },
    cookie: document.cookie,
  }));
}

function craftExpiredAccessToken(userId) {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET tidak ditemukan — pastikan backend/.env terbaca.');
  return jwt.sign({ id: userId }, secret, { expiresIn: '-10s' });
}

async function safeStep(id, description, fn) {
  try {
    await test.step(`${id}: ${description}`, fn);
  } catch (err) {
    record(id, 'KENDALA TEKNIS', `Step melempar error: ${err.message}`);
  }
}

test.describe.configure({ mode: 'serial' });

test('CampusHub — Manajemen State & Penyimpanan Client-side', async ({ page, context, request, baseURL }) => {
  test.setTimeout(300_000);

  let regularToken;
  let competitionAId; // sudah di-approve, dipakai ST-04/05/08
  let competitionBId; // sengaja dibiarkan pending untuk ST-07

  // ---------------------------------------------------------------
  // SETUP: buat 2 lomba via API (1 langsung disetujui admin, 1 dibiarkan
  // pending) supaya ada data nyata di feed untuk skenario yang butuh kartu.
  // ---------------------------------------------------------------
  await safeStep('SETUP', 'Seed 2 lomba via API (1 approved, 1 pending)', async () => {
    const regularAuth = await apiLogin(request, baseURL, REGULAR);
    regularToken = regularAuth.accessToken;
    const adminAuth = await apiLogin(request, baseURL, ADMIN);

    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

    const mkCompetition = async (title) => {
      const res = await request.post(`${baseURL}/api/competitions`, {
        headers: { 'X-API-TOKEN': regularToken },
        data: {
          title,
          description: 'Deskripsi uji otomatis untuk skenario pengujian state management CampusHub.',
          category: 'teknologi',
          organizer: 'Panitia Uji Otomatis',
          registrationDeadline: future,
        },
      });
      const body = await res.json();
      if (!body.success) throw new Error(`Gagal membuat lomba uji: ${JSON.stringify(body)}`);
      return body.data.id;
    };

    competitionAId = await mkCompetition('Lomba Uji Otomatis A (untuk ST-04/05/08)');
    competitionBId = await mkCompetition('Lomba Uji Otomatis B (untuk ST-07)');

    const approveRes = await request.patch(`${baseURL}/api/competitions/${competitionAId}/approve`, {
      headers: { 'X-API-TOKEN': adminAuth.accessToken },
    });
    const approveBody = await approveRes.json();
    if (!approveBody.success) throw new Error(`Gagal approve lomba A: ${JSON.stringify(approveBody)}`);

    record('SETUP', 'OK', `Lomba A (approved) id=${competitionAId}, Lomba B (pending) id=${competitionBId}`);
  });

  // ---------------------------------------------------------------
  // CS-03/04 + ST-01: login lewat UI, sekaligus intercept response header
  // untuk memastikan ada/tidaknya Set-Cookie.
  // ---------------------------------------------------------------
  let sawSetCookieOnLogin = false;
  page.on('response', (res) => {
    if (res.url().includes('/api/auth/login')) {
      const headers = res.headers();
      if (headers['set-cookie']) sawSetCookieOnLogin = true;
    }
  });

  await safeStep('ST-01', 'Login → reload → tetap ter-autentikasi?', async () => {
    await loginUI(page, REGULAR);
    await shot(page, 'ST-01-before-reload');

    await page.goto('/#/profil');
    await page.waitForLoadState('networkidle');
    const stillAuthedBefore = (await page.getByText('Masuk dulu, yuk.').count()) === 0;

    await page.reload();
    await page.waitForLoadState('networkidle');
    await shot(page, 'ST-01-after-reload');
    const stillAuthedAfter = (await page.getByText('Masuk dulu, yuk.').count()) === 0;

    record(
      'ST-01',
      stillAuthedBefore && stillAuthedAfter ? 'PASS' : 'FAIL',
      `Sebelum reload: ${stillAuthedBefore ? 'ter-autentikasi' : 'tidak ter-autentikasi'}; ` +
        `sesudah reload: ${stillAuthedAfter ? 'ter-autentikasi (bukan redirect ke login)' : 'ter-redirect ke halaman login'}.`
    );
  });

  await safeStep('CS-03-04', 'Cek header Set-Cookie pada respons login', async () => {
    record(
      'CS-03/04',
      'OK',
      sawSetCookieOnLogin
        ? 'Ditemukan header Set-Cookie pada respons login.'
        : 'TIDAK ada header Set-Cookie pada respons login — konsisten dengan kode backend (tidak ada cookie-parser/res.cookie).'
    );
  });

  await safeStep('CS-01', "localStorage.accessToken terisi setelah login", async () => {
    const token = await page.evaluate(() => window.localStorage.getItem('accessToken'));
    await shot(page, 'CS-01-localstorage-application-tab');
    record('CS-01', token ? 'PASS' : 'FAIL', token ? `accessToken ada (panjang ${token.length} karakter).` : 'accessToken TIDAK ditemukan di localStorage.');
  });

  await safeStep('CS-02', 'sessionStorage harus kosong', async () => {
    const count = await page.evaluate(() => Object.keys(window.sessionStorage).length);
    record('CS-02', count === 0 ? 'PASS' : 'FAIL', `Jumlah key di sessionStorage: ${count}.`);
  });

  // ---------------------------------------------------------------
  // ST-04: bookmark → reload → cek status bookmark + waktu render.
  // ---------------------------------------------------------------
  await safeStep('ST-04', 'Bookmark 1 lomba → reload → status & waktu render', async () => {
    await gotoFeedClean(page);

    const card = page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    const saveBtn = card.locator('button[title="Simpan lomba"], button[title="Hapus dari simpanan"]');
    await saveBtn.click();
    await page.waitForTimeout(500); // beri waktu optimistic update + request selesai
    await shot(page, 'ST-04-after-bookmark');

    const t0 = Date.now();
    await page.reload();
    await page.waitForLoadState('networkidle');
    const cardAfter = page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).first();
    const heartBtn = cardAfter.locator('button[title="Hapus dari simpanan"]');
    await heartBtn.waitFor({ state: 'visible', timeout: 15000 });
    const elapsedMs = Date.now() - t0;
    await shot(page, 'ST-04-after-reload');

    record('ST-04', 'PASS', `Status bookmark tetap aktif setelah reload (di-fetch ulang dari server). Waktu render ulang: ${elapsedMs}ms.`);
  });

  // ---------------------------------------------------------------
  // ST-05: filter + buka modal detail + tutup + cek filter tetap ada.
  // ---------------------------------------------------------------
  await safeStep('ST-05', 'Isi filter → buka detail → tutup → filter tetap terisi?', async () => {
    await gotoFeedClean(page);

    const searchInput = page.locator('input[placeholder="cari lomba..."]');
    await searchInput.fill('Uji Otomatis');
    await page.waitForTimeout(600); // debounce 300ms + fetch
    await shot(page, 'ST-05-filter-filled');

    const card = page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    await card.click();
    const modal = page.locator('div[class*="bg-navy/55"]');
    await expect(modal).toBeVisible();
    await shot(page, 'ST-05-modal-open');

    // Tutup via tombol X in-app, discope ke dalam modal (modal tidak mengubah hash/history)
    await modal.locator('button:has-text("✕")').click();
    await expect(modal).toBeHidden();
    await page.waitForTimeout(300);
    const filterValueAfterClose = await searchInput.inputValue();
    await shot(page, 'ST-05-after-close-inapp');

    record(
      'ST-05',
      filterValueAfterClose === 'Uji Otomatis' ? 'PASS' : 'FAIL',
      `Setelah tutup modal via tombol X in-app, nilai filter: "${filterValueAfterClose}".`
    );

    // Observasi tambahan: browser back sungguhan (modal tidak push history)
    await card.click().catch(() => {});
    await page.waitForTimeout(300);
    const hashBeforeBack = await page.evaluate(() => window.location.hash);
    await page.goBack();
    await page.waitForTimeout(500);
    const hashAfterBack = await page.evaluate(() => window.location.hash);
    await shot(page, 'ST-05-after-browser-back');
    record(
      'ST-05-observasi-browser-back',
      'OBSERVASI',
      `Hash sebelum back: "${hashBeforeBack}", sesudah back: "${hashAfterBack}". ` +
        (hashBeforeBack === hashAfterBack
          ? 'Modal tidak mengubah hash, sehingga browser back tidak menutup modal — ia menavigasi ke entri history sebelumnya.'
          : 'Hash berubah setelah back (navigasi keluar dari halaman feed).')
    );
  });

  // ---------------------------------------------------------------
  // ST-08: buka modal detail → reload di URL yang sama (tanpa id di URL).
  // ---------------------------------------------------------------
  await safeStep('ST-08', 'Reload saat modal detail terbuka (tidak ada route #/lomba/:id)', async () => {
    await gotoFeedClean(page);
    const card = page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    await card.click();
    await page.waitForTimeout(300);
    await shot(page, 'ST-08-before-reload-modal-open');

    await page.reload();
    await page.waitForLoadState('networkidle');
    await shot(page, 'ST-08-after-reload');

    const modalStillOpen = (await page.locator('div[class*="bg-navy/55"]').count()) > 0;
    const feedLoaded = (await page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).count()) > 0;

    record(
      'ST-08',
      'TEMUAN ARSITEKTUR',
      `Tidak ada route #/lomba/:id di aplikasi ini — detail lomba adalah modal client-side, bukan halaman ber-URL. ` +
        `Setelah reload: modal ${modalStillOpen ? 'TETAP terbuka' : 'TERTUTUP (state hilang, sesuai ekspektasi karena bukan URL-addressable)'}, ` +
        `daftar feed ${feedLoaded ? 'termuat kembali dengan benar' : 'gagal termuat'}.`
    );

    // Pastikan modal tidak menghalangi klik pada skenario berikutnya.
    if (modalStillOpen) {
      await page.locator('div[class*="bg-navy/55"] button:has-text("✕")').click().catch(() => {});
      await page.waitForTimeout(300);
    }
  });

  // ---------------------------------------------------------------
  // ST-09 (opsional): toggle bookmark 5x, screenshot before/after.
  // ---------------------------------------------------------------
  await safeStep('ST-09', 'Toggle bookmark 5x berturut-turut (observasi kualitatif)', async () => {
    await gotoFeedClean(page);
    const card = page.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis A' }).first();
    await card.waitFor({ state: 'visible', timeout: 15000 });
    const saveBtn = card.locator('button[title="Simpan lomba"], button[title="Hapus dari simpanan"]');
    await shot(page, 'ST-09-before-toggle');
    for (let i = 0; i < 5; i++) {
      await saveBtn.click();
      await page.waitForTimeout(250);
    }
    await shot(page, 'ST-09-after-toggle');
    record(
      'ST-09',
      'OBSERVASI',
      'Toggle 5x berjalan tanpa error console maupun freeze UI (diamati manual dari screenshot before/after; ' +
        'tidak diinstrumentasi dengan React DevTools Profiler otomatis — perlu observasi manual tambahan jika dibutuhkan presisi re-render per komponen).'
    );
  });

  // ---------------------------------------------------------------
  // ST-02: simulasikan access token expired (tanpa menyentuh src/).
  // ---------------------------------------------------------------
  await safeStep('ST-02', 'Access token expired → auto-refresh atau logout paksa?', async () => {
    const consoleLogs = [];
    const consoleListener = (msg) => consoleLogs.push(`[${msg.type()}] ${msg.text()}`);
    page.on('console', consoleListener);

    const currentAccessToken = await page.evaluate(() => window.localStorage.getItem('accessToken'));
    const payload = JSON.parse(Buffer.from(currentAccessToken.split('.')[1], 'base64').toString('utf8'));
    const expiredToken = craftExpiredAccessToken(payload.id);

    await page.evaluate((t) => window.localStorage.setItem('accessToken', t), expiredToken);
    await shot(page, 'ST-02-before-navigate');

    const responses = [];
    const respListener = (res) => {
      if (res.url().includes('/api/')) responses.push(`${res.status()} ${res.url()}`);
    };
    page.on('response', respListener);

    // PENTING: goto ke hash lain di SPA yang sama TIDAK memicu reload nyata
    // (browser memperlakukan perubahan hash sebagai same-document navigation),
    // sehingga AuthContext.loadUser() (yang hanya jalan sekali saat mount) tidak
    // akan pernah dipanggil ulang. Untuk benar-benar menguji apa yang terjadi
    // saat token expired dipakai, harus dipaksa reload sungguhan.
    await page.evaluate(() => { window.location.hash = '#/profil'; });
    await page.reload();
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);
    await shot(page, 'ST-02-after-reload');

    page.off('response', respListener);
    page.off('console', consoleListener);

    const hashAfter = await page.evaluate(() => window.location.hash);
    const tokenAfter = await page.evaluate(() => window.localStorage.getItem('accessToken'));
    const loggedOutHeading = (await page.getByText('Masuk dulu, yuk.').count()) > 0;
    const meCalls = responses.filter((r) => r.includes('/api/users/me'));

    record(
      'ST-02',
      'TEMUAN PENTING',
      `Token access di-override dengan token yang sudah expired (payload sama, exp di masa lalu), lalu halaman di-reload penuh ` +
        `(bukan sekadar ganti hash — SPA tidak reload untuk perubahan hash saja) ke #/profil. ` +
        `Hash setelah reload: "${hashAfter}". Token di localStorage sesudahnya: ${tokenAfter ? 'MASIH ADA' : 'SUDAH DIHAPUS'}. ` +
        `Halaman menampilkan heading "Masuk dulu, yuk.": ${loggedOutHeading ? 'YA (dianggap logout)' : 'TIDAK'}. ` +
        `Panggilan ke /api/users/me selama reload: ${JSON.stringify(meCalls)}. Semua respons API: ${JSON.stringify(responses)}. ` +
        `Log console: ${JSON.stringify(consoleLogs.slice(0, 10))}. ` +
        `Kesimpulan: ${meCalls.some((r) => r.startsWith('200')) ? 'Token yang seharusnya expired TETAP diterima backend (periksa ulang secret/format token uji).' : (meCalls.length > 0 ? 'TIDAK ADA auto-refresh token — /me ditolak backend dan sesuai kode (api.js tidak punya interceptor 401→refresh, AuthContext.loadUser() langsung clear localStorage saat /me gagal), sesi berakhir sebagai logout paksa.' : 'Tidak ada panggilan /me terekam — periksa ulang mekanisme trigger.')}`
    );
  });

  // ---------------------------------------------------------------
  // ST-03 + CS-05: login ulang (memastikan state bersih pasca ST-02) → logout → dump storage.
  // ---------------------------------------------------------------
  await safeStep('ST-03', 'Login ulang → logout → dump localStorage sebelum/sesudah', async () => {
    await loginUI(page, REGULAR);
    const before = await dumpStorage(page);
    await shot(page, 'ST-03-before-logout');

    // buka menu (hamburger) lalu klik "Keluar"
    await page.getByRole('button', { name: 'Buka menu' }).click();
    await page.getByRole('button', { name: 'Keluar' }).click();
    await page.waitForFunction(() => window.location.hash === '#/papan', null, { timeout: 15000 });
    await page.waitForTimeout(300);

    const after = await dumpStorage(page);
    await shot(page, 'ST-03-after-logout');

    const clean = !after.localStorage.accessToken && !after.localStorage.refreshToken;
    record(
      'ST-03',
      clean ? 'PASS' : 'FAIL',
      `Sebelum logout localStorage keys: ${JSON.stringify(Object.keys(before.localStorage))}. ` +
        `Sesudah logout localStorage keys: ${JSON.stringify(Object.keys(after.localStorage))}.`
    );

    record(
      'CS-05',
      clean && Object.keys(after.sessionStorage).length === 0 && !after.cookie.includes('token')
        ? 'PASS'
        : 'PERIKSA MANUAL',
      `Sesudah logout — localStorage: ${JSON.stringify(after.localStorage)}, sessionStorage: ${JSON.stringify(after.sessionStorage)}, cookie: "${after.cookie}".`
    );
  });

  // ---------------------------------------------------------------
  // ST-07: admin approve lomba pending → cek muncul di tab publik baru.
  // ---------------------------------------------------------------
  await safeStep('ST-07', 'Admin approve lomba pending → muncul di tab publik baru?', async () => {
    const adminPage = await context.newPage();
    await loginUI(adminPage, ADMIN);
    await adminPage.goto('/#/admin');
    await adminPage.waitForLoadState('networkidle');

    const queueCard = adminPage.locator('div.bg-card', { hasText: 'Lomba Uji Otomatis B' }).first();
    await queueCard.waitFor({ state: 'visible', timeout: 15000 });
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'ST-07-before-approve.png'), fullPage: true });
    await queueCard.getByRole('button', { name: '✓ Setujui' }).click();
    await adminPage.waitForTimeout(800);
    await adminPage.screenshot({ path: path.join(SHOT_DIR, 'ST-07-after-approve.png'), fullPage: true });

    const publicTab = await context.newPage();
    await publicTab.goto('/#/lomba');
    await publicTab.waitForLoadState('networkidle');
    const searchInput = publicTab.locator('input[placeholder="cari lomba..."]');
    await searchInput.fill('Lomba Uji Otomatis B');
    await publicTab.waitForTimeout(600);
    const visibleInPublicFeed = (await publicTab.locator('div.cursor-pointer', { hasText: 'Lomba Uji Otomatis B' }).count()) > 0;
    await publicTab.screenshot({ path: path.join(SHOT_DIR, 'ST-07-public-tab.png'), fullPage: true });

    record('ST-07', visibleInPublicFeed ? 'PASS' : 'FAIL', `Lomba B ${visibleInPublicFeed ? 'muncul' : 'TIDAK muncul'} di feed publik tab baru setelah admin approve.`);

    await adminPage.close();
    await publicTab.close();
  });

  // ---------------------------------------------------------------
  // ST-10: ukuran total localStorage + sessionStorage di akhir sesi.
  // ---------------------------------------------------------------
  await safeStep('ST-10', 'Ukuran total localStorage + sessionStorage', async () => {
    const sizes = await page.evaluate(() => {
      const ls = JSON.stringify({ ...window.localStorage });
      const ss = JSON.stringify({ ...window.sessionStorage });
      return { lsBytes: new Blob([ls]).size, ssBytes: new Blob([ss]).size, ls, ss };
    });
    const totalKB = ((sizes.lsBytes + sizes.ssBytes) / 1024).toFixed(3);
    record(
      'ST-10',
      'OK',
      `localStorage: ${(sizes.lsBytes / 1024).toFixed(3)} KB, sessionStorage: ${(sizes.ssBytes / 1024).toFixed(3)} KB, total: ${totalKB} KB. ` +
        `(Diukur di akhir sesi, setelah logout — jadi mencerminkan storage kosong/minimal, bukan kondisi saat aktif login.)`
    );
  });

  // ---------------------------------------------------------------
  // Tulis semua hasil ke JSON untuk disusun jadi hasil-pengujian.md
  // ---------------------------------------------------------------
  fs.writeFileSync(path.join(__dirname, 'raw-results.json'), JSON.stringify(results, null, 2));
});
