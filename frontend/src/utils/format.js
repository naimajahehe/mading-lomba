/**
 * Selisih hari kalender lokal dari hari ini ke `dateStr`.
 * - Hari ini  => 0  ("Hari ini")
 * - Besok     => 1  ("H-1")
 * - Kemarin   => -1 ("Tutup")
 */
export function daysUntil(dateStr) {
  if (!dateStr) return null;
  const today = new Date();
  const target = new Date(dateStr);
  if (Number.isNaN(target.getTime())) return null;
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const targetMidnight = new Date(target.getFullYear(), target.getMonth(), target.getDate());
  return Math.round((targetMidnight - todayMidnight) / 86400000);
}

/** Konversi Date/ISO string ke YYYY-MM-DD menggunakan tanggal kalender lokal (hindari pergeseran UTC). */
export function toLocalISODate(dateInput) {
  if (!dateInput) return null;
  const d = dateInput instanceof Date ? dateInput : new Date(dateInput);
  if (Number.isNaN(d.getTime())) return null;
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Format tanggal gaya Indonesia, mis. "24 Juli 2026". */
export function formatDateID(dateStr) {
  if (!dateStr) return '-';
  return new Date(dateStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
}

/** Label + warna + sublabel "stub" tiket berdasarkan jumlah hari tersisa. */
export function stubFor(days) {
  if (days === null || days === undefined) return { text: '-', color: '#4A5670', sub: '' };
  if (days < 0) return { text: 'Tutup', color: '#4A5670', sub: 'sudah ditutup' };
  if (days === 0) return { text: 'Hari ini', color: '#C0453A', sub: 'menuju tutup' };
  if (days <= 3) return { text: 'H-' + days, color: '#C0453A', sub: 'menuju tutup' };
  if (days <= 10) return { text: 'H-' + days, color: '#1E2A45', sub: 'menuju tutup' };
  return { text: 'H-' + days, color: '#5F7D6B', sub: 'menuju tutup' };
}

/** Helper terpusat untuk melengkapi objek lomba dengan field tampilan kartu & modal. */
export function decorateCompetition(c) {
  if (!c) return null;
  const days = daysUntil(c.registrationDeadline);
  const stub = stubFor(days);
  return {
    ...c,
    days,
    stubText: stub.text,
    stubColor: stub.color,
    stubSub: stub.sub,
    deadlineFmt: formatDateID(c.registrationDeadline),
    eventFmt: c.eventDate ? formatDateID(c.eventDate) : 'Belum ditentukan',
  };
}

/**
 * Sanitasi URL sebelum dipasang ke `<a href>` — hanya izinkan protokol http:// atau https://
 * untuk mencegah Stored XSS melalui `javascript:` atau `data:`.
 */
export function safeHref(url) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
}

/** Parse path dan URLSearchParams dari window.location.hash (mis. "#/papan?competition=123"). */
export function parseHash(rawHash = typeof window !== 'undefined' ? window.location.hash : '#/papan') {
  const normalized = rawHash || '#/papan';
  const [path, query = ''] = normalized.split('?');
  return { path: path || '#/papan', params: new URLSearchParams(query) };
}

export function initials(name) {
  if (!name) return 'U';
  return name
    .split(' ')
    .filter(Boolean)
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export const CATEGORY_LABELS = {
  akademik: 'Akademik',
  teknologi: 'IT & Teknologi',
  seni: 'Seni & Kreatif',
  olahraga: 'Olahraga',
  bisnis: 'Bisnis',
  lainnya: 'Lainnya',
};

export function categoryLabel(cat) {
  return CATEGORY_LABELS[cat] || cat;
}

export const FEE_LABELS = { gratis: 'Gratis', berbayar: 'Berbayar' };
export const FORMAT_LABELS = { online: 'Online', offline: 'Offline', hybrid: 'Hybrid' };
export const LEVEL_LABELS = { kampus: 'Kampus', regional: 'Regional', nasional: 'Nasional', internasional: 'Internasional' };
export const VERIFIED_ROLES = ['admin', 'dosen', 'ukm'];

export function feeLabel(v) {
  return FEE_LABELS[v] || v;
}
export function formatLabel(v) {
  return FORMAT_LABELS[v] || v;
}
export function levelLabel(v) {
  return LEVEL_LABELS[v] || v;
}
export function isVerifiedOrganizer(role) {
  return VERIFIED_ROLES.includes(role);
}
