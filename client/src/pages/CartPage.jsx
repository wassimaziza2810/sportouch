import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ShoppingBag,
  Trash2,
  Minus,
  Plus,
  ImageOff,
  AlertTriangle,
  ArrowRight,
  Store,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd } from '../lib/format';
import { useLanguage } from '../context/LanguageContext';
import LoadingScreen from '../components/LoadingScreen';

export default function CartPage() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [cart, setCart] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);
  const [clearing, setClearing] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/buyer/cart');
      setCart(res);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function applyPayload(res) {
    setCart({ items: res.items, summary: res.summary });
  }

  async function changeQuantity(item, quantity) {
    if (quantity < 1) return;
    setBusyId(item.id);
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/cart/${item.id}`, {
        method: 'PATCH',
        body: { quantity },
      });
      applyPayload(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function removeItem(item) {
    setBusyId(item.id);
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/cart/${item.id}`, { method: 'DELETE' });
      applyPayload(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function clearAll() {
    if (!window.confirm(t('cart.confirmClear'))) return;
    setClearing(true);
    setError('');
    try {
      const res = await apiRequest('/api/buyer/cart', { method: 'DELETE' });
      applyPayload(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setClearing(false);
    }
  }

  if (loading) return <LoadingScreen label={t('cart.loading')} />;

  const items = cart?.items || [];
  const summary = cart?.summary || { itemCount: 0, lineCount: 0, sellerCount: 0, subtotalTnd: '0.000', hasIssues: false };
  const blocked = summary.hasIssues || items.some((i) => !i.available);

  return (
    <div className="mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              <ShoppingBag className="h-6 w-6 text-emerald-600" />
              {t('cart.title')}
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              {summary.itemCount} {summary.itemCount > 1 ? t('common.products') : t('common.product')} · {t('cart.separateOrders')}
            </p>
          </div>
          <Link to="/catalogue" className="btn-secondary !py-2 text-xs">
            {t('cart.continue')}
          </Link>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {items.length === 0 ? (
          <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
            <ShoppingBag className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">{t('cart.empty')}</p>
            <p className="text-xs text-slate-500">{t('cart.emptyHint')}</p>
            <Link to="/catalogue" className="btn-primary mt-2">
              {t('cart.explore')}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-3">
            <div className="space-y-3 lg:col-span-2">
              {items.map((item) => (
                <div key={item.id} className="card flex gap-3 p-3 sm:gap-4 sm:p-4">
                  <Link
                    to={`/produit/${item.productId}`}
                    className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100 sm:h-28 sm:w-28"
                  >
                    {item.product?.image ? (
                      <img src={item.product.image} alt={item.productName} className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-slate-300">
                        <ImageOff className="h-7 w-7" />
                      </div>
                    )}
                  </Link>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          to={`/produit/${item.productId}`}
                          className="line-clamp-2 text-sm font-bold text-slate-900 hover:text-emerald-700"
                        >
                          {item.productName}
                        </Link>
                        <div className="mt-0.5 text-xs text-slate-500">
                          {item.product?.sport?.nameFr}
                          {item.product?.condition ? ` · ${t('labels.condition.' + item.product.condition)}` : ''}
                          {item.variantName ? ` · ${item.variantName}` : ''}
                        </div>
                        <div className="mt-1 flex items-center gap-1 text-[11px] text-slate-500">
                          <Store className="h-3 w-3" />
                          {item.seller?.shopName}
                          {item.seller?.city ? ` · ${item.seller.city}` : ''}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item)}
                        disabled={busyId === item.id}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        aria-label={t('cart.remove')}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="tabular-nums mt-1 text-sm font-semibold text-slate-700">
                      {formatTnd(item.unitPriceTnd)}
                    </div>

                    {item.issues.length > 0 && (
                      <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-[11px] font-medium text-amber-900">
                        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                        <span>{item.issues.join(' ')}</span>
                      </div>
                    )}

                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white">
                        <button
                          type="button"
                          disabled={busyId === item.id || item.quantity <= 1}
                          onClick={() => changeQuantity(item, item.quantity - 1)}
                          className="p-1.5 text-slate-600 disabled:opacity-40"
                          aria-label={t('cart.decrease')}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <span className="tabular-nums min-w-[2rem] text-center text-xs font-bold text-slate-900">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={busyId === item.id || item.quantity >= item.stock}
                          onClick={() => changeQuantity(item, item.quantity + 1)}
                          className="p-1.5 text-slate-600 disabled:opacity-40"
                          aria-label={t('cart.increase')}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      <span className="tabular-nums text-sm font-extrabold text-slate-900">
                        {formatTnd(item.lineTotalTnd)}
                      </span>
                    </div>
                  </div>
                </div>
              ))}

              <div className="flex justify-end">
                <button type="button" onClick={clearAll} disabled={clearing} className="btn-secondary !py-2 text-xs text-rose-600">
                  <Trash2 className="h-3.5 w-3.5" />
                  {t('cart.clear')}
                </button>
              </div>
            </div>

            {/* Summary */}
            <div className="lg:col-span-1">
              <div className="card space-y-4 p-5 lg:sticky lg:top-24">
                <h2 className="text-base font-bold text-slate-900">{t('cart.summary')}</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>{t('cart.items')} ({summary.itemCount})</span>
                    <span className="tabular-nums">{formatTnd(summary.subtotalTnd)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{t('cart.sellers')}</span>
                    <span className="tabular-nums">{summary.sellerCount}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-extrabold text-slate-900">
                    <span>{t('cart.total')}</span>
                    <span className="tabular-nums">{formatTnd(summary.subtotalTnd)}</span>
                  </div>
                </div>

                <div className="rounded-xl bg-emerald-50 px-3 py-2.5 text-xs text-emerald-900">
                  <p className="flex items-start gap-1.5">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>
                      {summary.sellerCount > 1
                        ? `{t('cart.multiSeller', { count: summary.sellerCount })}`
                        : t('cart.singleSeller')}{' '}
                      {t('cart.stockReserved')}
                    </span>
                  </p>
                </div>

                {blocked && (
                  <div className="flex items-start gap-1.5 rounded-xl bg-amber-50 px-3 py-2.5 text-xs font-medium text-amber-900">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    <span>{t('cart.fixIssues')}</span>
                  </div>
                )}

                <button
                  type="button"
                  disabled={blocked}
                  onClick={() => navigate('/commander')}
                  className="btn-primary w-full !py-3"
                >
                  {t('cart.checkout')}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <p className="text-center text-[11px] text-slate-400">
                  {t('cart.addressNext')}
                </p>
              </div>
            </div>
          </div>
        )}
      </motion.div>
    </div>
  );
}
