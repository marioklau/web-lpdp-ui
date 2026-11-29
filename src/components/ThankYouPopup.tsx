import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Heart, Pause, Play, X } from 'lucide-react';

const STORAGE_KEY = 'lpdp-thanks-popup-seen';

const slides = [
  {
    src: '/thanks/thanks1.jpg',
    alt: 'Poster terima kasih untuk seluruh keluarga besar LPDP UI',
    caption: 'Terima kasih untuk seluruh keluarga besar LPDP UI',
  },
  {
    src: '/thanks/thanks-2.jpg',
    alt: 'Poster terima kasih telah menemani Sutan dalam masa kampanye',
    caption: 'Terima kasih telah menemani Sutan dalam masa kampanye',
  },
  {
    src: '/thanks/pemilihan.jpeg',
    alt: 'Hasil resmi Pemilihan Lurah Awardee LPDP UI 2026',
    caption: 'Hasil resmi Pemilihan Lurah Awardee LPDP UI 2026',
  },
];

export default function ThankYouPopup() {
  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(
    () => !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  const dialogRef = useRef<HTMLDivElement>(null);
  const dragStart = useRef<number | null>(null);

  const close = useCallback(() => {
    setOpen(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      /* ignore storage failures */
    }
  }, []);

  const goTo = useCallback((next: number) => {
    setIndex(((next % slides.length) + slides.length) % slides.length);
  }, []);

  const prev = useCallback(() => goTo(index - 1), [goTo, index]);
  const next = useCallback(() => goTo(index + 1), [goTo, index]);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(STORAGE_KEY) === '1';
    } catch {
      seen = false;
    }
    if (seen) return;
    const timer = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.focus();

    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
      if (event.key === 'ArrowLeft') prev();
      if (event.key === 'ArrowRight') next();
    };
    document.addEventListener('keydown', handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKey);
    };
  }, [open, close, prev, next]);

  useEffect(() => {
    if (!open || paused || !playing) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % slides.length), 5500);
    return () => window.clearInterval(timer);
  }, [open, paused, playing, index]);

  if (!open) return null;

  const active = slides[index];

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-navy-950/80 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="thanks-popup-title"
      onClick={close}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="relative flex max-h-[calc(100svh-1.5rem)] w-full max-w-3xl animate-fade-up flex-col overflow-hidden rounded-3xl border border-gold-400/25 bg-navy-950 shadow-card outline-none"
        onClick={(event) => event.stopPropagation()}
        onMouseEnter={() => setPaused(true)}
        onMouseLeave={() => setPaused(false)}
      >
        <div className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full bg-gold-400/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-28 -left-20 h-64 w-64 rounded-full bg-navy-500/25 blur-3xl" />

        <button
          type="button"
          onClick={close}
          className="absolute right-3 top-3 z-20 grid h-9 w-9 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 transition hover:bg-white/20"
          aria-label="Tutup popup terima kasih"
        >
          <X className="h-5 w-5" />
        </button>

        <header className="relative z-10 px-6 pb-4 pt-6 text-center sm:px-10 sm:pt-7">
          <span className="inline-flex items-center gap-2 rounded-full bg-gold-400/15 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.22em] text-gold-300 ring-1 ring-gold-400/30">
            <Heart className="h-3 w-3 fill-gold-300" aria-hidden="true" />
            Ucapan Terima Kasih
          </span>
          <h2
            id="thanks-popup-title"
            className="mt-3 font-serif text-2xl font-semibold leading-tight text-white sm:text-3xl"
          >
            Terima kasih, keluarga besar LPDP UI
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-navy-300">
            Terima kasih atas kepercayaan, dukungan, dan doa yang telah diberikan. Geser untuk
            melihat poster lainnya.
          </p>
        </header>

        <div
          className="relative z-10 min-h-0 flex-1"
          aria-roledescription="carousel"
          aria-label="Poster ucapan terima kasih"
          onPointerDown={(event) => {
            dragStart.current = event.clientX;
          }}
          onPointerUp={(event) => {
            if (dragStart.current === null) return;
            const delta = event.clientX - dragStart.current;
            dragStart.current = null;
            if (Math.abs(delta) < 48) return;
            if (delta < 0) next();
            else prev();
          }}
          onPointerCancel={() => {
            dragStart.current = null;
          }}
        >
          <div className="relative mx-auto h-[50svh] max-h-[620px] min-h-[280px] w-full max-w-xl overflow-hidden sm:h-[58svh]">
            <div
              className="flex h-full transition-transform duration-500 ease-out"
              style={{ transform: `translateX(-${index * 100}%)` }}
            >
              {slides.map((slide, slideIndex) => (
                <div
                  key={slide.src}
                  className="flex h-full w-full shrink-0 items-center justify-center px-4 py-2 sm:px-6"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${slideIndex + 1} dari ${slides.length}`}
                  aria-hidden={slideIndex !== index}
                >
                  <img
                    src={slide.src}
                    alt={slide.alt}
                    loading={slideIndex === 0 ? 'eager' : 'lazy'}
                    draggable={false}
                    className="max-h-full max-w-full select-none rounded-2xl border border-white/10 object-contain shadow-card"
                  />
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={prev}
              className="absolute left-2 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-navy-950/80 text-white ring-1 ring-white/20 transition hover:bg-gold-400 hover:text-navy-900 sm:grid"
              aria-label="Poster sebelumnya"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              type="button"
              onClick={next}
              className="absolute right-2 top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 place-items-center rounded-full bg-navy-950/80 text-white ring-1 ring-white/20 transition hover:bg-gold-400 hover:text-navy-900 sm:grid"
              aria-label="Poster berikutnya"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        </div>

        <footer className="relative z-10 border-t border-white/10 px-5 py-4">
          <p className="mb-3 truncate text-center text-xs font-medium text-navy-200">
            {active.caption}
          </p>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
            <div className="flex items-center gap-2 justify-self-start">
              <button
                type="button"
                onClick={() => setPlaying((current) => !current)}
                className="grid h-7 w-7 place-items-center rounded-full bg-white/10 text-white ring-1 ring-white/15 transition hover:bg-white/20"
                aria-label={playing ? 'Jeda carousel' : 'Putar carousel'}
              >
                {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              </button>
              <span className="text-xs font-semibold tabular-nums text-gold-300">
                {index + 1} / {slides.length}
              </span>
            </div>
            <div className="flex items-center gap-2" role="tablist" aria-label="Pilih poster">
              {slides.map((slide, slideIndex) => (
                <button
                  key={slide.src}
                  type="button"
                  role="tab"
                  aria-selected={slideIndex === index}
                  aria-label={`Poster ${slideIndex + 1}: ${slide.caption}`}
                  onClick={() => goTo(slideIndex)}
                  className={`h-2 rounded-full transition-all ${
                    slideIndex === index
                      ? 'w-6 bg-gold-400'
                      : 'w-2 bg-white/25 hover:bg-white/50'
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={close}
              className="justify-self-end text-xs font-semibold text-navy-300 transition hover:text-white"
            >
              Tutup
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
