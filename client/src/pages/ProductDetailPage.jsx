import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  ArrowLeft,
  MapPin,
  ShieldCheck,
  ImageOff,
  Flag,
  CheckCircle2,
  AlertCircle,
  ShoppingCart,
  Store,
  Check,
  Plus,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateFr } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import LoadingScreen from '../components/LoadingScreen';

export default function ProductDetailPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const { t, lang } = useLanguage();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImage, setActiveImage] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState(null);
  const [reviews, setReviews] = useState([]);
  const [reviewSummary, setReviewSummary] = useState(null);

  const [showFlag, setShowFlag] = useState(false);
  const [flagReason, setFlagReason] = useState('');
  const [flagBusy, setFlagBusy] = useState(false);
  const [flagFeedback, setFlagFeedback] = useState('');
  const [flagError, setFlagError] = useState('');

  const [cartBusy, setCartBusy] = useState(false);
  const [cartFeedback, setCartFeedback] = useState('');
  const [cartError, setCartError] = useState('');
  const [justAdded, setJustAdded] = useState(false);
  const addedTimer = useRef(null);

  useEffect(
    () => () => {
      if (addedTimer.current) window.clearTimeout(addedTimer.current);
    },
    []
  );

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setProduct(null);
    setReviews([]);
    setReviewSummary(null);
    setActiveImage(0);
    setSelectedVariantId(null);
    Promise.all([
      apiRequest(`/api/products/${id}`),
      apiRequest(`/api/products/${id}/reviews`).catch(() => null),
    ])
      .then(([res, revRes]) => {
        if (!active) return;
        setProduct(res.product);
        setReviews(revRes?.reviews || []);
        setReviewSummary(revRes?.summary || null);
        const firstActive = (res.product.variants || []).find((v) => v.isActive && v.stock > 0);
        setSelectedVariantId(firstActive?.id ?? null);
      })
      .catch((err) => {
        if (active) setError(err.message || t('productDetail.notFound'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const images = product?.images || [];
  const variants = (product?.variants || []).filter((v) => v.isActive !== false);
  const selectedVariant = useMemo(
    () => variants.find((v) => v.id === selectedVariantId) || null,
    [variants, selectedVariantId]
  );

  const effectivePrice = selectedVariant?.priceTnd || product?.priceTnd;
  const effectiveStock = selectedVariant ? selectedVariant.stock : product?.stock || 0;

  const attributeRows = useMemo(() => {
    if (!product) return [];
    const schemaFields = product.sport?.filterSchema?.fields || [];
    const attrs = product.attributes || {};
    const rows = [];
    for (const field of schemaFields) {
      if (attrs[field.key] !== undefined && attrs[field.key] !== '') {
        rows.push({ key: field.key, label: field.labelFr, value: attrs[field.key] });
      }
    }
    for (const [key, value] of Object.entries(attrs)) {
      if (!schemaFields.some((f) => f.key === key) && value !== '' && value !== null) {
        rows.push({ key, label: key, value: String(value) });
      }
    }
    return rows;
  }, [product]);

  async function handleAddToCart() {
    setCartFeedback('');
    setCartError('');
    if (variants.length > 0 && !selectedVariantId) {
      setCartError(t('productDetail.chooseVariant'));
      return;
    }
    setCartBusy(true);
    try {
      const res = await apiRequest('/api/buyer/cart', {
        method: 'POST',
        body: {
          productId: product.id,
          variantId: selectedVariantId || undefined,
          quantity: 1,
        },
      });
      setCartFeedback(res.message || t('productDetail.addedToCart'));
      setJustAdded(true);
      if (addedTimer.current) window.clearTimeout(addedTimer.current);
      addedTimer.current = window.setTimeout(() => setJustAdded(false), 2200);
    } catch (err) {
      setCartError(err.message);
    } finally {
      setCartBusy(false);
    }
  }

  async function handleFlagSubmit(e) {
    e.preventDefault();
    setFlagBusy(true);
    setFlagFeedback('');
    setFlagError('');
    try {
      const res = await apiRequest(`/api/products/${id}/flag`, {
        method: 'POST',
        body: { reason: flagReason },
      });
      setFlagFeedback(res.message);
      setFlagReason('');
      setShowFlag(false);
    } catch (err) {
      setFlagError(err.message);
    } finally {
      setFlagBusy(false);
    }
  }

  if (loading) return <LoadingScreen label={t('common.loadingProduct')} />;

  if (error || !product) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">{t('productDetail.unavailable')}</h1>
        <p className="mt-1 text-sm text-slate-500">{error || t('productDetail.noLongerOnline')}</p>
        <Link to="/catalogue" className="btn-primary mt-5">
          <ArrowLeft className="h-4 w-4" />
          {t('common.backToCatalog')}
        </Link>
      </div>
    );
  }

  const seller = product.seller || {};
  const mainImage = images[activeImage]?.url;

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/catalogue" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('common.backToCatalog')}
        </Link>

        <div className="mt-4 grid gap-6 lg:grid-cols-5">
          {/* Gallery */}
          <div className="lg:col-span-3">
            <div className="card overflow-hidden">
              <div className="relative aspect-[4/3] w-full bg-slate-100">
                {mainImage ? (
                  <img src={mainImage} alt={product.name} className="h-full w-full object-cover" />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-gradient-to-br from-emerald-50 to-slate-100 text-emerald-700">
                    <ImageOff className="h-10 w-10 opacity-60" />
                    <span className="text-sm font-semibold">{t('common.noPhoto')}</span>
                  </div>
                )}
                <span
                  className={`absolute left-3 top-3 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide text-white shadow-sm ${
                    product.condition === 'NEW' ? 'bg-emerald-700' : 'bg-amber-700'
                  }`}
                >
                  {t('labels.condition.' + product.condition) || product.condition}
                </span>
              </div>
              {images.length > 1 && (
                <div className="flex gap-2 overflow-x-auto p-3">
                  {images.map((img, idx) => (
                    <button
                      key={img.id}
                      type="button"
                      onClick={() => setActiveImage(idx)}
                      className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 transition ${
                        activeImage === idx ? 'border-emerald-500' : 'border-transparent opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={img.url} alt={`${product.name} ${idx + 1}`} className="h-full w-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="card mt-4 p-5">
              <h2 className="text-base font-bold text-slate-900">Description</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                {product.description}
              </p>

              {attributeRows.length > 0 && (
                <>
                  <h3 className="mt-5 text-sm font-bold text-slate-900">
                    {t('productDetail.features')} · {product.sport?.nameFr}
                  </h3>
                  <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {attributeRows.map((row) => (
                      <div key={row.key} className="rounded-xl bg-slate-50 px-3 py-2">
                        <dt className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">
                          {row.label}
                        </dt>
                        <dd className="mt-0.5 text-sm font-semibold text-slate-800">{row.value}</dd>
                      </div>
                    ))}
                  </dl>
                </>
              )}
            </div>

            {/* Verified-buyer reviews */}
            <div className="card mt-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-base font-bold text-slate-900">{t('productDetail.verifiedReviews')}</h2>
                {reviewSummary?.count > 0 && (
                  <span className="text-xs font-semibold text-slate-600">
                    <span className="text-amber-500">
                      {'★'.repeat(Math.round(reviewSummary.average))}
                      {'☆'.repeat(5 - Math.round(reviewSummary.average))}
                    </span>{' '}
                    {reviewSummary.average.toFixed(1)}/5 · {reviewSummary.count} {t('productDetail.reviews')}
                  </span>
                )}
              </div>
              {reviews.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">
                  {t('productDetail.noReviews')}
                </p>
              ) : (
                <div className="mt-3 space-y-3">
                  {reviews.map((r) => (
                    <div key={r.id} className="rounded-xl bg-slate-50 p-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-slate-800">{r.buyerName}</span>
                        <span className="text-amber-500">
                          {'★'.repeat(r.rating)}
                          {'☆'.repeat(5 - r.rating)}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                        {t('productDetail.verifiedBuyer')} · {formatDateFr(r.createdAt)}
                      </div>
                      {r.comment && <p className="mt-1 leading-relaxed text-slate-600">{r.comment}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Purchase panel */}
          <div className="space-y-4 lg:col-span-2">
            <div className="card p-5">
              <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {product.sport?.nameFr}
              </div>
              <h1 className="mt-1 text-xl font-extrabold leading-tight text-slate-900 sm:text-2xl">
                {product.name}
              </h1>
              <div className="tabular-nums mt-3 text-2xl font-extrabold text-slate-900">
                {formatTnd(effectivePrice)}
              </div>
              <div className="mt-1 text-xs font-medium text-slate-500">
                {effectiveStock > 0 ? (
                  <span className="inline-flex items-center gap-1 text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {t('productDetail.inStock')} ({effectiveStock} {t('productDetail.available')}{effectiveStock > 1 ? 's' : ''})
                  </span>
                ) : (
                  <span className="font-semibold text-rose-600">{t('common.outOfStock')}</span>
                )}
              </div>

              {variants.length > 0 && (
                <div className="mt-4">
                  <span className="label-text">{t('productDetail.chooseVariantLabel')}</span>
                  <div className="flex flex-wrap gap-2">
                    {variants.map((v) => {
                      const active = selectedVariantId === v.id;
                      const price = v.priceTnd || product.priceTnd;
                      return (
                        <button
                          key={v.id}
                          type="button"
                          disabled={v.stock === 0}
                          onClick={() => setSelectedVariantId(v.id)}
                          className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                            active
                              ? 'border-emerald-500 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-500/20'
                              : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                          } ${v.stock === 0 ? 'cursor-not-allowed opacity-40' : ''}`}
                        >
                          <div className="font-bold">{v.name}</div>
                          <div className="tabular-nums mt-0.5 text-[11px] text-slate-500">
                            {formatTnd(price)} · {v.stock === 0 ? t('productCard.rupture') : `${v.stock} ${t('productCard.inStockCount').replace('{count}', '').trim() || 'en stock'}`}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {user?.role === 'BUYER' ? (
                <>
                  <div className="relative mt-5">
                    <motion.button
                      type="button"
                      onClick={handleAddToCart}
                      disabled={cartBusy || effectiveStock === 0 || (variants.length > 0 && !selectedVariantId)}
                      whileTap={{ scale: 0.96 }}
                      whileHover={{ scale: 1.01 }}
                      className="btn-primary w-full !py-3"
                    >
                      <AnimatePresence mode="wait" initial={false}>
                        {justAdded ? (
                          <motion.span
                            key="added"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.2 }}
                            className="inline-flex items-center gap-2"
                          >
                            <Check className="h-4 w-4" />
                            {t('productDetail.addedToCartShort')}
                          </motion.span>
                        ) : (
                          <motion.span
                            key="idle"
                            initial={{ opacity: 0, y: 8 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -8 }}
                            transition={{ duration: 0.2 }}
                            className="inline-flex items-center gap-2"
                          >
                            <ShoppingCart className="h-4 w-4" />
                            {cartBusy ? t('productDetail.adding') : t('productDetail.addToCart')}
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </motion.button>
                    <AnimatePresence>
                      {justAdded && (
                        <motion.span
                          key="plus-one"
                          initial={{ opacity: 0, y: 10, scale: 0.7 }}
                          animate={{ opacity: 1, y: -28, scale: 1 }}
                          exit={{ opacity: 0, y: -44 }}
                          transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                          className="pointer-events-none absolute right-4 top-0 z-10 inline-flex items-center gap-1 rounded-full bg-volt-400 px-2.5 py-1 text-xs font-extrabold text-slate-900 shadow-glow"
                        >
                          <Plus className="h-3 w-3" />
                          1 {t('common.cart')}
                        </motion.span>
                      )}
                    </AnimatePresence>
                    {justAdded && (
                      <span
                        className="hero-pulse-ring pointer-events-none absolute inset-0 rounded-xl ring-2 ring-emerald-400"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <div aria-live="polite">
                    <AnimatePresence>
                      {cartFeedback && (
                        <motion.div
                          initial={{ opacity: 0, y: -6 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0 }}
                          className="mt-2 rounded-xl bg-emerald-50 px-3 py-2 text-center text-xs font-medium text-emerald-800"
                        >
                          {cartFeedback}{' '}
                          <Link to="/panier" className="font-bold underline">
                            {t('productDetail.viewCart')}
                          </Link>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                  {cartError && (
                    <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-center text-xs font-medium text-rose-700">
                      {cartError}
                    </p>
                  )}
                  <p className="mt-2 text-center text-[11px] text-slate-400">
                    {t('productDetail.paymentNote')}
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled
                    className="btn-primary mt-5 w-full !py-3"
                  >
                    <ShoppingCart className="h-4 w-4" />
                    {t('productDetail.addToCart')}
                  </button>
                  <p className="mt-2 text-center text-[11px] text-slate-400">
                    {user ? (
                      t('productDetail.buyerOnly')
                    ) : (
                      <>
                        <Link to="/connexion" className="font-semibold text-emerald-700 hover:underline">
                          {t('productDetail.login')}
                        </Link>{' '}
                        {t('productDetail.loginToOrder')}
                      </>
                    )}
                  </p>
                </>
              )}
            </div>

            {/* Seller card */}
            <div className="card p-5">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-slate-100 text-sm font-extrabold text-emerald-700">
                  {seller.logoUrl ? (
                    <img src={seller.logoUrl} alt={seller.shopName} className="h-full w-full object-cover" />
                  ) : (
                    (seller.shopName || 'ST').slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900">{seller.shopName}</h2>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {seller.sellerType === 'SELLER_BUSINESS' ? t('productDetail.proNew') : t('productDetail.individualUsed')}
                    </span>
                  </div>
                  {seller.slogan && <p className="mt-0.5 text-xs text-slate-500">{seller.slogan}</p>}
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {seller.city}
                    </span>
                    <span>{t('productDetail.memberSince')} {formatDateFr(seller.createdAt)}</span>
                  </div>
                </div>
              </div>
              {seller.shopSlug && (
                <Link to={`/boutiques/${seller.shopSlug}`} className="btn-secondary mt-4 w-full !py-2 text-xs">
                  <Store className="h-3.5 w-3.5" />
                  {t('productDetail.viewShop')}
                </Link>
              )}
            </div>

            {/* Safety + report */}
            <div className="card p-5">
              <div className="flex items-start gap-2 text-xs text-slate-500">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p>
                  {t('productDetail.safety')}
                </p>
              </div>

              {user && user.role !== 'ADMIN' && (
                <div className="mt-3 border-t border-slate-100 pt-3">
                  {flagFeedback && (
                    <div className="rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
                      {flagFeedback}
                    </div>
                  )}
                  {flagFeedback ? null : showFlag ? (
                    <form onSubmit={handleFlagSubmit} className="space-y-2">
                      <textarea
                        rows={3}
                        required
                        minLength={5}
                        className="input-field text-xs"
                        placeholder="{t('productDetail.flagPlaceholder')}"
                        value={flagReason}
                        onChange={(e) => setFlagReason(e.target.value)}
                      />
                      {flagError && <p className="text-xs text-rose-600">{flagError}</p>}
                      <div className="flex gap-2">
                        <button type="submit" disabled={flagBusy} className="btn-danger !px-3 !py-1.5 text-xs">
                          {t('productDetail.sendFlag')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowFlag(false)}
                          className="btn-secondary !px-3 !py-1.5 text-xs"
                        >
                          Annuler
                        </button>
                      </div>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowFlag(true)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-rose-600"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      {t('productDetail.flagProduct')}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
        </motion.div>
      </div>
    </MotionConfig>
  );
}
