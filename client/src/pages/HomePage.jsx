import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../lib/api';
import ProductCard from '../components/ProductCard';
import Reveal from '../components/Reveal';
import HeroVisualFallback from '../components/HeroVisualFallback';
import { canRender3D, prefersReducedMotion } from '../lib/device';

// 3D ball is lazy-loaded: it never ships in the initial JS bundle and
// never mounts on weak devices or when the user prefers reduced motion.
const Hero3D = lazy(() => import('../components/Hero3D'));

const WORD = 'SPORTOUCH';

export default function HomePage() {
  const { t } = useLanguage();

  const SPORTS = [
    {
      id: 'football',
      ball: 'football',
      index: '01',
      kicker: t('home.sportFootballKicker'),
      name: t('home.sportFootballName'),
      line: t('home.sportFootballLine'),
      cta: t('home.sportFootballCta'),
      href: '/catalogue?sport=football',
      accent: 'text-pitch-600',
    },
    {
      id: 'basketball',
      ball: 'basketball',
      index: '02',
      kicker: t('home.sportBasketballKicker'),
      name: t('home.sportBasketballName'),
      line: t('home.sportBasketballLine'),
      cta: t('home.sportBasketballCta'),
      href: '/catalogue?q=basketball',
      accent: 'text-solar-600',
    },
    {
      id: 'tennis',
      ball: 'tennis',
      index: '03',
      kicker: t('home.sportTennisKicker'),
      name: t('home.sportTennisName'),
      line: t('home.sportTennisLine'),
      cta: t('home.sportTennisCta'),
      href: '/catalogue?sport=padel-tennis',
      accent: 'text-pitch-600',
    },
  ];

  const GALLERIES = [
    {
      key: 'new',
      title: t('home.newTitle'),
      subtitle: t('home.newSubtitle'),
      url: '/api/products?limit=8&sort=recent',
      href: '/catalogue?sort=recent',
    },
    {
      key: 'offers',
      title: t('home.offersTitle'),
      subtitle: t('home.offersSubtitle'),
      url: '/api/products?limit=8&sort=price_asc',
      href: '/catalogue?sort=price_asc',
    },
    {
      key: 'best',
      title: t('home.bestTitle'),
      subtitle: t('home.bestSubtitle'),
      url: '/api/products?limit=8&sort=popular',
      href: '/catalogue',
    },
  ];

  const [galleries, setGalleries] = useState({ new: [], offers: [], best: [] });
  const [galleryError, setGalleryError] = useState(false);
  const [show3D, setShow3D] = useState(false);
  const [activeSport, setActiveSport] = useState(0);

  const storyRef = useRef(null);
  const panelRefs = useRef([]);
  const ballStateRef = useRef({ progress: 0, index: 0 });
  const lastIndexRef = useRef(-1);
  const reduceMotion = prefersReducedMotion();

  // Track scroll progress through the sport story without re-rendering the page.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const story = storyRef.current;
      if (!story) return;
      const rect = story.getBoundingClientRect();
      const viewport = window.innerHeight || 1;
      const total = Math.max(1, rect.height - viewport);
      const progress = Math.min(1, Math.max(0, -rect.top / total));

      const mid = viewport * 0.5;
      let index = 0;
      let best = Infinity;
      panelRefs.current.forEach((el, i) => {
        if (!el) return;
        const r = el.getBoundingClientRect();
        const distance = Math.abs((r.top + r.bottom) / 2 - mid);
        if (distance < best) {
          best = distance;
          index = i;
        }
      });

      ballStateRef.current.progress = progress;
      ballStateRef.current.index = index;
      if (index !== lastIndexRef.current) {
        lastIndexRef.current = index;
        setActiveSport(index);
      }
    };

    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  // Mount the 3D scene on first interaction, or after load + 3 s idle,
  // so initial paint and main thread stay light.
  useEffect(() => {
    if (reduceMotion || !canRender3D()) {
      setShow3D(false);
      return undefined;
    }
    let cancelled = false;
    let timerId;
    let idleId;
    let started = false;

    const start = () => {
      if (cancelled || started) return;
      started = true;
      setShow3D(true);
      cleanup();
    };

    const events = ['scroll', 'pointerdown', 'touchstart', 'keydown', 'mousemove'];
    const onInteract = () => start();
    events.forEach((ev) => window.addEventListener(ev, onInteract, { passive: true }));

    const cleanup = () => {
      events.forEach((ev) => window.removeEventListener(ev, onInteract));
    };

    const armIdleLoad = () => {
      if (cancelled || started) return;
      timerId = window.setTimeout(() => {
        if (cancelled || started) return;
        if (typeof window.requestIdleCallback === 'function') {
          idleId = window.requestIdleCallback(start, { timeout: 1200 });
        } else {
          start();
        }
      }, 3000);
    };

    if (document.readyState === 'complete') armIdleLoad();
    else window.addEventListener('load', armIdleLoad, { once: true });

    return () => {
      cancelled = true;
      cleanup();
      window.removeEventListener('load', armIdleLoad);
      if (timerId !== undefined) window.clearTimeout(timerId);
      if (idleId !== undefined && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
    };
  }, [reduceMotion]);

  // Three horizontal galleries: new items, offers and best sellers.
  useEffect(() => {
    let active = true;
    Promise.allSettled(GALLERIES.map((gallery) => apiRequest(gallery.url))).then((results) => {
      if (!active) return;
      const next = { new: [], offers: [], best: [] };
      let anyOk = false;
      results.forEach((res, i) => {
        if (res.status === 'fulfilled') {
          anyOk = true;
          next[GALLERIES[i].key] = res.value.products || [];
        }
      });
      setGalleries(next);
      setGalleryError(!anyOk);
    });
    return () => {
      active = false;
    };
  }, []);

  const activeBall = SPORTS[activeSport]?.ball || 'football';

  return (
    <div className="overflow-x-clip">
      <a href="#boutique" className="skip-link">
        {t('home.skipToShop')}
      </a>

      {/* 1. Hero with letter-by-letter SPORTOUCH headline */}
      <section className="mx-auto flex min-h-[calc(100svh-4rem)] max-w-7xl flex-col justify-between px-5 pb-8 pt-8 sm:px-8 sm:pb-10 sm:pt-10 lg:px-12">
        <div className="flex items-center justify-between gap-4 text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-500">
          <span className="inline-flex items-center gap-2">
            <span className="h-1.5 w-1.5 rounded-full bg-solar-500" aria-hidden="true" />
            {t('home.marketplace')}
          </span>
          <span className="hidden sm:inline">{t('home.threeDecimals')}</span>
        </div>

        <div className="py-8 sm:py-12">
          <h1
            aria-label="Sportouch"
            className="font-display whitespace-nowrap text-[clamp(2.6rem,14vw,12rem)] font-black uppercase leading-[0.82] tracking-[-0.045em] text-ink-950"
          >
            {WORD.split('').map((letter, i) => (
              <span
                key={`${letter}-${i}`}
                aria-hidden="true"
                className="hero-letter"
                style={{ animationDelay: `${i * 55}ms` }}
              >
                {letter}
              </span>
            ))}
          </h1>

          <div className="mt-8 flex flex-col gap-7 border-t border-ink-950/15 pt-6 sm:mt-10 lg:flex-row lg:items-end lg:justify-between">
            <p className="font-display max-w-xl text-2xl font-medium leading-snug text-ink-900 sm:text-3xl">
              {t('home.heroLine1')}
              <br />
              {t('home.heroLine2')}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a href="#boutique" className="btn-primary !px-6 !py-3 text-sm">
                {t('home.goToShop')}
                <ArrowDown className="h-4 w-4" />
              </a>
              <Link to="/devenir-vendeur" className="btn-secondary !px-6 !py-3 text-sm">
                {t('home.becomeSeller')}
                <ArrowUpRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-500">
          <span>{t('home.newAndUsed')}</span>
          <a href="#sports" className="inline-flex items-center gap-2 transition hover:text-ink-950">
            {t('home.scroll')}
            <ArrowDown className="h-3.5 w-3.5" />
          </a>
        </div>
      </section>

      {/* 2 & 3. Scroll story: one sticky 3D ball + one full-screen panel per sport */}
      <section id="sports" ref={storyRef} aria-label={t('home.sports')} className="relative scroll-mt-16">
        <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
          <div className="sticky top-0 flex h-[100svh] items-start justify-center pt-[12vh] lg:items-center lg:justify-end lg:pr-[7%]">
            <div className="relative h-[56vmin] w-[56vmin] max-h-[330px] max-w-[330px] sm:max-h-[380px] sm:max-w-[380px] lg:h-[50vmin] lg:w-[50vmin] lg:max-h-[520px] lg:max-w-[520px]">
              <div className="absolute inset-[-5%] rounded-full border border-ink-950/10" />
              <div className="absolute inset-[10%] rounded-full bg-solar-200/25" />
              <Suspense fallback={<HeroVisualFallback sport={activeBall} />}>
                {show3D ? (
                  <div className="hero-3d-enter relative h-full w-full">
                    <Hero3D stateRef={ballStateRef} />
                  </div>
                ) : (
                  <HeroVisualFallback sport={activeBall} />
                )}
              </Suspense>
            </div>
          </div>
        </div>

        <div className="relative z-10">
          {SPORTS.map((sport, i) => (
            <article
              key={sport.id}
              ref={(el) => {
                panelRefs.current[i] = el;
              }}
              aria-labelledby={`sport-${sport.id}`}
              className="mx-auto flex min-h-[100svh] max-w-7xl flex-col justify-end px-5 pb-16 pt-[58vh] sm:px-8 sm:pb-20 lg:justify-center lg:px-12 lg:pb-16 lg:pt-16"
            >
              <div className="lg:max-w-[54%]">
                <Reveal>
                  <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-500">
                    <span className={sport.accent}>{sport.index}</span>
                    <span className="h-px w-10 bg-ink-950/20" aria-hidden="true" />
                    {sport.kicker}
                  </div>
                  <h2
                    id={`sport-${sport.id}`}
                    className="font-display mt-3 text-[clamp(3rem,13vw,7.5rem)] font-black leading-[0.86] tracking-tight text-ink-950"
                  >
                    {sport.name}
                  </h2>
                  <p className="mt-5 max-w-md text-base leading-relaxed text-ink-700 sm:text-lg">{sport.line}</p>
                  <Link
                    to={sport.href}
                    className="group mt-7 inline-flex items-center gap-2.5 rounded-full bg-ink-950 px-6 py-3 text-sm font-semibold text-cream-50 transition duration-200 hover:bg-solar-500 hover:text-ink-950 active:scale-[0.97]"
                  >
                    {sport.cta}
                    <ArrowUpRight className="h-4 w-4 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
                  </Link>
                </Reveal>
              </div>
            </article>
          ))}
        </div>
      </section>

      {/* 4. Horizontal galleries: new items, offers, best sellers */}
      <section id="boutique" className="scroll-mt-20 border-t border-ink-950/10 bg-cream-50/60 py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
          <Reveal className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="eyebrow">
                <span className="h-1.5 w-1.5 rounded-full bg-solar-500" aria-hidden="true" />
                {t('home.shopSection')}
              </p>
              <h2 className="font-display mt-4 max-w-2xl text-[clamp(2.4rem,7vw,5rem)] font-black leading-[0.9] tracking-tight text-ink-950">
                {t('home.shopTitle')}
              </h2>
            </div>
            <Link
              to="/catalogue"
              className="group inline-flex shrink-0 items-center gap-2 text-xs font-semibold uppercase tracking-[0.16em] text-ink-950 transition hover:text-solar-700"
            >
              {t('home.allCatalog')}
              <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
            </Link>
          </Reveal>

          {GALLERIES.map((gallery) => {
            const items = galleries[gallery.key] || [];
            if (items.length === 0) return null;
            return (
              <div key={gallery.key} className="mt-12 sm:mt-16">
                <Reveal className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h3 className="font-display text-3xl font-bold leading-none text-ink-950 sm:text-4xl">
                      {gallery.title}
                    </h3>
                    <p className="mt-2 text-sm text-ink-600">{gallery.subtitle}</p>
                  </div>
                  <Link
                    to={gallery.href}
                    className="group inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-600 transition hover:text-ink-950"
                  >
                    {t('home.seeAll')}
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-1" />
                  </Link>
                </Reveal>
                <div className="gallery-scroll -mx-5 mt-6 flex snap-x snap-mandatory gap-4 overflow-x-auto px-5 pb-4 sm:mx-0 sm:px-0">
                  {items.map((product) => (
                    <div key={product.id} className="w-[74vw] max-w-[280px] shrink-0 snap-start sm:w-[46vw] lg:w-[280px]">
                      <ProductCard product={product} />
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {galleryError && (
            <p className="mt-8 text-sm text-ink-600">
              {t('home.shopUnavailable')}
            </p>
          )}
        </div>
      </section>

      {/* 5. Large closing call to action for sellers */}
      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-12">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-ink-950 px-6 py-14 text-cream-50 sm:rounded-[3rem] sm:px-12 sm:py-20 lg:px-16">
            <div
              className="pointer-events-none absolute -right-20 -top-20 h-64 w-64 rounded-full bg-solar-500 sm:h-80 sm:w-80"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -bottom-24 -left-16 h-56 w-56 rounded-full border border-cream-50/15"
              aria-hidden="true"
            />
            <div className="relative">
              <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-solar-300">
                {t('home.sellerCtaKicker')}
              </p>
              <h2 className="font-display mt-5 max-w-3xl text-[clamp(2.4rem,7vw,5.5rem)] font-black leading-[0.9] tracking-tight">
                {t('home.sellerCtaTitle')}
              </h2>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-cream-200 sm:text-lg">
                {t('home.sellerCtaText')}
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <Link
                  to="/devenir-vendeur"
                  className="inline-flex items-center gap-2 rounded-full bg-solar-500 px-7 py-3.5 text-sm font-semibold text-ink-950 transition duration-200 hover:bg-cream-50 active:scale-[0.97]"
                >
                  {t('home.openMyShop')}
                  <ArrowUpRight className="h-4 w-4" />
                </Link>
                <Link
                  to="/a-propos"
                  className="inline-flex items-center gap-2 rounded-full border border-cream-50/30 px-7 py-3.5 text-sm font-semibold text-cream-50 transition duration-200 hover:bg-cream-50 hover:text-ink-950 active:scale-[0.97]"
                >
                  {t('home.ourStory')}
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}