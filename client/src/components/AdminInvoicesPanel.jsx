import { useEffect, useState } from 'react';
import { Receipt, Plus } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateFr, INVOICE_TYPE_LABELS } from '../lib/format';
import StatusBadge from './StatusBadge';

const TYPE_FILTERS = [
  { code: '', label: 'Tous' },
  { code: 'COMMISSION', label: 'Commissions' },
  { code: 'PLAN_SUBSCRIPTION', label: 'Abonnements' },
];

const STATUS_FILTERS = [
  { code: '', label: 'Tous statuts' },
  { code: 'ISSUED', label: 'Émises' },
  { code: 'CANCELLED', label: 'Annulées' },
];

export default function AdminInvoicesPanel({ notify, setError, refreshAll }) {
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [localError, setLocalError] = useState('');
  const [month, setMonth] = useState(new Date().toISOString().slice(0, 7));
  const [busy, setBusy] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (typeFilter) params.set('type', typeFilter);
      if (statusFilter) params.set('status', statusFilter);
      const qs = params.toString();
      const res = await apiRequest(`/api/admin/invoices${qs ? `?${qs}` : ''}`);
      setInvoices(res.invoices || []);
      setSummary(res.summary || null);
      setLocalError('');
    } catch (err) {
      setLocalError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [typeFilter, statusFilter]);

  async function handleGenerate(e) {
    e.preventDefault();
    setBusy(true);
    setLocalError('');
    try {
      const res = await apiRequest('/api/admin/invoices/generate-subscriptions', {
        method: 'POST',
        body: { month },
      });
      notify(res.message);
      await load();
      if (refreshAll) refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <Receipt className="h-4 w-4 text-emerald-600" />
          Factures plateforme
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Factures de commission (émises quand les frais plateforme sont encaissés après la fenêtre de retour) et
          factures d’abonnement mensuel des boutiques.
        </p>
      </div>

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Factures émises', value: summary.issuedCount, tone: 'text-slate-900' },
            { label: 'Commissions facturées', value: formatTnd(summary.commissionTnd), tone: 'text-emerald-700' },
            { label: 'Abonnements facturés', value: formatTnd(summary.subscriptionTnd), tone: 'text-emerald-700' },
            { label: 'Total facturé', value: formatTnd(summary.totalTnd), tone: 'text-slate-900' },
          ].map((k) => (
            <div key={k.label} className="card p-4">
              <div className="text-xs font-semibold text-slate-500">{k.label}</div>
              <div className={`tabular-nums mt-1 text-lg font-extrabold ${k.tone}`}>{k.value}</div>
            </div>
          ))}
        </div>
      )}

      <form onSubmit={handleGenerate} className="card flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label-text">Générer les factures d’abonnement du mois</label>
          <input
            type="month"
            required
            className="input-field !py-1.5 text-xs"
            value={month}
            onChange={(e) => setMonth(e.target.value)}
          />
        </div>
        <button type="submit" disabled={busy} className="btn-primary !px-3 !py-2 text-xs">
          <Plus className="h-3.5 w-3.5" />
          {busy ? 'Génération...' : 'Générer les abonnements'}
        </button>
        <p className="w-full text-[11px] text-slate-400 sm:w-auto">
          Les boutiques dont le forfait est gratuit ne reçoivent pas de facture. Une facture existante n’est jamais
          recréée.
        </p>
      </form>

      <div className="flex flex-wrap gap-2">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.code || 'all-type'}
            type="button"
            onClick={() => setTypeFilter(f.code)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              typeFilter === f.code
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-slate-200" />
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.code || 'all-status'}
            type="button"
            onClick={() => setStatusFilter(f.code)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              statusFilter === f.code
                ? 'bg-slate-900 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {localError && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{localError}</div>
      )}

      {loading ? (
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
      ) : invoices.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">Aucune facture pour ce filtre.</div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Numéro</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Boutique</th>
                <th className="px-4 py-3">Référence</th>
                <th className="px-4 py-3 text-right">Montant</th>
                <th className="px-4 py-3 text-right">Taux</th>
                <th className="px-4 py-3 text-right">Part vendeur</th>
                <th className="px-4 py-3">Émise le</th>
                <th className="px-4 py-3">Échéance</th>
                <th className="px-4 py-3">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className={`hover:bg-slate-50/70 ${inv.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 text-slate-600">{INVOICE_TYPE_LABELS[inv.type] || inv.type}</td>
                  <td className="px-4 py-3 text-slate-700">{inv.shopName || '—'}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {inv.orderNumber || inv.periodKey || '—'}
                    {inv.planName ? ` · ${inv.planName}` : ''}
                  </td>
                  <td className="tabular-nums px-4 py-3 text-right font-bold text-slate-900">
                    {formatTnd(inv.amountTnd)}
                  </td>
                  <td className="tabular-nums px-4 py-3 text-right text-slate-600">
                    {inv.commissionRatePct ? `${inv.commissionRatePct} %` : '—'}
                  </td>
                  <td className="tabular-nums px-4 py-3 text-right text-slate-600">
                    {inv.sellerPayoutTnd ? formatTnd(inv.sellerPayoutTnd) : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateFr(inv.issuedAt)}</td>
                  <td className="px-4 py-3 text-slate-500">{inv.dueAt ? formatDateFr(inv.dueAt) : '—'}</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={inv.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
