import { useEffect, useState } from 'react';
import {
  Check,
  X,
  Ban,
  RotateCcw,
  Search,
  ImageOff,
  AlertTriangle,
  MessageSquareWarning,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr, CONDITION_LABELS, APPEAL_LABELS } from '../lib/format';
import StatusBadge from './StatusBadge';

const STATUS_FILTERS = [
  { code: '', label: 'Toutes' },
  { code: 'PENDING', label: 'En attente' },
  { code: 'APPROVED', label: 'En ligne' },
  { code: 'REJECTED', label: 'Refusées' },
  { code: 'SUSPENDED', label: 'Suspendues' },
  { code: 'ARCHIVED', label: 'Archivées' },
];

export default function AdminProductsPanel({ notify, setError, refreshAll }) {
  const [products, setProducts] = useState([]);
  const [statusFilter, setStatusFilter] = useState('PENDING');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [localError, setLocalError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      if (onlyFlagged) params.set('flag', 'open');
      if (search) params.set('search', search);
      const res = await apiRequest(`/api/admin/products${params.toString() ? `?${params.toString()}` : ''}`);
      setProducts(res.products || []);
      setLocalError('');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter, onlyFlagged, search]);

  async function handleAction(product, action, promptLabel) {
    let body = {};
    if (promptLabel) {
      const reason = window.prompt(promptLabel) || '';
      if (reason.trim().length < 5) {
        setError('Une justification d’au moins 5 caractères est obligatoire.');
        return;
      }
      body = { reason };
    }
    try {
      const res = await apiRequest(`/api/admin/products/${product.id}/${action}`, {
        method: 'POST',
        body,
      });
      notify(res.message);
      await load();
      refreshAll();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {STATUS_FILTERS.map((f) => (
            <button
              key={f.code || 'all'}
              type="button"
              onClick={() => setStatusFilter(f.code)}
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                statusFilter === f.code
                  ? 'bg-emerald-600 text-white'
                  : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOnlyFlagged((v) => !v)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              onlyFlagged
                ? 'bg-rose-600 text-white'
                : 'bg-white text-rose-700 ring-1 ring-rose-200 hover:bg-rose-50'
            }`}
          >
            Signalées
          </button>
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setSearch(searchInput.trim());
          }}
          className="flex gap-2 sm:w-72"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              className="input-field !py-1.5 !pl-9 text-xs"
              placeholder="Produit ou boutique..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-secondary !px-3 !py-1.5 text-xs">
            OK
          </button>
        </form>
      </div>

      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {localError}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">Aucune annonce trouvée pour ces filtres.</div>
      ) : (
        <div className="space-y-3">
          {products.map((p) => (
            <div key={p.id} className="card p-5">
              <div className="flex flex-wrap items-start gap-4">
                <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  {p.images?.[0]?.url ? (
                    <img src={p.images[0].url} alt={p.name} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <ImageOff className="h-7 w-7" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-base font-bold text-slate-900">{p.name}</h3>
                    <StatusBadge status={p.status} label={p.status === 'APPROVED' ? 'En ligne' : undefined} />
                    <span
                      className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                        p.condition === 'NEW' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'
                      }`}
                    >
                      {CONDITION_LABELS[p.condition]}
                    </span>
                    {p.counts?.flags > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-bold text-rose-700">
                        <MessageSquareWarning className="h-3 w-3" />
                        {p.counts.flags} signalement{p.counts.flags > 1 ? 's' : ''}
                      </span>
                    )}
                  </div>

                  <p className="mt-1 text-xs text-slate-500">
                    <strong className="text-slate-700">{p.seller?.shopName}</strong> ({p.seller?.user?.fullName} ·{' '}
                    {p.seller?.user?.email}) · {p.sport?.nameFr}
                  </p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    <span className="tabular-nums font-bold text-emerald-700">{formatTnd(p.priceTnd)}</span> · Stock :{' '}
                    {p.stock}
                    {p.variants?.length > 0 ? ` · ${p.variants.length} variante(s)` : ''} · Créée le{' '}
                    {formatDateTimeFr(p.createdAt)}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm text-slate-700">{p.description}</p>

                  {p.status === 'REJECTED' && p.rejectionReason && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-1.5 text-xs text-rose-800">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>Refus :</strong> {p.rejectionReason}
                      </span>
                    </p>
                  )}
                  {p.status === 'SUSPENDED' && p.suspensionReason && (
                    <p className="mt-2 flex items-start gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs text-slate-700">
                      <Ban className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <span>
                        <strong>Suspension :</strong> {p.suspensionReason}
                      </span>
                    </p>
                  )}
                  {p.appealMessage && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                      <strong>{APPEAL_LABELS[p.appealStatus] || p.appealStatus} :</strong> {p.appealMessage}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2">
                  {['PENDING', 'REJECTED', 'SUSPENDED'].includes(p.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(p, 'approve')}
                      className="btn-primary !px-3 !py-2 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approuver
                    </button>
                  )}
                  {['PENDING', 'APPROVED'].includes(p.status) && (
                    <button
                      type="button"
                      onClick={() => handleAction(p, 'reject', `Motif de refus pour « ${p.name} » :`)}
                      className="btn-danger !px-3 !py-2 text-xs"
                    >
                      <X className="h-3.5 w-3.5" />
                      Refuser
                    </button>
                  )}
                  {p.status === 'APPROVED' && (
                    <button
                      type="button"
                      onClick={() => handleAction(p, 'suspend', `Motif de suspension pour « ${p.name} » :`)}
                      className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Suspendre
                    </button>
                  )}
                  {p.status === 'SUSPENDED' && (
                    <button
                      type="button"
                      onClick={() => handleAction(p, 'unsuspend')}
                      className="btn-primary !px-3 !py-2 text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Réactiver
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
