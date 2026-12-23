import { useEffect, useState } from 'react';
import {
  ClipboardList,
  Check,
  X,
  Truck,
  PackageCheck,
  PackageX,
  RotateCcw,
  MapPin,
  Clock,
  ImageOff,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr, PAYMENT_METHOD_LABELS } from '../lib/format';
import StatusBadge from '../components/StatusBadge';

const STATUS_FILTERS = [
  { code: '', label: 'Toutes' },
  { code: 'PLACED', label: 'À confirmer' },
  { code: 'CONFIRMED', label: 'Confirmées' },
  { code: 'SHIPPED', label: 'Expédiées' },
  { code: 'DELIVERED', label: 'Livrées' },
  { code: 'COMPLETED', label: 'Terminées' },
  { code: 'CANCELLED', label: 'Annulées' },
  { code: 'REFUSED', label: 'Refusées' },
];

export default function SellerOrdersPanel({ onChanged }) {
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/seller/orders');
      setOrders(res.orders || []);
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

  function notify(msg) {
    setFeedback(msg);
    setError('');
    setTimeout(() => setFeedback(''), 6000);
  }

  async function runAction(order, action, { needsReason = false, promptLabel = '', confirmLabel = '' } = {}) {
    let body = {};
    if (needsReason) {
      const reason = window.prompt(promptLabel) || '';
      if (reason.trim().length < 5) {
        setError('Un motif d’au moins 5 caractères est obligatoire.');
        return;
      }
      body = { reason };
    } else if (confirmLabel && !window.confirm(confirmLabel)) {
      return;
    }

    setBusyId(order.id);
    setError('');
    try {
      const res = await apiRequest(`/api/seller/orders/${order.id}/${action}`, {
        method: 'POST',
        body,
      });
      await load();
      notify(res.message);
      if (onChanged) onChanged();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  const displayed = filter ? orders.filter((o) => o.status === filter) : orders;

  return (
    <div className="mt-6 space-y-4">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <ClipboardList className="h-5 w-5 text-emerald-600" />
          Commandes reçues
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Confirmez les commandes sous 48 h (sinon annulation automatique). Une commande est créée par vendeur.
        </p>
      </div>

      {feedback && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800">
          {error}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {STATUS_FILTERS.map((f) => (
          <button
            key={f.code || 'all'}
            type="button"
            onClick={() => setFilter(f.code)}
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              filter === f.code
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : displayed.length === 0 ? (
        <div className="card flex flex-col items-center gap-2 p-10 text-center">
          <ClipboardList className="h-9 w-9 text-slate-300" />
          <p className="text-sm font-bold text-slate-800">Aucune commande</p>
          <p className="text-xs text-slate-500">Les commandes des acheteurs apparaîtront ici.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayed.map((order) => (
            <div key={order.id} className="card p-4 sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-slate-500">{order.orderNumber}</span>
                    <StatusBadge status={order.status} />
                    <StatusBadge status={order.paymentStatus} />
                  </div>
                  <p className="mt-1 text-[11px] text-slate-400">Créée le {formatDateTimeFr(order.createdAt)}</p>
                </div>
                <div className="text-right">
                  <div className="tabular-nums text-lg font-extrabold text-slate-900">{formatTnd(order.totalTnd)}</div>
                  <div className="text-[11px] text-slate-500">{PAYMENT_METHOD_LABELS[order.paymentMethod]}</div>
                </div>
              </div>

              {/* Buyer & shipping */}
              <div className="mt-3 grid gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600 sm:grid-cols-2">
                <div>
                  <div className="font-bold text-slate-800">{order.buyer?.fullName}</div>
                  <div>{order.buyer?.phone}</div>
                  {order.buyer?.email && <div className="text-[11px] text-slate-400">{order.buyer.email}</div>}
                </div>
                <div>
                  <div className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <MapPin className="h-3 w-3" />
                    {order.shipping.fullName} · {order.shipping.phone}
                  </div>
                  <div>
                    {order.shipping.addressLine}, {order.shipping.city}
                    {order.shipping.postalCode ? ` ${order.shipping.postalCode}` : ''}
                  </div>
                  {order.shipping.notes && <div className="text-[11px] italic">Note : {order.shipping.notes}</div>}
                </div>
              </div>

              {/* Items */}
              <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                {order.items.map((item) => (
                  <div key={item.id} className="flex items-start gap-3 text-xs">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-300">
                      <ImageOff className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold text-slate-800">{item.productName}</div>
                      <div className="text-slate-500">
                        {item.variantName ? `${item.variantName} · ` : ''}Qté {item.quantity} ×{' '}
                        <span className="tabular-nums">{formatTnd(item.unitPriceTnd)}</span>
                      </div>
                    </div>
                    <div className="tabular-nums font-bold text-slate-900">{formatTnd(item.lineTotalTnd)}</div>
                  </div>
                ))}
              </div>

              {/* Amounts snapshot */}
              <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-emerald-50/60 px-3 py-2 text-[11px] text-slate-600 sm:grid-cols-4">
                <div>
                  <div className="uppercase tracking-wide text-slate-400">Sous-total</div>
                  <div className="tabular-nums font-bold text-slate-900">{formatTnd(order.subtotalTnd)}</div>
                </div>
                <div>
                  <div className="uppercase tracking-wide text-slate-400">Commission</div>
                  <div className="tabular-nums font-bold text-slate-900">
                    {order.commissionRatePct} % · {formatTnd(order.commissionAmountTnd)}
                  </div>
                </div>
                <div>
                  <div className="uppercase tracking-wide text-slate-400">Total client</div>
                  <div className="tabular-nums font-bold text-slate-900">{formatTnd(order.totalTnd)}</div>
                </div>
                <div>
                  <div className="uppercase tracking-wide text-slate-400">Stock</div>
                  <div className="font-semibold text-slate-700">
                    {order.status === 'CANCELLED' || order.stockReleasedAt
                      ? 'Restitué'
                      : order.status === 'REFUSED'
                        ? 'En attente retour'
                        : 'Réservé'}
                  </div>
                </div>
              </div>

              {order.status === 'PLACED' && order.autoCancelAt && (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                  <Clock className="h-3.5 w-3.5" />
                  À confirmer avant le {formatDateTimeFr(order.autoCancelAt)}.
                </p>
              )}
              {order.cancelReason && (
                <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <strong>Motif d’annulation :</strong> {order.cancelReason}
                </p>
              )}
              {order.refusalReason && (
                <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 text-[11px] text-rose-800">
                  <strong>Motif de refus :</strong> {order.refusalReason}
                </p>
              )}

              {/* Actions */}
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                {order.capabilities.canConfirm && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => runAction(order, 'confirm')}
                    className="btn-primary !px-3 !py-2 text-xs"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Confirmer
                  </button>
                )}
                {order.capabilities.canShip && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => runAction(order, 'ship')}
                    className="btn-primary !px-3 !py-2 text-xs"
                  >
                    <Truck className="h-3.5 w-3.5" />
                    Marquer expédiée
                  </button>
                )}
                {order.capabilities.canDeliver && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() => runAction(order, 'deliver')}
                    className="btn-primary !px-3 !py-2 text-xs"
                  >
                    <PackageCheck className="h-3.5 w-3.5" />
                    Marquer livrée
                  </button>
                )}
                {order.capabilities.canRefuse && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() =>
                      runAction(order, 'refuse', {
                        needsReason: true,
                        promptLabel: `Motif du refus du colis ${order.orderNumber} :`,
                      })
                    }
                    className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                  >
                    <PackageX className="h-3.5 w-3.5" />
                    Colis refusé
                  </button>
                )}
                {order.capabilities.canConfirmReturn && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() =>
                      runAction(order, 'confirm-return', {
                        confirmLabel: 'Confirmer que le colis refusé est revenu ? Le stock sera remis en vente.',
                      })
                    }
                    className="btn-primary !px-3 !py-2 text-xs"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Confirmer le retour du colis
                  </button>
                )}
                {order.capabilities.canCancel && (
                  <button
                    type="button"
                    disabled={busyId === order.id}
                    onClick={() =>
                      runAction(order, 'cancel', {
                        needsReason: true,
                        promptLabel: `Motif d’annulation de la commande ${order.orderNumber} :`,
                      })
                    }
                    className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                  >
                    <X className="h-3.5 w-3.5" />
                    Annuler
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
