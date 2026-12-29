import React, { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { decorateCompetition } from '../utils/format';
import TicketCard from '../components/TicketCard';
import CompetitionModal from '../components/CompetitionModal';

export default function TersimpanPage() {
  const { isLoggedIn, loading: authLoading, savedIds, savedItems, savedLoading, refreshSaved } = useAuth();
  const [openId, setOpenId] = useState(null);

  useEffect(() => {
    if (isLoggedIn) refreshSaved();
  }, [isLoggedIn, refreshSaved]);

  const decorated = useMemo(() => {
    return savedItems
      .filter((c) => savedIds.has(c.id))
      .map(decorateCompetition);
  }, [savedItems, savedIds]);

  const openItem = decorated.find((c) => c.id === openId) || null;

  if (authLoading) {
    return <section className="max-w-[1180px] mx-auto w-full px-6 py-16 flex-1 text-center font-mono text-sm text-muted">Memuat sesi…</section>;
  }

  if (!isLoggedIn) {
    return (
      <section className="max-w-[560px] mx-auto w-full px-6 py-16 flex-1 text-center">
        <h1 className="font-serif font-semibold text-3xl text-navy mb-3">Masuk dulu, yuk.</h1>
        <p className="text-muted mb-6">Masuk untuk melihat lomba yang kamu simpan.</p>
        <a href="#/auth" className="inline-block font-mono text-xs tracking-[.04em] uppercase px-6 py-3.5 border-none rounded-[3px] bg-navy text-cream hover:bg-green transition-colors">
          Masuk / Daftar
        </a>
      </section>
    );
  }

  return (
    <section className="max-w-[1180px] mx-auto w-full px-6 py-12 flex-1">
      <h1 className="m-0 mb-2 font-serif font-semibold text-[34px] text-navy">Lomba Tersimpan</h1>
      <p className="m-0 mb-7 text-muted">Lomba yang kamu simpan untuk dilihat lagi nanti.</p>

      {savedLoading && decorated.length === 0 && (
        <div className="text-center py-16 font-mono text-sm text-muted">Memuat lomba tersimpan…</div>
      )}

      {!savedLoading && decorated.length === 0 && (
        <div className="text-center py-16 px-5 border-[1.5px] border-dashed border-line rounded-[4px]">
          <div className="font-serif text-xl mb-2 text-navy">Belum ada lomba tersimpan.</div>
          <p className="m-0 text-muted text-sm">
            Klik ikon ♡ di kartu lomba pada <a href="#/papan" className="underline text-navy">Papan Lomba</a> untuk menyimpannya di sini.
          </p>
        </div>
      )}

      {decorated.length > 0 && (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-5">
          {decorated.map((item) => (
            <TicketCard key={item.id} item={item} onOpen={() => setOpenId(item.id)} />
          ))}
        </div>
      )}

      {openItem && <CompetitionModal item={openItem} onClose={() => setOpenId(null)} />}
    </section>
  );
}
