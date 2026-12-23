import { Link } from 'react-router-dom';
import { MapPin, ImageOff } from 'lucide-react';
import { formatTnd } from '../lib/format';
import { useLanguage } from '../context/LanguageContext';

export default function ProductCard({ product }) {
  const { t } = useLanguage();
  const image = product.images?.[0]?.url;
  const conditionCls =
    product.condition === 'NEW'
      ? 'bg-pitch-600 text-cream-50'
      : 'bg-solar-500 text-ink-950';

  return (
    <Link
      to={`/produit/${product.id}`}
      className="card card-interactive group flex h-full flex-col overflow-hidden"
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden bg-cream-200">
        {image ? (
          <img
            src={image}
            alt={product.name}
            width="400"
            height="300"
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1 bg-gradient-to-br from-cream-200 to-cream-300 text-ink-500">
            <ImageOff className="h-6 w-6 opacity-60" />
            <span className="text-[11px] font-semibold">{product.sport?.nameFr || t('productCard.sportFallback')}</span>
          </div>
        )}
        <span
          className={`absolute left-3 top-3 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide shadow-sm ${conditionCls}`}
        >
          {t('labels.condition.' + product.condition) || product.condition}
        </span>
        {product.stock === 0 && (
          <span className="absolute right-3 top-3 rounded-full bg-ink-950/85 px-2.5 py-0.5 text-[10px] font-bold text-cream-50">
            {t('productCard.rupture')}
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col p-4">
        <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-solar-700">
          {product.sport?.nameFr}
        </div>
        <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-snug text-ink-950">
          {product.name}
        </h3>
        <div className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-500">
          <MapPin className="h-3 w-3 shrink-0" />
          <span className="truncate">
            {product.seller?.shopName}
            {product.seller?.city ? ` · ${product.seller.city}` : ''}
          </span>
        </div>
        <div className="mt-auto flex items-end justify-between gap-2 pt-3">
          <span className="tabular-nums font-display text-lg font-bold leading-none text-ink-950">
            {formatTnd(product.priceTnd)}
          </span>
          <span className="shrink-0 text-[11px] font-medium text-ink-500">
            {product.stock > 0 ? t('productCard.inStockCount', { count: product.stock }) : t('productCard.unavailable')}
          </span>
        </div>
      </div>
    </Link>
  );
}
