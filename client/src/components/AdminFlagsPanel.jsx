import { useEffect, useState } from 'react';
import { Check, X, ImageOff, Flag, ExternalLink } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr } from '../lib/format';
import StatusBadge from './StatusBadge';

const FLAG_FILTERS = [
  { code: 'OPEN', label: 'Ouverts' },
  { code: 'RESOLVED', label: 'Résolus' },
  { code: 'DISMISSED', label: 'Rejetés' },
  { code: '', label: 'Tous' },
];

export default function AdminFlagsPanel({ notify, setError, refreshAll }) {
  const [flags, setFlags] = useState([]);
  const [statusFilter, setStatusFilter] = useState('OPEN');
  const [loading, setLoading] = useState(true);
  const [localError, setLocalError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest(`/api/admin/flags${statusFilter ? `?status=${statusFilter}` : ''}`);
      setFlags(res.flags || []);
      setLocalError('');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [statusFilter]);

  async function handleResolve(flag) {
    const dismiss = window.confirm(
      `Signaler « ${flag.product?.name} » comme NON fondé (rejeter le signalement) ?\n\nOK = rejeter le signalement. Annuler = traiter et suspendre l’annonce.`
    );
    let body;
    if (dismiss) {
      const note = window.prompt('Note interne (optionnel) :') || '';
      body = { status: 'DISMISSED', adminNote: note, suspendProduct: false };
    } else {
      const note = window.prompt('Motif de suspension de l’annonce :') || '';
      if (note.trim().length < 5) {
        setError('Un motif d’au moins 5 caractères est requis pour suspendre l’annonce.');
        return;
      }
      body = { status: 'RESOLVED', adminNote: note, suspendProduct: true };
    }

    try {
      const res = await apiRequest(`/api/admin/flags/${flag.id}/resolve`, {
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
      <div className="flex flex-wrap gap-2">
        {FLAG_FILTERS.map((f) => (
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
      </div>

      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {localError}
        </div>
      )}

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : flags.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">
          <Flag className="mx-auto mb-2 h-8 w-8 text-slate-300" />
          Aucun signalement pour ce filtre.
        </div>
      ) : (
        <div className="space-y-3">
          {flags.map((flag) => (
            <div key={flag.id} className="card p-5">
              <div className="flex flex-wrap items-start gap-4">
                <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-slate-100">
                  {flag.product?.images?.[0]?.url ? (
                    <img
                      src={flag.product.images[0].url}
                      alt={flag.product.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-300">
                      <ImageOff className="h-6 w-6" />
                    </div>
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge status={flag.status} />
                    <span className="text-xs text-slate-500">
                      Signalé le {formatDateTimeFr(flag.createdAt)}
                    </span>
                  </div>
                  <p className="mt-2 text-sm font-semibold text-slate-800">
                    Motif : <span className="font-normal">{flag.reason}</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Signalé par :{' '}
                    <strong className="text-slate-700">
                      {flag.reporter?.fullName || flag.reporter?.email || 'Utilisateur supprimé'}
                    </strong>
                  </p>

                  {flag.product && (
                    <div className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-slate-900">{flag.product.name}</strong>
                        {flag.product.status && (
                          <StatusBadge status={flag.product.status} label={flag.product.status === 'APPROVED' ? 'En ligne' : undefined} />
                        )}
                      </div>
                      <div className="mt-0.5">
                        {flag.product.sellerProfile?.shopName} · {flag.product.sport?.nameFr} ·{' '}
                        <span className="tabular-nums font-semibold text-emerald-700">
                          {formatTnd(flag.product.priceTnd)}
                        </span>
                      </div>
                      {flag.product.status === 'APPROVED' && (
                        <a
                          href={`/produit/${flag.product.id}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"
                        >
                          Voir l’annonce <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  )}

                  {flag.adminNote && (
                    <p className="mt-2 rounded-lg bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
                      <strong>Note admin :</strong> {flag.adminNote}
                    </p>
                  )}
                </div>

                {flag.status === 'OPEN' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => handleResolve(flag)}
                      className="btn-primary !px-3 !py-2 text-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Traiter
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          const res = await apiRequest(`/api/admin/flags/${flag.id}/resolve`, {
                            method: 'POST',
                            body: { status: 'DISMISSED' },
                          });
                          notify(res.message);
                          await load();
                          refreshAll();
                        } catch (err) {
                          setError(err.message);
                        }
                      }}
                      className="btn-secondary !px-3 !py-2 text-xs"
                    >
                      <X className="h-3.5 w-3.5" />
                      Rejeter
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
