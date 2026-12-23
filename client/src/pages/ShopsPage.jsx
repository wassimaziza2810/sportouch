import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MapPin, Store, ArrowRight, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { useLanguage } from '../context/LanguageContext';
import LoadingScreen from '../components/LoadingScreen';

export default function ShopsPage() {
  const { t } = useLanguage();
  const [shops, setShops] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/api/meta/shops')
      .then((res) => {
        if (active) setShops(res.shops || []);
      })
      .catch((err) => {
        if (active) setError(err.message || t('shops.loadError'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <LoadingScreen label={t('shops.loading')} />;

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex items-center gap-2 text-emerald-700">
          <Store className="h-5 w-5" />
          <span className="text-xs font-bold uppercase tracking-widest">{t('shops.verified')}</span>
        </div>
        <h1 className="mt-1 text-2xl font-extrabold text-slate-900 sm:text-3xl">{t('shops.title')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {t('shops.subtitle')}
        </p>

        {error && (
          <div className="mt-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        {shops.length === 0 ? (
          <div className="card mt-6 p-10 text-center text-sm text-slate-500">{t('shops.none')}</div>
        ) : (
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {shops.map((shop) => (
              <Link
                key={shop.id}
                to={`/boutiques/${shop.shopSlug}`}
                className="card group flex items-start gap-4 p-5 transition hover:-translate-y-0.5 hover:shadow-lg"
              >
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-slate-100 text-base font-extrabold text-emerald-700">
                  {shop.logoUrl ? (
                    <img src={shop.logoUrl} alt={shop.shopName} className="h-full w-full object-cover" />
                  ) : (
                    shop.shopName.slice(0, 2).toUpperCase()
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-base font-bold text-slate-900 group-hover:text-emerald-700">
                      {shop.shopName}
                    </h2>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
                      {shop.sellerType === 'SELLER_BUSINESS' ? t('productDetail.proNew') : t('productDetail.individualUsed')}
                    </span>
                  </div>
                  {shop.slogan && <p className="mt-0.5 text-xs font-medium text-slate-500">{shop.slogan}</p>}
                  <p className="mt-2 line-clamp-2 text-sm text-slate-600">{shop.description}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {shop.city}
                    </span>
                    {(shop.sports || []).slice(0, 3).map((sp) => (
                      <span key={sp.id} className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600">
                        {sp.nameFr}
                      </span>
                    ))}
                  </div>
                  <span className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {t('shops.visit')}
                    <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </motion.div>
    </div>
  );
}
