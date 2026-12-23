import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Save, CheckCircle2, Heart, ShoppingBag, ShieldCheck, Package, ArrowRight } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { apiRequest } from '../lib/api';

export default function BuyerDashboardPage() {
  const { t } = useLanguage();
  const { user, setUser } = useAuth();
  const [sports, setSports] = useState([]);
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [favIds, setFavIds] = useState((user?.favouriteSports || []).map((s) => s.id));
  const [savedMsg, setSavedMsg] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    apiRequest('/api/meta/sports')
      .then((res) => setSports(res.sports || []))
      .catch(() => {});
  }, []);

  function toggleSport(id) {
    setFavIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleSave(e) {
    e.preventDefault();
    setSavedMsg('');
    setError('');
    setSaving(true);
    try {
      const res = await apiRequest('/api/auth/me', {
        method: 'PATCH',
        body: { fullName, phone, favouriteSportIds: favIds },
      });
      setUser(res.user);
      setSavedMsg(t('buyerDashboard.saved'));
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" />
              {t('buyerDashboard.verified')}
            </span>
            <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              {t('buyerDashboard.hello')} {user?.fullName}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {t('buyerDashboard.subtitle')}
            </p>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-3">
          <form onSubmit={handleSave} className="card space-y-4 p-6 md:col-span-2">
            <h2 className="text-lg font-bold text-slate-900">{t('buyerDashboard.profile')}</h2>

            {savedMsg && (
              <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2.5 text-sm font-medium text-emerald-800">
                <CheckCircle2 className="h-4 w-4" />
                {savedMsg}
              </div>
            )}
            {error && (
              <div className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">{error}</div>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text">{t('registerBuyer.fullName')}</label>
                <input className="input-field" value={fullName} onChange={(e) => setFullName(e.target.value)} required />
              </div>
              <div>
                <label className="label-text">{t('registerBuyer.phone')}</label>
                <input className="input-field" value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>
            </div>

            <div>
              <label className="label-text">{t('auth.email')}</label>
              <input className="input-field bg-slate-50 text-slate-500" value={user?.email || ''} disabled />
            </div>

            <div>
              <span className="label-text inline-flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-emerald-600" />
                {t('buyerDashboard.favSports')}
              </span>
              <div className="mt-1 flex flex-wrap gap-2">
                {sports.map((sport) => {
                  const active = favIds.includes(sport.id);
                  return (
                    <button
                      key={sport.id}
                      type="button"
                      onClick={() => toggleSport(sport.id)}
                      className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {sport.nameFr}
                    </button>
                  );
                })}
              </div>
            </div>

            <button type="submit" disabled={saving} className="btn-primary">
              <Save className="h-4 w-4" />
              {saving ? t('buyerDashboard.saving') : t('buyerDashboard.save')}
            </button>
          </form>

          <div className="space-y-4">
            <div className="card space-y-2.5 p-5">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ShoppingBag className="h-4 w-4 text-emerald-600" />
                {t('buyerDashboard.myPurchases')}
              </div>
              <Link to="/panier" className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
                <span className="inline-flex items-center gap-2">
                  <ShoppingBag className="h-3.5 w-3.5" /> {t('nav.cart')}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link to="/commandes" className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
                <span className="inline-flex items-center gap-2">
                  <Package className="h-3.5 w-3.5" /> {t('nav.orders')}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              <Link to="/catalogue" className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-800">
                <span className="inline-flex items-center gap-2">
                  <Heart className="h-3.5 w-3.5" /> {t('cart.explore')}
                </span>
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className="card p-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t('buyerDashboard.goodToKnow')}
              </div>
              <ul className="mt-2 space-y-2 text-xs leading-relaxed text-slate-600">
                <li>• Une commande distincte par vendeur au paiement.</li>
                <li>• Paiement à la livraison ou en ligne (démo, sans carte).</li>
                <li>• Annulation automatique si le vendeur ne confirme pas sous 48 h.</li>
                <li>• Réception à confirmer ou validation automatique après 10 jours ouvrés.</li>
              </ul>
            </div>

            <div className="card p-5">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                {t('buyerDashboard.orderStatus')}
              </div>
              <p className="mt-1.5 text-sm font-bold text-slate-900">
                {user?.hasOrders ? t('buyerDashboard.hasOrders') : t('buyerDashboard.noOrders')}
              </p>
              {user?.hasOrders && (
                <p className="mt-1 text-xs text-slate-500">
                  Ce compte est protégé contre la suppression définitive (suspension uniquement).
                </p>
              )}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
