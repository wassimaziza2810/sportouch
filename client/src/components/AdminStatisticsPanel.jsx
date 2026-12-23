import { useEffect, useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, ORDER_STATUS_LABELS } from '../lib/format';

export default function AdminStatisticsPanel({ setError }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [localError, setLocalError] = useState('');

  useEffect(() => {
    let active = true;
    apiRequest('/api/admin/statistics')
      .then((res) => {
        if (active) setStats(res.stats);
      })
      .catch((err) => {
        if (active) {
          setLocalError(err.message);
          if (setError) setError(err.message);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [setError]);

  if (loading) return <div className="mt-4 h-28 animate-pulse rounded-2xl bg-slate-100" />;
  if (localError || !stats) {
    return (
      <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
        {localError || 'Statistiques indisponibles.'}
      </div>
    );
  }

  const statusOrder = ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUSED'];

  return (
    <div className="mt-4 space-y-4">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <BarChart3 className="h-4 w-4 text-emerald-600" />
          Statistiques de la plateforme
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Ventes, commissions, reversements vendeurs, facturation et signalements. Montants en TND (3 décimales).
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: 'Ventes encaissées', value: formatTnd(stats.grossSalesTnd), tone: 'text-slate-900' },
          { label: 'Commissions encaissées', value: formatTnd(stats.collectedFeesTnd), tone: 'text-emerald-700' },
          { label: 'Commissions en attente', value: formatTnd(stats.pendingFeesTnd), tone: 'text-amber-600' },
          { label: 'Reversements vendeurs', value: formatTnd(stats.sellerPayoutsTnd), tone: 'text-slate-900' },
          { label: 'Total facturé', value: formatTnd(stats.invoices.totalTnd), tone: 'text-emerald-700' },
          { label: 'Abonnements facturés', value: formatTnd(stats.invoices.subscriptionTnd), tone: 'text-slate-900' },
          { label: 'Revenu abonnements / mois', value: formatTnd(stats.monthlySubscriptionRunRateTnd), tone: 'text-slate-900' },
          { label: 'Remboursements', value: formatTnd(stats.refundedTnd), tone: 'text-rose-600' },
        ].map((k) => (
          <div key={k.label} className="card p-4">
            <div className="text-xs font-semibold text-slate-500">{k.label}</div>
            <div className={`tabular-nums mt-1 text-lg font-extrabold ${k.tone}`}>{k.value}</div>
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-5">
          <h3 className="text-sm font-bold text-slate-900">Commandes par statut</h3>
          <div className="mt-3 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Total commandes</span>
              <span className="tabular-nums font-bold text-slate-900">{stats.ordersCount}</span>
            </div>
            <div className="flex justify-between text-slate-500">
              <span>Commandes payées</span>
              <span className="tabular-nums font-bold text-slate-900">{stats.paidOrdersCount}</span>
            </div>
            <div className="my-2 border-t border-slate-100" />
            {statusOrder.map((code) => (
              <div key={code} className="flex justify-between text-slate-600">
                <span>{ORDER_STATUS_LABELS[code] || code}</span>
                <span className="tabular-nums font-semibold text-slate-900">{stats.ordersByStatus[code] || 0}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-slate-900">Vendeurs par forfait</h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            {stats.approvedSellers} boutique(s) approuvée(s) · {stats.plansCount} forfait(s)
          </p>
          <div className="mt-3 space-y-2 text-xs">
            {stats.sellersByPlan.length === 0 && <p className="text-slate-500">Aucune boutique approuvée.</p>}
            {stats.sellersByPlan.map((p) => (
              <div key={p.code} className="rounded-xl bg-slate-50 p-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">{p.nameFr}</span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-600 ring-1 ring-slate-200">
                    {p.count} boutique(s)
                  </span>
                </div>
                <div className="tabular-nums mt-1 text-[11px] text-slate-500">
                  {formatTnd(p.monthlyPriceTnd)} / mois · commission {p.commissionRatePct} %
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-slate-900">Signalements & factures</h3>
          <div className="mt-3 space-y-1.5 text-xs text-slate-600">
            <div className="flex justify-between">
              <span>Signalements ouverts</span>
              <span className="tabular-nums font-bold text-amber-700">{stats.flags.open}</span>
            </div>
            <div className="flex justify-between">
              <span>Signalements résolus</span>
              <span className="tabular-nums font-bold text-emerald-700">{stats.flags.resolved}</span>
            </div>
            <div className="flex justify-between">
              <span>Signalements rejetés</span>
              <span className="tabular-nums font-bold text-slate-700">{stats.flags.dismissed}</span>
            </div>
            <div className="my-2 border-t border-slate-100" />
            <div className="flex justify-between">
              <span>Factures émises</span>
              <span className="tabular-nums font-bold text-slate-900">{stats.invoices.issuedCount}</span>
            </div>
            <div className="flex justify-between">
              <span>Factures annulées</span>
              <span className="tabular-nums font-bold text-slate-900">{stats.invoices.cancelledCount}</span>
            </div>
            <div className="flex justify-between">
              <span>Commissions facturées</span>
              <span className="tabular-nums font-bold text-slate-900">{formatTnd(stats.invoices.commissionTnd)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-xs">
          <thead className="border-b border-slate-200 bg-slate-50 uppercase text-slate-500">
            <tr>
              <th className="px-4 py-3">Forfait</th>
              <th className="px-4 py-3 text-right">Prix mensuel</th>
              <th className="px-4 py-3 text-right">Commission</th>
              <th className="px-4 py-3 text-right">Annonces actives max</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(stats.plans || []).map((p) => (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="px-4 py-3 font-semibold text-slate-800">
                  {p.nameFr} <span className="font-mono text-[10px] text-slate-400">{p.code}</span>
                </td>
                <td className="tabular-nums px-4 py-3 text-right text-slate-700">{formatTnd(p.monthlyPriceTnd)}</td>
                <td className="tabular-nums px-4 py-3 text-right text-slate-700">{p.commissionRatePct} %</td>
                <td className="tabular-nums px-4 py-3 text-right text-slate-700">
                  {p.maxActiveProducts === null ? 'Illimité' : p.maxActiveProducts}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
