import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useLanguage } from '../context/LanguageContext';
import Reveal from '../components/Reveal';

export default function AboutPage() {
  const { t } = useLanguage();

  const VALUES = [
    { n: '01', title: t('about.value1Title'), text: t('about.value1Text') },
    { n: '02', title: t('about.value2Title'), text: t('about.value2Text') },
    { n: '03', title: t('about.value3Title'), text: t('about.value3Text') },
  ];

  return (
    <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
      <section className="flex min-h-[calc(100svh-4rem)] flex-col justify-between py-10 sm:py-14">
        <div className="eyebrow">
          <span className="h-1.5 w-1.5 rounded-full bg-solar-500" aria-hidden="true" />
          {t('about.eyebrow')}
        </div>

        <div className="py-10">
          <h1 className="font-display text-[clamp(2.8rem,10vw,8rem)] font-black leading-[0.88] tracking-tight text-ink-950">
            {t('about.title1')}
            <br />
            <span className="text-solar-600">{t('about.title2')}</span>
          </h1>
          <p className="mt-8 max-w-2xl text-lg leading-relaxed text-ink-700 sm:text-xl">
            {t('about.intro')}
          </p>
        </div>

        <div className="flex items-center justify-between border-t border-ink-950/15 pt-5 text-[11px] font-semibold uppercase tracking-[0.2em] text-ink-500">
          <span>{t('about.newAndUsed')}</span>
          <span>{t('about.allTunisia')}</span>
        </div>
      </section>

      <section className="grid gap-10 border-t border-ink-950/10 py-20 sm:py-28 lg:grid-cols-[0.9fr_1.1fr]">
        <Reveal>
          <p className="eyebrow">
            <span className="h-1.5 w-1.5 rounded-full bg-pitch-500" aria-hidden="true" />
            {t('about.ideaEyebrow')}
          </p>
          <h2 className="font-display mt-4 text-4xl font-black leading-[0.95] tracking-tight text-ink-950 sm:text-5xl">
            {t('about.ideaTitle1')}
            <br />
            {t('about.ideaTitle2')}
          </h2>
        </Reveal>
        <Reveal delay={0.08} className="space-y-6 text-base leading-relaxed text-ink-700 sm:text-lg">
          <p>{t('about.ideaP1')}</p>
          <p>{t('about.ideaP2')}</p>
        </Reveal>
      </section>

      <section className="grid gap-4 pb-20 sm:grid-cols-3 sm:pb-28">
        {VALUES.map((item, i) => (
          <Reveal key={item.n} delay={i * 0.06} className="h-full">
            <div className="card card-interactive h-full p-6 sm:p-8">
              <span className="font-display text-5xl font-black leading-none text-solar-500">{item.n}</span>
              <h3 className="font-display mt-5 text-2xl font-bold text-ink-950">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-600">{item.text}</p>
            </div>
          </Reveal>
        ))}
      </section>

      <section className="pb-24 sm:pb-32">
        <Reveal>
          <div className="relative overflow-hidden rounded-[2rem] bg-pitch-700 px-6 py-14 text-cream-50 sm:rounded-[3rem] sm:px-12 sm:py-20">
            <div
              className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full border border-cream-50/15"
              aria-hidden="true"
            />
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-pitch-200">{t('about.closingEyebrow')}</p>
            <h2 className="font-display mt-4 max-w-3xl text-[clamp(2.4rem,6.5vw,5rem)] font-black leading-[0.92] tracking-tight">
              {t('about.closingTitle')}
            </h2>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                to="/catalogue"
                className="inline-flex items-center gap-2 rounded-full bg-solar-500 px-6 py-3 text-sm font-semibold text-ink-950 transition duration-200 hover:bg-cream-50 active:scale-[0.97]"
              >
                {t('about.seeCatalog')}
                <ArrowUpRight className="h-4 w-4" />
              </Link>
              <Link
                to="/devenir-vendeur"
                className="inline-flex items-center gap-2 rounded-full border border-cream-50/40 px-6 py-3 text-sm font-semibold text-cream-50 transition duration-200 hover:bg-cream-50 hover:text-ink-950 active:scale-[0.97]"
              >
                {t('about.becomeSeller')}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  );
}