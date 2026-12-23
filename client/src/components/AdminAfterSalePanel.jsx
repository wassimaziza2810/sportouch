import { useEffect, useState } from 'react';
import { RotateCcw, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr } from '../lib/format';
import StatusBadge from './StatusBadge';

// kind: 'returns' (contested returns) | 'disputes' (delivery disputes)
export default function AdminAfterSalePanel({ kind, notify, setError, refreshAll }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState(null);

  const isReturns = kind === 'returns';

  async function load() {
    setLoading(true);
    try {
      const res = isReturns ? await apiRequest('/api/admin/returns') : await apiRequest('/api/admin/disputes');
      setItems((isReturns ? res.returns : res.disputes) || []);
      setError('');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  async function resolve(item, decision) {
    const promptLabel = isReturns
      ? decision === 'REJECT_RETURN'
        ? 'Motif du refus du retour (facultatif) :'
        : 'Note d’autorisation du retour (facultatif) :'
      : decision === 'BUYER'
        ? 'Note de décision en faveur de l’acheteur (facultatif) :'
        : 'Note de décision en faveur du vendeur (facultatif) :';
    const note = window.prompt(promptLabel) || '';
    setBusyId(item.id);
    setError('');
    try {
      const path = isReturns ? `/api/admin/returns/${item.id}/resolve` : `/api/admin/disputes/${item.id}/resolve`;
      const res = await apiRequest(path, { method: 'POST', body: { decision, note } });
      notify(res.message);
      await load();
      if (refreshAll) refreshAll();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-4 space-y-3">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          {isReturns ? (
            <RotateCcw className="h-4 w-4 text-emerald-600" />
          ) : (
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          )}
          {isReturns ? 'Retours contestés par les vendeurs' : 'Litiges de livraison'}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          {isReturns
            ? 'Un retour contesté reste figé jusqu’à votre décision. Refuser le retour le classe comme refusé ; l’autoriser reprend le flux au statut courant.'
            : 'Un litige ouvert bloque la fin de commande (manuelle et automatique) jusqu’à votre décision.'}
        </p>
      </div>

      {loading ? (
        <div className="h-28 animate-pulse rounded-2xl bg-slate-100" />
      ) : items.length === 0 ? (
        <div className="card p-8 text-center text-sm text-slate-500">
          {isReturns ? 'Aucun retour pour le moment.' : 'Aucun litige pour le moment.'}
        </div>
      ) : (
        items.map((item) => {
          const order = item.order || {};
          const pending = isReturns ? item.isContested : item.status === 'OPEN';
          return (
            <div key={item.id} className="card p-4 text-xs sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-500">{order.orderNumber}</span>
                    <StatusBadge status={item.status} />
                    {isReturns && item.isContested && (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                        Contesté
                      </span>
                    )}
                    <span className="text-slate-400">
                      {isReturns
                        ? `Demandé le ${formatDateTimeFr(item.requestedAt)}`
                        : `Ouvert le ${formatDateTimeFr(item.createdAt)}`}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-700">
                    Boutique : <strong>{order.shopName}</strong> · Acheteur : {order.buyerName} ({order.buyerEmail})
                  </p>
                </div>
                <div className="tabular-nums text-base font-extrabold text-slate-900">
                  {formatTnd(order.totalTnd)}
                </div>
              </div>

              <div className="mt-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                {isReturns ? (
                  <>
                    {order.items?.map((it, idx) => (
                      <div key={idx}>
                        {it.productName}
                        {it.variantName ? ` (${it.variantName})` : ''} × {it.quantity}
                      </div>
                    ))}
                    {item.reason && (
                      <div className="mt-1">
                        <strong>Motif acheteur :</strong> {item.reason}
                      </div>
                    )}
                    {item.photoUrl && (
                      <a
                        href={item.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="font-semibold text-emerald-700 hover:underline"
                      >
                        Photo acheteur
                      </a>
                    )}
                    {item.sentBackAt && <div>Colis renvoyé le {formatDateTimeFr(item.sentBackAt)}</div>}
                    {item.receivedAt && (
                      <div>
                        Colis reçu le {formatDateTimeFr(item.receivedAt)}
                        {item.refundDueAt ? ` · Remboursement avant le ${formatDateTimeFr(item.refundDueAt)}` : ''}
                      </div>
                    )}
                    {item.isContested && item.contestReason && (
                      <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-800">
                        <strong>Contestation vendeur :</strong> {item.contestReason}
                      </div>
                    )}
                    {!item.isContested && item.contestDecision && (
                      <div className="mt-1 rounded bg-slate-100 px-2 py-1">
                        Décision : {item.contestDecision === 'REJECT_RETURN' ? 'retour refusé' : 'retour autorisé'}
                        {item.contestNote ? ` — ${item.contestNote}` : ''}
                      </div>
                    )}
                  </>
                ) : (
                  <>
                    <div>
                      <strong>Motif acheteur :</strong> {item.reason}
                    </div>
                    {item.photoUrl && (
                      <a
                        href={item.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block font-semibold text-emerald-700 hover:underline"
                      >
                        Photo acheteur
                      </a>
                    )}
                    {item.resolvedAt && <div>Résolu le {formatDateTimeFr(item.resolvedAt)}</div>}
                    {item.decisionNote && <div>Note : {item.decisionNote}</div>}
                  </>
                )}
              </div>

              {pending && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {isReturns ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => resolve(item, 'ALLOW_RETURN')}
                        className="btn-primary !px-3 !py-2 text-xs"
                      >
                        Autoriser le retour
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => resolve(item, 'REJECT_RETURN')}
                        className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                      >
                        Refuser le retour
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => resolve(item, 'BUYER')}
                        className="btn-primary !px-3 !py-2 text-xs"
                      >
                        Décision : acheteur
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => resolve(item, 'SELLER')}
                        className="btn-secondary !px-3 !py-2 text-xs"
                      >
                        Décision : vendeur
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
