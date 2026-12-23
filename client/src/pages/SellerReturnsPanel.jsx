import { useEffect, useState } from 'react';
import { RotateCcw, AlertTriangle, PackageCheck, Banknote, ShieldAlert } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr } from '../lib/format';
import StatusBadge from '../components/StatusBadge';

export default function SellerReturnsPanel() {
  const [returns, setReturns] = useState([]);
  const [disputes, setDisputes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busyId, setBusyId] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const [retRes, dispRes] = await Promise.all([
        apiRequest('/api/seller/returns'),
        apiRequest('/api/seller/disputes'),
      ]);
      setReturns(retRes.returns || []);
      setDisputes(dispRes.disputes || []);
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

  async function runAction(ret, action, { needsReason = false, confirmLabel = '' } = {}) {
    let body = {};
    if (needsReason) {
      const reason = window.prompt('Motif de la contestation du retour :') || '';
      if (reason.trim().length < 5) {
        setError('Un motif d’au moins 5 caractères est obligatoire.');
        return;
      }
      body = { reason: reason.trim() };
    } else if (confirmLabel && !window.confirm(confirmLabel)) {
      return;
    }
    setBusyId(ret.id);
    setError('');
    try {
      const res = await apiRequest(`/api/seller/returns/${ret.id}/${action}`, { method: 'POST', body });
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mt-6 space-y-4">
      <div className="card p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
          <RotateCcw className="h-5 w-5 text-emerald-600" />
          Retours & litiges de livraison
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Confirmez la réception d’un colis retourné, remboursez sous 10 jours ouvrés ou contestez un retour. Un retour
          contesté est examiné par un administrateur.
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

      {loading ? (
        <div className="space-y-2">
          {[1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl bg-slate-100" />
          ))}
        </div>
      ) : (
        <>
          <section className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Demandes de retour</h3>
            {returns.length === 0 ? (
              <div className="card flex flex-col items-center gap-2 p-8 text-center">
                <RotateCcw className="h-8 w-8 text-slate-300" />
                <p className="text-sm font-bold text-slate-800">Aucune demande de retour</p>
                <p className="text-xs text-slate-500">Les demandes de retour des acheteurs apparaîtront ici.</p>
              </div>
            ) : (
              returns.map((ret) => (
                <div key={ret.id} className="card p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-slate-500">
                          {ret.order?.orderNumber}
                        </span>
                        <StatusBadge status={ret.status} />
                        {ret.isContested && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                            Contesté · en attente admin
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs text-slate-600">
                        Acheteur : {ret.order?.buyerName} ({ret.order?.buyerEmail})
                      </p>
                      <p className="text-[11px] text-slate-400">
                        Demandé le {formatDateTimeFr(ret.requestedAt)}
                        {ret.sentBackAt ? ` · Renvoyé le ${formatDateTimeFr(ret.sentBackAt)}` : ''}
                      </p>
                    </div>
                    <div className="text-right">
                      <div className="tabular-nums text-base font-extrabold text-slate-900">
                        {formatTnd(ret.order?.totalTnd)}
                      </div>
                    </div>
                  </div>

                  <div className="mt-2 rounded-xl bg-slate-50 p-3 text-[11px] text-slate-600">
                    {ret.order?.items?.map((it, idx) => (
                      <div key={idx}>
                        {it.productName}
                        {it.variantName ? ` (${it.variantName})` : ''} × {it.quantity}
                      </div>
                    ))}
                    {ret.reason && (
                      <div className="mt-1">
                        <strong>Motif :</strong> {ret.reason}
                      </div>
                    )}
                    {ret.photoUrl && (
                      <a
                        href={ret.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-1 inline-block font-semibold text-emerald-700 hover:underline"
                      >
                        Voir la photo
                      </a>
                    )}
                    {ret.receivedAt && (
                      <div className="mt-1">
                        Colis reçu le {formatDateTimeFr(ret.receivedAt)}
                        {ret.refundDueAt ? ` · Remboursement attendu avant le ${formatDateTimeFr(ret.refundDueAt)}` : ''}
                      </div>
                    )}
                    {ret.isContested && ret.contestReason && (
                      <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-800">
                        Contestation : {ret.contestReason}
                      </div>
                    )}
                    {!ret.isContested && ret.contestDecision && (
                      <div className="mt-1 rounded bg-slate-100 px-2 py-1">
                        Décision admin : {ret.contestDecision === 'REJECT_RETURN' ? 'retour refusé' : 'retour autorisé'}
                        {ret.contestNote ? ` — ${ret.contestNote}` : ''}
                      </div>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    {ret.capabilities.canReceive && (
                      <button
                        type="button"
                        disabled={busyId === ret.id}
                        onClick={() =>
                          runAction(ret, 'receive', {
                            confirmLabel: 'Confirmer la réception du colis retourné ?',
                          })
                        }
                        className="btn-primary !px-3 !py-2 text-xs"
                      >
                        <PackageCheck className="h-3.5 w-3.5" />
                        Confirmer la réception
                      </button>
                    )}
                    {ret.capabilities.canRefund && (
                      <button
                        type="button"
                        disabled={busyId === ret.id}
                        onClick={() =>
                          runAction(ret, 'refund', {
                            confirmLabel: 'Confirmer le remboursement de cette commande ?',
                          })
                        }
                        className="btn-primary !px-3 !py-2 text-xs"
                      >
                        <Banknote className="h-3.5 w-3.5" />
                        Rembourser
                      </button>
                    )}
                    {ret.capabilities.canContest && (
                      <button
                        type="button"
                        disabled={busyId === ret.id}
                        onClick={() => runAction(ret, 'contest', { needsReason: true })}
                        className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                      >
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Contester le retour
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="space-y-3">
            <h3 className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
              <AlertTriangle className="h-4 w-4 text-rose-600" />
              Litiges de livraison
            </h3>
            {disputes.length === 0 ? (
              <div className="card p-6 text-center text-xs text-slate-500">Aucun litige de livraison.</div>
            ) : (
              disputes.map((d) => (
                <div key={d.id} className="card p-4 text-xs sm:p-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-500">{d.order?.orderNumber}</span>
                    <StatusBadge status={d.status} />
                    <span className="text-slate-400">Ouvert le {formatDateTimeFr(d.createdAt)}</span>
                  </div>
                  <p className="mt-1 text-slate-700">
                    <strong>Acheteur :</strong> {d.order?.buyerName} · {d.order?.buyerEmail}
                  </p>
                  <p className="mt-1 rounded-lg bg-rose-50 px-3 py-2 text-rose-800">
                    <strong>Motif :</strong> {d.reason}
                  </p>
                  {d.photoUrl && (
                    <a
                      href={d.photoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 inline-block font-semibold text-emerald-700 hover:underline"
                    >
                      Voir la photo
                    </a>
                  )}
                  {d.status === 'OPEN' && (
                    <p className="mt-1 text-[11px] text-amber-700">
                      La commande ne peut pas être terminée avant la décision d’un administrateur.
                    </p>
                  )}
                  {d.decisionNote && (
                    <p className="mt-1 rounded bg-slate-50 px-2 py-1 text-slate-600">Décision : {d.decisionNote}</p>
                  )}
                </div>
              ))
            )}
          </section>
        </>
      )}
    </div>
  );
}
