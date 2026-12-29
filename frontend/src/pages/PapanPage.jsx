import React, { useEffect, useMemo, useState } from 'react';
import { CompetitionService } from '../services/competitionService';
import { UserService } from '../services/userService';
import { extractErrorMessage } from '../services/errorUtils';
import { decorateCompetition, parseHash } from '../utils/format';
import TicketCard from '../components/TicketCard';
import CompetitionModal from '../components/CompetitionModal';

const PREVIEW_COUNT = 4;

export default function PapanPage({ hash }) {
  const [items, setItems] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [deepLinkedItem, setDeepLinkedItem] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const [compResult, lbResult] = await Promise.all([
          CompetitionService.getAll({ size: PREVIEW_COUNT + 1 }),
          UserService.getLeaderboard().catch(() => []),
        ]);
        if (!cancelled) {
          setItems(compResult.data || []);
          setLeaderboard(Array.isArray(lbResult) ? lbResult.slice(0, 5) : []);
        }
      } catch (err) {
        if (!cancelled) setError(extractErrorMessage(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  // Dukung deep link dari notifikasi: #/papan?competition=<id>
  useEffect(() => {
    const { params } = parseHash(hash);
    const compId = params.get('competition');
    if (!compId) return;
    let cancelled = false;
    setOpenId(compId);
    const foundLocally = items.find((c) => c.id === compId);
    if (foundLocally) {
      setDeepLinkedItem(null);
      return;
    }
    CompetitionService.getById(compId)
      .then((item) => {
        if (!cancelled) setDeepLinkedItem(item);
      })
      .catch(() => {
        if (!cancelled) setDeepLinkedItem(null);
      });
    return () => { cancelled = true; };
  }, [hash, items]);

  const decorated = useMemo(() => items.map(decorateCompetition), [items]);
  const featured = decorated.find((c) => c.days >= 0) || decorated[0] || null;
  const preview = decorated.filter((c) => c.id !== featured?.id).slice(0, PREVIEW_COUNT);
  const openItem = useMemo(() => {
    if (!openId) return null;
    const local = decorated.find((c) => c.id === openId);
    if (local) return local;
    if (deepLinkedItem && deepLinkedItem.id === openId) return decorateCompetition(deepLinkedItem);
    return null;
  }, [decorated, deepLinkedItem, openId]);

  const closeModal = () => {
    setOpenId(null);
    setDeepLinkedItem(null);
    const { path, params } = parseHash(hash);
    if (params.has('competition')) {
      window.location.hash = path;
    }
  };

  return (
    <>
      <section className="max-w-[1180px] mx-auto w-full px-6 pt-12 pb-9">
        <div className="flex items-center gap-2 font-mono text-xs tracking-[.12em] uppercase text-red mb-3.5">
          <span className="w-[7px] h-[7px] bg-red rounded-full" />
          Deadline terdekat minggu ini
        </div>
        <h1 className="m-0 mb-4 font-serif font-semibold text-[clamp(32px,5vw,54px)] leading-[1.05] tracking-tight max-w-[720px] text-navy">
          Semua lomba kampus, dalam satu papan.
        </h1>
        <p className="m-0 mb-7 text-base text-muted max-w-[560px]">
          Cari lomba sesuai minatmu, cek deadline pendaftaran, dan langsung ambil &quot;tiket&quot;-nya sebelum kehabisan waktu.
        </p>

        {featured && !loading && (
          <TicketCard item={featured} featured onOpen={() => setOpenId(featured.id)} />
        )}
      </section>

      <section className="max-w-[1180px] mx-auto w-full px-6 pb-20 flex-1">
        <div className="flex items-center justify-between gap-3.5 flex-wrap border-t-[1.5px] border-dashed border-line pt-5 mb-5">
          <h2 className="m-0 font-serif font-semibold text-2xl text-navy">Daftar Lomba</h2>
          <span className="font-mono text-xs text-muted">Deadline Terdekat</span>
        </div>

        {error && (
          <div className="text-center py-10 border-[1.5px] border-dashed border-red rounded-[4px] text-red mb-6">{error}</div>
        )}

        {!loading && !error && preview.length === 0 && (
          <div className="text-center py-16 px-5 border-[1.5px] border-dashed border-line rounded-[4px]">
            <div className="font-serif text-xl mb-2 text-navy">Belum ada lomba yang tayang.</div>
            <p className="m-0 text-muted text-sm">Jadilah yang pertama mengunggah lomba!</p>
          </div>
        )}

        {loading ? (
          <div className="text-center py-16 font-mono text-sm text-muted">Memuat lomba…</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            {preview.map((item) => (
              <TicketCard key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
            ))}
          </div>
        )}

        {!loading && preview.length > 0 && (
          <div className="text-center mt-9">
            <a
              href="#/lomba"
              className="inline-block font-mono text-xs tracking-[.04em] uppercase px-6 py-3.5 border-[1.5px] border-navy rounded-[3px] bg-navy text-cream hover:bg-green hover:border-green transition-colors no-underline"
            >
              Lihat Lomba Lainnya →
            </a>
          </div>
        )}

        {leaderboard.length > 0 && (
          <div className="mt-14 border-t-[1.5px] border-dashed border-line pt-7">
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
              <h2 className="m-0 font-serif font-semibold text-2xl text-navy">Kontributor Teraktif</h2>
              <span className="font-mono text-[11px] uppercase tracking-[.06em] text-muted">Berdasarkan lomba disetujui</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {leaderboard.map((entry, idx) => (
                <div key={entry.username} className="bg-card border-[1.5px] border-navy rounded-[4px] px-4 py-3.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] uppercase text-muted">#{idx + 1} · {entry.role}</div>
                    <div className="font-serif font-semibold text-sm text-navy truncate">{entry.firstName} {entry.lastName}</div>
                    <div className="font-mono text-[11px] text-muted truncate">@{entry.username}</div>
                  </div>
                  <span className="font-mono text-sm font-semibold text-green shrink-0">{entry.approvedCount}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {openItem && <CompetitionModal item={openItem} onClose={closeModal} />}
    </>
  );
}
