import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  Banknote,
  CreditCard,
  MapPin,
  ShieldCheck,
  AlertTriangle,
  Store,
  ImageOff,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { formatTnd } from '../lib/format';
import LoadingScreen from '../components/LoadingScreen';

export default function CheckoutPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [shipping, setShipping] = useState({
    fullName: '',
    phone: '',
    addressLine: '',
    city: '',
    postalCode: '',
    notes: '',
  });

  useEffect(() => {
    apiRequest('/api/buyer/cart')
      .then((res) => {
        setCart(res);
        setShipping((prev) => ({
          ...prev,
          fullName: user?.fullName || '',
          phone: user?.phone || '',
        }));
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [user]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await apiRequest('/api/buyer/checkout', {
        method: 'POST',
        body: { paymentMethod, shipping },
      });
      navigate('/commandes', { replace: true, state: { message: res.message } });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <LoadingScreen label={t('checkout.loading')} />;

  const items = cart?.items || [];
  const summary = cart?.summary;
  const blocked = summary?.hasIssues || items.some((i) => !i.available);

  if (items.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">{t('cart.empty')}</h1>
        <p className="mt-1 text-sm text-slate-500">{t('checkout.addItems')}</p>
        <Link to="/catalogue" className="btn-primary mt-5">
          {t('cart.explore')}
        </Link>
      </div>
    );
  }

  // Group lines by seller for the summary
  const groups = new Map();
  for (const item of items) {
    const key = item.seller?.id || 0;
    if (!groups.has(key)) groups.set(key, { seller: item.seller, items: [] });
    groups.get(key).items.push(item);
  }

  const paymentOptions = [
    {
      code: 'COD',
      title: t('checkout.cod'),
      desc: t('checkout.codDesc'),
      icon: Banknote,
    },
    {
      code: 'ONLINE_DEMO',
      title: t('checkout.onlineDemo'),
      desc: t('checkout.onlineDemoDesc'),
      icon: CreditCard,
    },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/panier" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('checkout.backToCart')}
        </Link>
        <h1 className="mt-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">{t('checkout.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('checkout.subtitle')}
        </p>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-6 grid gap-6 lg:grid-cols-5">
          <div className="space-y-5 lg:col-span-3">
            {/* Shipping address */}
            <div className="card space-y-4 p-5">
              <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <MapPin className="h-4 w-4 text-emerald-600" />
                {t('checkout.shipping')}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="label-text">{t('checkout.fullName')} *</label>
                  <input
                    required
                    minLength={2}
                    className="input-field"
                    value={shipping.fullName}
                    onChange={(e) => setShipping({ ...shipping, fullName: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label-text">{t('checkout.phone')} *</label>
                  <input
                    required
                    className="input-field"
                    placeholder="+216 20 000 000"
                    value={shipping.phone}
                    onChange={(e) => setShipping({ ...shipping, phone: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-text">{t('checkout.address')} *</label>
                  <input
                    required
                    minLength={5}
                    className="input-field"
                    placeholder={t('checkout.addressPlaceholder')}
                    value={shipping.addressLine}
                    onChange={(e) => setShipping({ ...shipping, addressLine: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label-text">{t('checkout.city')} *</label>
                  <input
                    required
                    minLength={2}
                    className="input-field"
                    placeholder={t('checkout.cityPlaceholder')}
                    value={shipping.city}
                    onChange={(e) => setShipping({ ...shipping, city: e.target.value })}
                  />
                </div>
                <div>
                  <label className="label-text">{t('checkout.postal')}</label>
                  <input
                    className="input-field"
                    placeholder="1000"
                    value={shipping.postalCode}
                    onChange={(e) => setShipping({ ...shipping, postalCode: e.target.value })}
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="label-text">{t('checkout.notes')}</label>
                  <textarea
                    rows={2}
                    className="input-field"
                    placeholder={t('checkout.notesPlaceholder')}
                    value={shipping.notes}
                    onChange={(e) => setShipping({ ...shipping, notes: e.target.value })}
                  />
                </div>
              </div>
            </div>

            {/* Payment method */}
            <div className="card space-y-3 p-5">
              <h2 className="text-base font-bold text-slate-900">{t('checkout.paymentMethod')}</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {paymentOptions.map(({ code, title, desc, icon: Icon }) => {
                  const active = paymentMethod === code;
                  return (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setPaymentMethod(code)}
                      className={`rounded-2xl border p-4 text-left transition ${
                        active
                          ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                        <Icon className="h-4 w-4 text-emerald-700" />
                        {title}
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-slate-600">{desc}</p>
                    </button>
                  );
                })}
              </div>
              <p className="flex items-start gap-1.5 rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-500">
                <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                {t('checkout.noBankData')}
              </p>
            </div>
          </div>

          {/* Order summary */}
          <div className="lg:col-span-2">
            <div className="card space-y-4 p-5 lg:sticky lg:top-24">
              <h2 className="text-base font-bold text-slate-900">{t('checkout.yourOrder')}</h2>

              <div className="space-y-4">
                {Array.from(groups.values()).map((group, idx) => (
                  <div key={idx} className="rounded-xl border border-slate-100 bg-slate-50/60 p-3">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-slate-700">
                      <Store className="h-3.5 w-3.5 text-emerald-600" />
                      {group.seller?.shopName}
                    </div>
                    <div className="mt-2 space-y-2">
                      {group.items.map((item) => (
                        <div key={item.id} className="flex items-center gap-2">
                          <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-slate-100">
                            {item.product?.image ? (
                              <img src={item.product.image} alt={item.productName} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-slate-300">
                                <ImageOff className="h-4 w-4" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="line-clamp-1 text-xs font-semibold text-slate-800">{item.productName}</div>
                            <div className="text-[11px] text-slate-500">
                              {item.variantName ? `${item.variantName} · ` : ''}{t('checkout.qty')} {item.quantity} ×{' '}
                              <span className="tabular-nums">{formatTnd(item.unitPriceTnd)}</span>
                            </div>
                          </div>
                          <div className="tabular-nums text-xs font-bold text-slate-900">
                            {formatTnd(item.lineTotalTnd)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-between border-t border-slate-100 pt-3 text-base font-extrabold text-slate-900">
                <span>{t('cart.total')}</span>
                <span className="tabular-nums">{formatTnd(summary.subtotalTnd)}</span>
              </div>
              <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                {groups.size} {groups.size > 1 ? t('checkout.orders') : t('checkout.order')} {t('checkout.distinct')} ({t('checkout.perSeller')}).
              </p>

              {blocked && (
                <div className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{t('checkout.unavailableItems')}</span>
                </div>
              )}

              <button type="submit" disabled={submitting || blocked} className="btn-primary w-full !py-3">
                {submitting
                  ? t('checkout.validating')
                  : paymentMethod === 'COD'
                    ? t('checkout.validateCod')
                    : t('checkout.validateOnline')}
              </button>
              <p className="text-center text-[11px] text-slate-400">
                {t('checkout.sellerConfirm')}
              </p>
            </div>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
