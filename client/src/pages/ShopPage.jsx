import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, MapPin, Search, PackageOpen, ShieldCheck, Store } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatDateFr } from '../lib/format';
import { useLanguage } from '../context/LanguageContext';
import ProductCard from '../components/ProductCard';
import LoadingScreen from '../components/LoadingScreen';

export default function ShopPage() {
  const { t } = useLanguage();
  const { slug } = useParams();
  const [shop, setShop] = useState(null);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [qInput, setQInput] = useState('');
  const [query, setQuery] = useState({ q: '', condition: '', sort: 'recent', sport: '', page: 0 });

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const params = new URLSearchParams();
    if (query.q) params.set('q', query.q);
    if (query.condition) params.set('condition', query.condition);
    if (query.sort && query.sort !== 'recent') params.set('sort', query.sort);
    if (query.sport) params.set('sport', query.sport);
    if (query.page > 1) params.set('page', String(query.page));
    const qs = params.toString();
    apiRequest(`/api/shops/${slug}${qs ? `?${qs}` : ''}`)
      .then((res) => {
        if (!active) return;
        setShop(res.shop);
        setProducts(res.products || []);
        setPagination(res.pagination || null);
      })
      .catch((err) => {
        if (active) setError(err.message || t('shop.notFound'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug, query]);

  function handleSubmit(e) {
    e.preventDefault();
    setQuery((prev) => ({ ...prev, q: qInput.trim(), page: 0 }));
  }

  if (loading && !shop) return <LoadingScreen label={t('shop.loading')} />;

  if (error && !shop) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <Store className="mx-auto h-10 w-10 text-slate-300" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">{t('shop.unavailable')}</h1>
        <p className="mt-1 text-sm text-slate-500">{error}</p>
        <Link to="/boutiques" className="btn-primary mt-5">
          <ArrowLeft className="h-4 w-4" />
          {t('shop.seeAll')}
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/boutiques" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700">
          <ArrowLeft className="h-3.5 w-3.5" />
          {t('shop.allShops')}
        </Link>

        {/* Shop header */}
        <div className="card mt-4 overflow-hidden">
          <div className="h-20 bg-gradient-to-r from-slate-900 via-emerald-900 to-emerald-700 sm:h-24" />
          <div className="px-5 pb-5 sm:px-7">
            <div className="-mt-9 flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-end gap-4">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-4 border-white bg-slate-100 text-lg font-extrabold text-emerald-700 shadow-lg">
                  {shop.logoUrl ? (
                    <img src={shop.logoUrl} alt={shop.shopName} className="h-full w-full object-cover" />
                  ) : (
                    shop.shopName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="pb-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl font-extrabold text-slate-900 sm:text-2xl">{shop.shopName}</h1>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        shop.sellerType === 'SELLER_BUSINESS'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {shop.sellerType === 'SELLER_BUSINESS' ? t('shop.proNew') : t('productDetail.individualUsed')}
                    </span>
                  </div>
                  {shop.slogan && <p className="mt-0.5 text-sm font-medium text-slate-500">{shop.slogan}</p>}
                </div>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" />
                {t('shop.verified')}
              </span>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-slate-600">{shop.description}</p>

            <div className="mt-4 flex flex-wrap items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5" />
                {shop.city}
              </span>
              <span>· {t('productDetail.memberSince')} {formatDateFr(shop.createdAt)}</span>
              {(shop.sports || []).map((sp) => (
                <span key={sp.id} className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                  {sp.nameFr}
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* Shop filters */}
        <div className="mt-6 flex flex-col gap-2 sm:flex-row">
          <form onSubmit={handleSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <input
                type="search"
                className="input-field !pl-9"
                placeholder={t('shop.searchIn', { name: shop.shopName })}
                value={qInput}
                onChange={(e) => setQInput(e.target.value)}
              />
            </div>
            <button type="submit" className="btn-primary shrink-0 !px-4 text-xs">
              {t('common.search')}
            </button>
          </form>
          <div className="flex gap-2">
            <select
              className="input-field !w-auto text-xs"
              value={query.condition}
              onChange={(e) => setQuery((prev) => ({ ...prev, condition: e.target.value, page: 0 }))}
            >
              <option value="">{t('shop.allConditions')}</option>
              <option value="NEW">Neuf</option>
              <option value="USED">Occasion</option>
            </select>
            <select
              className="input-field !w-auto text-xs"
              value={query.sort}
              onChange={(e) => setQuery((prev) => ({ ...prev, sort: e.target.value, page: 0 }))}
            >
              <option value="recent">{t('products.sortRecent')}</option>
              <option value="price_asc">{t('products.sortPriceAsc')}</option>
              <option value="price_desc">{t('products.sortPriceDesc')}</option>
              <option value="name_asc">{t('products.sortName')}</option>
            </select>
          </div>
        </div>

        {shop.sports?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setQuery((prev) => ({ ...prev, sport: '', page: 0 }))}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                !query.sport ? 'bg-emerald-600 text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t('common.all')}
            </button>
            {shop.sports.map((sp) => (
              <button
                key={sp.id}
                type="button"
                onClick={() => setQuery((prev) => ({ ...prev, sport: sp.slug, page: 0 }))}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                  query.sport === sp.slug
                    ? 'bg-emerald-600 text-white'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {sp.nameFr}
              </button>
            ))}
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
        )}

        {loading ? (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="card h-64 animate-pulse bg-slate-100" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="card mt-6 flex flex-col items-center gap-2 p-10 text-center">
            <PackageOpen className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">{t('shop.noListings')}</p>
            <p className="text-xs text-slate-500">{t('shop.noValidated')}</p>
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={pagination.page <= 1}
              onClick={() => setQuery((prev) => ({ ...prev, page: Math.max(1, prev.page - 1) }))}
              className="btn-secondary !py-2 text-xs"
            >
              {t('common.prev')}
            </button>
            <span className="text-xs font-semibold text-slate-600">
              {t('common.page')} {pagination.page} / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={pagination.page >= pagination.totalPages}
              onClick={() => setQuery((prev) => ({ ...prev, page: prev.page + 1 }))}
              className="btn-secondary !py-2 text-xs"
            >
              {t('common.next')}
            </button>
          </div>
        )}
      </motion.div>
    </div>
  );
}
