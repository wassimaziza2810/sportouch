import { useEffect, useState } from 'react';
import { Receipt } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateFr, INVOICE_TYPE_LABELS } from '../lib/format';
import StatusBadge from '../components/StatusBadge';

export default function SellerInvoicesPanel() {
  const [invoices, setInvoices] = useState([]);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/seller/invoices');
      setInvoices(res.invoices || []);
      setSummary(res.summary || null);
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

  if (loading) {
    return (
      <div className="mt-6 space-y-2">
        {[1, 2].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-100" />
        ))}
      </div>
    );
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <Receipt className="h-5 w-5 text-emerald-600" />
          Factures & commissions
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Commission plateforme prélevée sur chaque commande après la fenêtre de retour, et abonnement mensuel de votre
          forfait. Les montants sont en TND (3 décimales).
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      {summary && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            { label: 'Factures émises', value: summary.issuedCount, tone: 'text-slate-900' },
            { label: 'Commissions', value: formatTnd(summary.commissionTnd), tone: 'text-slate-900' },
            { label: 'Abonnements', value: formatTnd(summary.subscriptionTnd), tone: 'text-slate-900' },
            { label: 'Total', value: formatTnd(summary.totalTnd), tone: 'text-emerald-700' },
          ].map((k) => (
            <div key={k.label} className="card p-4">
              <div className="text-xs font-semibold text-slate-500">{k.label}</div>
              <div className={`tabular-nums mt-1 text-lg font-extrabold ${k.tone}`}>{k.value}</div>
            </div>
          ))}
        </div>
      )}

      {invoices.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-10 text-center">
          <Receipt className="h-9 w-9 text-slate-300" />
          <p className="text-sm font-bold text-slate-800">Aucune facture</p>
          <p className="text-xs text-slate-500">Vos factures de commission et d’abonnement apparaîtront ici.</p>
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
              <tr>
                <th className="px-4 py-3">Numéro</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Référence</th>
                <th className="px-4 py-3">Période</th>
                <th className="px-4 py-3 text-right">Montant</th>
                <th className="px-4 py-3 text-right">Part vendeur</th>
                <th className="px-4 py-3">Émise le</th>
                <th className="px-4 py-3">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {invoices.map((inv) => (
                <tr key={inv.id} className={`hover:bg-slate-50/70 ${inv.status === 'CANCELLED' ? 'opacity-60' : ''}`}>
                  <td className="px-4 py-3 font-mono font-semibold text-slate-800">{inv.invoiceNumber}</td>
                  <td className="px-4 py-3 text-slate-600">{INVOICE_TYPE_LABELS[inv.type] || inv.type}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {inv.orderNumber || inv.planName || '—'}
                    {inv.commissionRatePct ? ` · ${inv.commissionRatePct} %` : ''}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{inv.periodKey || '—'}</td>
                  <td className="tabular-nums px-4 py-3 text-right font-bold text-slate-900">
                    {formatTnd(inv.amountTnd)}
                  </td>
                  <td className="tabular-nums px-4 py-3 text-right text-slate-600">
                    {inv.sellerPayoutTnd ? formatTnd(inv.sellerPayoutTnd) : '—'}
                  </td>
                  <td className="px-4 py-3 text-slate-500">{formatDateFr(inv.issuedAt)}</td>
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
