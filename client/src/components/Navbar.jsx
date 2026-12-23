import { useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import { Menu, X, LogOut, Store, ShieldCheck, LayoutDashboard, User, ShoppingBag, Languages } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';


export default function Navbar() {
  const { user, logout, isBuyer, isSeller, isAdmin } = useAuth();
  const { t, lang, toggleLang } = useLanguage();
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();

  const dashboardPath = isAdmin ? '/admin' : isSeller ? '/vendeur' : '/acheteur';
  const dashboardLabel = isAdmin ? t('nav.admin') : isSeller ? t('nav.sellerSpace') : t('nav.mySpace');
  const DashboardIcon = isAdmin ? ShieldCheck : isSeller ? Store : LayoutDashboard;

  async function handleLogout() {
    await logout();
    setOpen(false);
    navigate('/');
  }

  const linkClass = ({ isActive }) =>
    `rounded-full px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] transition ${
      isActive
        ? 'text-ink-950 underline decoration-solar-500 decoration-2 underline-offset-[6px]'
        : 'text-ink-600 hover:text-ink-950'
    }`;

  const langButton = (
    <button
      type="button"
      onClick={toggleLang}
      className="inline-flex h-9 items-center gap-1.5 rounded-full border border-ink-950/20 px-3 text-[11px] font-bold text-ink-900 transition hover:bg-ink-950 hover:text-cream-50"
      aria-label={t('lang.switch')}
      title={t('lang.switch')}
    >
      <Languages className="h-3.5 w-3.5" />
      {lang === 'ar' ? t('lang.ar') : t('lang.fr')}
    </button>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-ink-950/10 bg-cream-100/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-10">
        <Link to="/" className="flex shrink-0 items-center gap-1.5" onClick={() => setOpen(false)} aria-label="Sportouch">
          <span className="font-display text-2xl font-black leading-none tracking-tight text-ink-950">Sportouch</span>
          <span className="mt-2 h-2 w-2 rounded-full bg-solar-500" aria-hidden="true" />
        </Link>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label={t('nav.main')}>
          <NavLink to="/" className={linkClass} end>
            {t('nav.home')}
          </NavLink>
          <NavLink to="/catalogue" className={linkClass}>
            {t('nav.catalog')}
          </NavLink>
          <NavLink to="/boutiques" className={linkClass}>
            {t('nav.shops')}
          </NavLink>
          <NavLink to="/a-propos" className={linkClass}>
            {t('nav.about')}
          </NavLink>
          {isBuyer && (
            <>
              <NavLink to="/panier" className={linkClass}>
                {t('nav.cart')}
              </NavLink>
              <NavLink to="/commandes" className={linkClass}>
                {t('nav.orders')}
              </NavLink>
            </>
          )}
          {!user && (
            <NavLink to="/devenir-vendeur" className={linkClass}>
              {t('nav.becomeSeller')}
            </NavLink>
          )}
          {user && (
            <NavLink to={dashboardPath} className={linkClass}>
              <span className="inline-flex items-center gap-1.5">
                <DashboardIcon className="h-3.5 w-3.5" />
                {dashboardLabel}
              </span>
            </NavLink>
          )}
        </nav>

        {/* Desktop actions */}
        <div className="hidden shrink-0 items-center gap-2.5 lg:flex">
          {langButton}
          {user ? (
            <>
              <div className="text-right leading-tight">
                <div className="text-xs font-semibold text-ink-900">{user.fullName}</div>
                <div className="text-[11px] font-medium text-pitch-700">{t('labels.role.' + user.role)}</div>
              </div>
              <button type="button" onClick={handleLogout} className="btn-secondary !px-3 !py-2 text-xs">
                <LogOut className="h-4 w-4" />
                {t('nav.logout')}
              </button>
            </>
          ) : (
            <>
              <Link to="/inscription" className="btn-secondary !px-4 !py-2 text-xs">
                {t('nav.register')}
              </Link>
              <Link to="/connexion" className="btn-primary !px-4 !py-2 text-xs">
                <User className="h-4 w-4" />
                {t('nav.login')}
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu button */}
        <div className="flex items-center gap-2 lg:hidden">
          {langButton}
          <button
            type="button"
            className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-ink-950/20 text-ink-900"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? t('nav.closeMenu') : t('nav.openMenu')}
            aria-expanded={open}
          >
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile menu drawer */}
      {open && (
        <div className="border-t border-ink-950/10 bg-cream-50 px-4 pb-5 pt-3 lg:hidden">
          <nav className="flex flex-col gap-1" aria-label={t('nav.mobile')}>
            <NavLink to="/" className={linkClass} end onClick={() => setOpen(false)}>
              {t('nav.home')}
            </NavLink>
            <NavLink to="/catalogue" className={linkClass} onClick={() => setOpen(false)}>
              {t('nav.catalog')}
            </NavLink>
            <NavLink to="/boutiques" className={linkClass} onClick={() => setOpen(false)}>
              {t('nav.shops')}
            </NavLink>
            <NavLink to="/a-propos" className={linkClass} onClick={() => setOpen(false)}>
              {t('nav.about')}
            </NavLink>
            {user ? (
              <>
                <NavLink to={dashboardPath} className={linkClass} onClick={() => setOpen(false)}>
                  <span className="inline-flex items-center gap-2">
                    <DashboardIcon className="h-4 w-4" />
                    {dashboardLabel}
                  </span>
                </NavLink>
                {isBuyer && (
                  <>
                    <NavLink to="/panier" className={linkClass} onClick={() => setOpen(false)}>
                      <span className="inline-flex items-center gap-2">
                        <ShoppingBag className="h-4 w-4" />
                        {t('nav.buyerCart')}
                      </span>
                    </NavLink>
                    <NavLink to="/commandes" className={linkClass} onClick={() => setOpen(false)}>
                      <span className="inline-flex items-center gap-2">
                        <ShoppingBag className="h-4 w-4" />
                        {t('nav.buyerOrders')}
                      </span>
                    </NavLink>
                  </>
                )}
                <div className="mt-2 border-t border-ink-950/10 pt-3">
                  <p className="px-3 text-sm font-semibold text-ink-950">{user.fullName}</p>
                  <p className="mb-3 px-3 text-xs text-pitch-700">{t('labels.role.' + user.role)}</p>
                  <button type="button" onClick={handleLogout} className="btn-secondary w-full">
                    <LogOut className="h-4 w-4" />
                    {t('nav.logout')}
                  </button>
                </div>
              </>
            ) : (
              <>
                <NavLink to="/devenir-vendeur" className={linkClass} onClick={() => setOpen(false)}>
                  {t('nav.becomeSeller')}
                </NavLink>
                <NavLink to="/inscription" className={linkClass} onClick={() => setOpen(false)}>
                  {t('nav.registerBuyer')}
                </NavLink>
                <Link to="/connexion" className="btn-primary mt-2 w-full" onClick={() => setOpen(false)}>
                  {t('nav.login')}
                </Link>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}