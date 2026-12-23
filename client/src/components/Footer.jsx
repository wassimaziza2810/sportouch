import { Link } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';

export default function Footer() {
  const { t } = useLanguage();
  return (
    <footer className="mt-16 border-t border-ink-950/10 bg-cream-100">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-5 py-10 text-sm text-ink-600 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:px-12">
        <div>
          <Link to="/" className="font-display text-3xl font-black tracking-tight text-ink-950">
            Sportouch<span className="text-solar-500">.</span>
          </Link>
          <p className="mt-2 max-w-md text-xs leading-relaxed text-ink-500">
            {t('footer.tagline')}
          </p>
        </div>
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
          <nav className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-600" aria-label={t('nav.main')}>
            <Link to="/catalogue" className="hover:text-ink-950">
              {t('footer.catalog')}
            </Link>
            <Link to="/boutiques" className="hover:text-ink-950">
              {t('footer.shops')}
            </Link>
            <Link to="/a-propos" className="hover:text-ink-950">
              {t('footer.about')}
            </Link>
            <Link to="/devenir-vendeur" className="hover:text-ink-950">
              {t('footer.becomeSeller')}
            </Link>
          </nav>
          <div className="flex items-center gap-3 text-[11px] font-medium text-ink-500">
            <span>{t('common.threeDecimals')}</span>
            <span className="rounded-full border border-ink-950/15 px-2.5 py-0.5 font-semibold">{t('footer.phase')}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}