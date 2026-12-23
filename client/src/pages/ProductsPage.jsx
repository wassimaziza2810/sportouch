import { useEffect, useMemo, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, SlidersHorizontal, X, PackageOpen } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import ProductCard from '../components/ProductCard';
import Reveal from '../components/Reveal';

export default function ProductsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sports, setSports] = useState([]);
  const [products, setProducts] = useState([]);
  const [pagination, setPagination] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const qParam = searchParams.get('q') || '';
  const minParam = searchParams.get('minPrice') || '';
  const maxParam = searchParams.get('maxPrice') || '';
  const [qInput, setQInput] = useState(qParam);
  const [minInput, setMinInput] = useState(minParam);
  const [maxInput, setMaxInput] = useState(maxParam);

  const paramsString = searchParams.toString();
  const selectedSportSlug = searchParams.get('sport') || '';
  const selectedCondition = searchParams.get('condition') || '';
  const selectedSort = searchParams.get('sort') || 'recent';
  const currentPage = Number(searchParams.get('page') || 1);

  const selectedSport = useMemo(
    () => sports.find((s) => s.slug === selectedSportSlug) || null,
    [sports, selectedSportSlug]
  );
  const schemaFields = selectedSport?.filterSchema?.fields || [];

  useEffect(() => {
    apiRequest('/api/meta/sports')
      .then((res) => setSports(res.sports || []))
      .catch(() => {});
  }, []);

  useEffect(() => {
    setQInput(qParam);
    setMinInput(minParam);
    setMaxInput(maxParam);
  }, [qParam, minParam, maxParam]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    apiRequest(`/api/products${paramsString ? `?${paramsString}` : ''}`)
      .then((res) => {
        if (!active) return;
        setProducts(res.products || []);
        setPagination(res.pagination || null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message || t('products.loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [paramsString]);

  function updateParams(patch, resetPage = true) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(patch)) {
      if (value === '' || value === null || value === undefined) next.delete(key);
      else next.set(key, value);
    }
    if (resetPage) next.delete('page');
    setSearchParams(next);
  }

  function handleSportClick(slug) {
    const patch = { sport: selectedSportSlug === slug ? '' : slug };
    // Reset sport-specific attributes when switching sport
    for (const key of Array.from(searchParams.keys())) {
      if (key.startsWith('attr_')) patch[key] = '';
    }
    updateParams(patch);
  }

  function handleSearchSubmit(e) {
    e.preventDefault();
    updateParams({ q: qInput.trim(), minPrice: minInput, maxPrice: maxInput });
  }

  function clearAll() {
    setSearchParams(new URLSearchParams());
    setQInput('');
    setMinInput('');
    setMaxInput('');
  }

  const hasActiveFilters =
    qParam ||
    selectedSportSlug ||
    selectedCondition ||
    minParam ||
    maxParam ||
    schemaFields.some((f) => searchParams.get(`attr_${f.key}`));

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900 sm:text-3xl">{t('products.title')}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {t('products.subtitle')}
            </p>
          </div>
          {pagination && !loading && (
            <span className="text-xs font-semibold text-slate-500">
              {pagination.total} {pagination.total > 1 ? t('common.products') : t('common.product')}
            </span>
          )}
        </div>

        {/* Search + mobile filter toggle */}
        <form onSubmit={handleSearchSubmit} className="mt-4 flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              className="input-field !pl-9"
              placeholder={t('products.searchPlaceholder')}
              value={qInput}
              onChange={(e) => setQInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary shrink-0 !px-4">
            <Search className="h-4 w-4" />
            <span className="hidden sm:inline">{t('common.search')}</span>
          </button>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`btn-secondary shrink-0 !px-3 md:hidden ${showFilters ? '!bg-emerald-50 !text-emerald-700' : ''}`}
            aria-label={t('common.filters')}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </form>

        {/* Sport chips */}
        <div className="mt-4 flex gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleSportClick('')}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              !selectedSportSlug
                ? 'bg-emerald-600 text-white'
                : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {t('products.allSports')}
          </button>
          {sports.map((sport) => (
            <button
              key={sport.id}
              type="button"
              onClick={() => handleSportClick(sport.slug)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedSportSlug === sport.slug
                  ? 'bg-emerald-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {sport.nameFr}
            </button>
          ))}
        </div>

        {/* Filters panel (always visible on desktop) */}
        <div className={`${showFilters ? 'block' : 'hidden'} mt-4 md:block`}>
          <div className="card space-y-4 p-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <span className="label-text">{t('products.condition')}</span>
                <div className="flex gap-1.5">
                  {[
                    { code: '', label: t('common.all') },
                    { code: 'NEW', label: t('common.new') },
                    { code: 'USED', label: t('common.used') },
                  ].map((opt) => (
                    <button
                      key={opt.code || 'all'}
                      type="button"
                      onClick={() => updateParams({ condition: opt.code })}
                      className={`flex-1 rounded-lg px-2 py-1.5 text-xs font-semibold transition ${
                        selectedCondition === opt.code
                          ? 'bg-slate-900 text-white'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="label-text">{t('products.priceMin')}</span>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  className="input-field !py-1.5 text-xs"
                  placeholder="0.000"
                  value={minInput}
                  onChange={(e) => setMinInput(e.target.value)}
                />
              </div>

              <div>
                <span className="label-text">{t('products.priceMax')}</span>
                <input
                  type="number"
                  min="0"
                  step="0.001"
                  className="input-field !py-1.5 text-xs"
                  placeholder={t('products.unlimited')}
                  value={maxInput}
                  onChange={(e) => setMaxInput(e.target.value)}
                />
              </div>

              <div>
                <span className="label-text">{t('products.sortBy')}</span>
                <select
                  className="input-field !py-1.5 text-xs"
                  value={selectedSort}
                  onChange={(e) => updateParams({ sort: e.target.value === 'recent' ? '' : e.target.value })}
                >
                  <option value="recent">{t('products.sortRecent')}</option>
                  <option value="price_asc">{t('products.sortPriceAsc')}</option>
                  <option value="price_desc">{t('products.sortPriceDesc')}</option>
                  <option value="name_asc">{t('products.sortName')}</option>
                </select>
              </div>
            </div>

            {schemaFields.length > 0 && (
              <div className="border-t border-slate-100 pt-3">
                <div className="text-xs font-bold uppercase tracking-wide text-slate-500">
                  {t('products.filtersFor')} {selectedSport.nameFr}
                </div>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {schemaFields.map((field) => (
                    <div key={field.key}>
                      <label className="label-text">{field.labelFr}</label>
                      <select
                        className="input-field !py-1.5 text-xs"
                        value={searchParams.get(`attr_${field.key}`) || ''}
                        onChange={(e) => updateParams({ [`attr_${field.key}`]: e.target.value })}
                      >
                        <option value="">{t('common.all')}</option>
                        {(field.options || []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <span className="text-xs text-slate-500">{t('products.pricesTnd')}</span>
              <div className="flex gap-2">
                <button type="button" onClick={handleSearchSubmit} className="btn-secondary !px-3 !py-1.5 text-xs">
                  {t('products.applyPrice')}
                </button>
                {hasActiveFilters && (
                  <button type="button" onClick={clearAll} className="btn-secondary !px-3 !py-1.5 text-xs">
                    <X className="h-3.5 w-3.5" />
                    {t('common.reset')}
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-6 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {loading ? (
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {Array.from({ length: 8 }).map((_, i) => (
              <div key={i} className="card h-64 animate-pulse bg-slate-100" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="card mt-6 flex flex-col items-center gap-3 p-10 text-center">
            <PackageOpen className="h-10 w-10 text-slate-300" />
            <div>
              <p className="text-sm font-bold text-slate-800">{t('products.noneFound')}</p>
              <p className="mt-1 text-xs text-slate-500">
                {t('products.tryFilters')}
              </p>
            </div>
            {hasActiveFilters && (
              <button type="button" onClick={clearAll} className="btn-secondary !py-2 text-xs">
                {t('products.clearFilters')}
              </button>
            )}
          </div>
        ) : (
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {products.map((product, index) => (
              <Reveal key={product.id} delay={Math.min(index, 8) * 0.03} className="h-full">
                <ProductCard product={product} />
              </Reveal>
            ))}
          </div>
        )}

        {pagination && pagination.totalPages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => updateParams({ page: currentPage - 1 > 1 ? currentPage - 1 : '' }, false)}
              className="btn-secondary !py-2 text-xs"
            >
              {t('common.prev')}
            </button>
            <span className="text-xs font-semibold text-slate-600">
              {t('common.page')} {pagination.page} / {pagination.totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= pagination.totalPages}
              onClick={() => updateParams({ page: currentPage + 1 }, false)}
              className="btn-secondary !py-2 text-xs"
            >
              {t('common.next')}
            </button>
          </div>
        )}

        <p className="mt-8 text-center text-xs text-slate-400">
          {t('products.sellerCta')}{' '}
          <Link to="/devenir-vendeur" className="font-semibold text-emerald-700 hover:underline">
            {t('products.openShop')}
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
