import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Package,
  Store,
  CreditCard,
  XCircle,
  CheckCircle2,
  Clock,
  MapPin,
  ArrowRight,
  ImageOff,
  RotateCcw,
  AlertTriangle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd, formatDateTimeFr, PAYMENT_METHOD_LABELS } from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import LoadingScreen from '../components/LoadingScreen';

const FILTERS = [
  { code: '', label: 'Toutes' },
  { code: 'PLACED', label: 'En attente' },
  { code: 'CONFIRMED', label: 'Confirmées' },
  { code: 'SHIPPED', label: 'Expédiées' },
  { code: 'DELIVERED', label: 'Livrées' },
  { code: 'COMPLETED', label: 'Terminées' },
  { code: 'CANCELLED', label: 'Annulées' },
  { code: 'REFUSED', label: 'Refusées' },
];

export default function BuyerOrdersPage() {
  const location = useLocation();
  const [orders, setOrders] = useState([]);
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState(location.state?.message || '');
  const [busyId, setBusyId] = useState(null);
  const [busyKey, setBusyKey] = useState('');
  const [returnOpenId, setReturnOpenId] = useState(null);
  const [returnReason, setReturnReason] = useState('');
  const [returnPhoto, setReturnPhoto] = useState(null);
  const [disputeOpenId, setDisputeOpenId] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');
  const [disputePhoto, setDisputePhoto] = useState(null);
  const [reviewDrafts, setReviewDrafts] = useState({});

  async function load() {
    setLoading(true);
    try {
      const res = await apiRequest('/api/buyer/orders');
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

  function setReviewDraft(itemId, patch) {
    setReviewDrafts((d) => ({
      ...d,
      [itemId]: { rating: 0, comment: '', ...(d[itemId] || {}), ...patch },
    }));
  }

  async function submitReturn(order) {
    setBusyKey(`return-${order.id}`);
    setError('');
    try {
      const fd = new FormData();
      if (returnReason.trim()) fd.append('reason', returnReason.trim());
      if (returnPhoto) fd.append('photo', returnPhoto);
      const res = await apiRequest(`/api/buyer/orders/${order.id}/returns`, { method: 'POST', body: fd });
      setReturnOpenId(null);
      setReturnReason('');
      setReturnPhoto(null);
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function returnAction(ret, action, confirmText) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusyKey(`${action}-${ret.id}`);
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/returns/${ret.id}/${action}`, { method: 'POST', body: {} });
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function submitDispute(order) {
    const reason = disputeReason.trim();
    if (reason.length < 5) {
      setError('Un motif d’au moins 5 caractères est obligatoire.');
      return;
    }
    setBusyKey(`dispute-${order.id}`);
    setError('');
    try {
      const fd = new FormData();
      fd.append('reason', reason);
      if (disputePhoto) fd.append('photo', disputePhoto);
      const res = await apiRequest(`/api/buyer/orders/${order.id}/disputes`, { method: 'POST', body: fd });
      setDisputeOpenId(null);
      setDisputeReason('');
      setDisputePhoto(null);
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function submitReview(order, item) {
    const draft = reviewDrafts[item.id] || { rating: 0, comment: '' };
    if (!draft.rating) {
      setError('Choisissez une note de 1 à 5 étoiles.');
      return;
    }
    setBusyKey(`review-${item.id}`);
    setError('');
    try {
      const res = await apiRequest('/api/buyer/reviews', {
        method: 'POST',
        body: { orderItemId: item.id, rating: draft.rating, comment: draft.comment || '' },
      });
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyKey('');
    }
  }

  async function handleCancel(order) {
    const reason = window.prompt(`Motif d’annulation de la commande ${order.orderNumber} :`);
    if (!reason || reason.trim().length < 5) {
      if (reason !== null) setError('Un motif d’au moins 5 caractères est obligatoire.');
      return;
    }
    setBusyId(order.id);
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/orders/${order.id}/cancel`, {
        method: 'POST',
        body: { reason },
      });
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleComplete(order) {
    if (!window.confirm(`Confirmer la réception de la commande ${order.orderNumber} ?`)) return;
    setBusyId(order.id);
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/orders/${order.id}/complete`, { method: 'POST', body: {} });
      notify(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  if (loading) return <LoadingScreen label="Chargement de vos commandes..." />;

  const displayed = filter ? orders.filter((o) => o.status === filter) : orders;

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-10">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-slate-900 sm:text-3xl">
              <Package className="h-6 w-6 text-emerald-600" />
              Mes commandes
            </h1>
            <p className="mt-1 text-sm text-slate-500">
              Suivez vos commandes, confirmez la réception ou payez en ligne (démo).
            </p>
          </div>
          <Link to="/catalogue" className="btn-secondary !py-2 text-xs">
            Continuer mes achats
          </Link>
        </div>

        {feedback && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
            {feedback}
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
            {error}
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTERS.map((f) => (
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

        {displayed.length === 0 ? (
          <div className="card mt-6 flex flex-col items-center gap-2 p-10 text-center">
            <Package className="h-10 w-10 text-slate-300" />
            <p className="text-sm font-bold text-slate-800">Aucune commande</p>
            <p className="text-xs text-slate-500">Vos commandes apparaîtront ici après validation du panier.</p>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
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

                {/* Seller */}
                {order.seller && (
                  <Link
                    to={`/boutiques/${order.seller.shopSlug}`}
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 hover:underline"
                  >
                    <Store className="h-3.5 w-3.5" />
                    {order.seller.shopName} · {order.seller.city}
                  </Link>
                )}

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
                        {item.review && (
                          <div className="mt-1 text-[11px] text-slate-500">
                            <span className="text-amber-500">
                              {'★'.repeat(item.review.rating)}
                              {'☆'.repeat(5 - item.review.rating)}
                            </span>{' '}
                            Votre avis{item.review.comment ? ` : ${item.review.comment}` : ''}
                          </div>
                        )}
                        {item.canReview && (
                          <div className="mt-2 rounded-lg bg-slate-50 p-2">
                            <div className="flex flex-wrap items-center gap-1">
                              {[1, 2, 3, 4, 5].map((n) => (
                                <button
                                  key={n}
                                  type="button"
                                  onClick={() => setReviewDraft(item.id, { rating: n })}
                                  className={`text-base leading-none ${
                                    (reviewDrafts[item.id]?.rating || 0) >= n ? 'text-amber-500' : 'text-slate-300'
                                  }`}
                                  aria-label={`Note ${n} sur 5`}
                                >
                                  ★
                                </button>
                              ))}
                              <span className="ml-1 text-[10px] text-slate-500">Votre avis d’acheteur vérifié</span>
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-2">
                              <input
                                className="input-field !w-auto flex-1 !py-1 text-[11px]"
                                placeholder="Commentaire (facultatif)"
                                maxLength={1000}
                                value={reviewDrafts[item.id]?.comment || ''}
                                onChange={(e) => setReviewDraft(item.id, { comment: e.target.value })}
                              />
                              <button
                                type="button"
                                disabled={busyKey === `review-${item.id}`}
                                onClick={() => submitReview(order, item)}
                                className="btn-primary !px-2.5 !py-1 text-[11px]"
                              >
                                Publier l’avis
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="tabular-nums font-bold text-slate-900">{formatTnd(item.lineTotalTnd)}</div>
                    </div>
                  ))}
                </div>

                {/* Shipping */}
                <div className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-[11px] leading-relaxed text-slate-600">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-700">
                    <MapPin className="h-3 w-3" />
                    Livraison
                  </span>{' '}
                  : {order.shipping.fullName} · {order.shipping.phone} · {order.shipping.addressLine},{' '}
                  {order.shipping.city}
                  {order.shipping.postalCode ? ` ${order.shipping.postalCode}` : ''}
                  {order.shipping.notes ? ` — ${order.shipping.notes}` : ''}
                </div>

                {/* Status info */}
                {order.status === 'PLACED' && order.autoCancelAt && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-amber-700">
                    <Clock className="h-3.5 w-3.5" />
                    Annulation automatique si le vendeur ne confirme pas avant le {formatDateTimeFr(order.autoCancelAt)}.
                  </p>
                )}
                {order.status === 'DELIVERED' && (
                  <p className="mt-2 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Colis livré le {formatDateTimeFr(order.deliveredAt)}. Confirmez la réception ou attendez 10 jours ouvrés.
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

                {/* Phase 4 — Return request, delivery disputes & verified-buyer reviews */}
                {(order.returnRequest || order.capabilities.canRequestReturn || order.capabilities.canOpenDispute || order.disputes.length > 0 || ['DELIVERED', 'COMPLETED'].includes(order.status)) && (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
                    {order.returnRequest ? (
                      <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-800">Retour</span>
                          <StatusBadge status={order.returnRequest.status} />
                          {order.returnRequest.isContested && (
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                              Contesté par le vendeur
                            </span>
                          )}
                        </div>
                        <div className="mt-1">
                          Demandé le {formatDateTimeFr(order.returnRequest.requestedAt)}
                          {order.returnRequest.reason ? ` · Motif : ${order.returnRequest.reason}` : ''}
                        </div>
                        {order.returnRequest.photoUrl && (
                          <a
                            href={order.returnRequest.photoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            Voir la photo
                          </a>
                        )}
                        {order.returnRequest.receivedAt && (
                          <div>
                            Colis reçu le {formatDateTimeFr(order.returnRequest.receivedAt)}
                            {order.returnRequest.refundDueAt
                              ? ` · Remboursement attendu avant le ${formatDateTimeFr(order.returnRequest.refundDueAt)}`
                              : ''}
                          </div>
                        )}
                        {order.returnRequest.refundedAt && (
                          <div>Remboursée le {formatDateTimeFr(order.returnRequest.refundedAt)}</div>
                        )}
                        {order.returnRequest.isContested && order.returnRequest.contestReason && (
                          <div className="mt-1 rounded bg-amber-50 px-2 py-1 text-amber-800">
                            Contestation : {order.returnRequest.contestReason}. En attente de la décision d’un administrateur.
                          </div>
                        )}
                        {!order.returnRequest.isContested && order.returnRequest.contestDecision && (
                          <div className="mt-1 rounded bg-slate-100 px-2 py-1">
                            {order.returnRequest.contestDecision === 'REJECT_RETURN' ? 'Retour refusé' : 'Retour autorisé'} par
                            l’administration
                            {order.returnRequest.contestNote ? ` : ${order.returnRequest.contestNote}` : ''}
                          </div>
                        )}
                        <div className="mt-2 flex flex-wrap gap-2">
                          {order.returnRequest.capabilities.canSendBack && (
                            <button
                              type="button"
                              disabled={busyKey === `send-back-${order.returnRequest.id}`}
                              onClick={() =>
                                returnAction(
                                  order.returnRequest,
                                  'send-back',
                                  'Confirmer que vous avez renvoyé le colis au vendeur ?'
                                )
                              }
                              className="btn-primary !px-3 !py-1.5 text-[11px]"
                            >
                              Marquer le colis renvoyé
                            </button>
                          )}
                          {order.returnRequest.capabilities.canCancel && (
                            <button
                              type="button"
                              disabled={busyKey === `cancel-${order.returnRequest.id}`}
                              onClick={() => returnAction(order.returnRequest, 'cancel', 'Annuler cette demande de retour ?')}
                              className="btn-secondary !px-3 !py-1.5 text-[11px] text-rose-700"
                            >
                              Annuler la demande
                            </button>
                          )}
                        </div>
                      </div>
                    ) : order.capabilities.canRequestReturn ? (
                      returnOpenId === order.id ? (
                        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
                          <div className="font-bold text-slate-800">Demande de retour</div>
                          <textarea
                            rows={2}
                            className="input-field mt-2 text-[11px]"
                            placeholder="Motif (facultatif)"
                            maxLength={1000}
                            value={returnReason}
                            onChange={(e) => setReturnReason(e.target.value)}
                          />
                          <label className="mt-2 block text-slate-500">
                            Photo (facultative)
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="mt-1 block w-full text-[11px]"
                              onChange={(e) => setReturnPhoto(e.target.files?.[0] || null)}
                            />
                          </label>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyKey === `return-${order.id}`}
                              onClick={() => submitReturn(order)}
                              className="btn-primary !px-3 !py-1.5 text-[11px]"
                            >
                              Envoyer la demande
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setReturnOpenId(null);
                                setReturnReason('');
                                setReturnPhoto(null);
                              }}
                              className="btn-secondary !px-3 !py-1.5 text-[11px]"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setReturnOpenId(order.id)}
                            className="btn-secondary !px-3 !py-1.5 text-[11px]"
                          >
                            <RotateCcw className="h-3 w-3" />
                            Demander un retour
                          </button>
                          {order.returnWindowEndsAt && (
                            <span className="text-[10px] text-slate-400">
                              Retour possible jusqu’au {formatDateTimeFr(order.returnWindowEndsAt)} (10 jours ouvrés).
                            </span>
                          )}
                        </div>
                      )
                    ) : ['DELIVERED', 'COMPLETED'].includes(order.status) && order.returnWindowEndsAt ? (
                      <p className="text-[10px] text-slate-400">
                        Délai de retour de 10 jours ouvrés dépassé (fin le {formatDateTimeFr(order.returnWindowEndsAt)}).
                      </p>
                    ) : null}

                    {order.disputes.length === 0 && order.capabilities.canOpenDispute && (
                      disputeOpenId === order.id ? (
                        <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3 text-[11px] text-rose-800">
                          <div className="font-bold">Litige de livraison</div>
                          <p className="mt-0.5 text-rose-700">
                            La commande ne pourra pas être terminée avant la décision d’un administrateur.
                          </p>
                          <textarea
                            rows={2}
                            required
                            minLength={5}
                            className="input-field mt-2 text-[11px]"
                            placeholder="Décrivez le problème (min. 5 caractères)"
                            maxLength={1000}
                            value={disputeReason}
                            onChange={(e) => setDisputeReason(e.target.value)}
                          />
                          <label className="mt-2 block text-slate-500">
                            Photo (facultative)
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="mt-1 block w-full text-[11px]"
                              onChange={(e) => setDisputePhoto(e.target.files?.[0] || null)}
                            />
                          </label>
                          <div className="mt-2 flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={busyKey === `dispute-${order.id}`}
                              onClick={() => submitDispute(order)}
                              className="btn-danger !px-3 !py-1.5 text-[11px]"
                            >
                              Ouvrir le litige
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setDisputeOpenId(null);
                                setDisputeReason('');
                                setDisputePhoto(null);
                              }}
                              className="btn-secondary !px-3 !py-1.5 text-[11px]"
                            >
                              Annuler
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setDisputeOpenId(order.id)}
                          className="btn-secondary !px-3 !py-1.5 text-[11px] text-rose-700"
                        >
                          <AlertTriangle className="h-3 w-3" />
                          Litige de livraison
                        </button>
                      )
                    )}

                    {order.disputes.map((d) => (
                      <div key={d.id} className="rounded-xl border border-slate-200 bg-white p-3 text-[11px] text-slate-600">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-bold text-slate-800">Litige de livraison</span>
                          <StatusBadge status={d.status} />
                          <span className="text-slate-400">Ouvert le {formatDateTimeFr(d.createdAt)}</span>
                        </div>
                        <div className="mt-1">Motif : {d.reason}</div>
                        {d.photoUrl && (
                          <a
                            href={d.photoUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="font-semibold text-emerald-700 hover:underline"
                          >
                            Voir la photo
                          </a>
                        )}
                        {d.decisionNote && (
                          <div className="mt-1 rounded bg-slate-50 px-2 py-1">Décision : {d.decisionNote}</div>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Actions */}
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                  {order.capabilities.canPayOnline && (
                    <Link to={`/paiement/${order.id}`} className="btn-primary !px-3 !py-2 text-xs">
                      <CreditCard className="h-3.5 w-3.5" />
                      {order.paymentStatus === 'FAILED' ? 'Réessayer le paiement (démo)' : 'Payer en ligne (démo)'}
                    </Link>
                  )}
                  {order.capabilities.canComplete && (
                    <button
                      type="button"
                      onClick={() => handleComplete(order)}
                      disabled={busyId === order.id}
                      className="btn-primary !px-3 !py-2 text-xs"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Confirmer la réception
                    </button>
                  )}
                  {order.capabilities.canCancel && (
                    <button
                      type="button"
                      onClick={() => handleCancel(order)}
                      disabled={busyId === order.id}
                      className="btn-secondary !px-3 !py-2 text-xs text-rose-700"
                    >
                      <XCircle className="h-3.5 w-3.5" />
                      Annuler la commande
                    </button>
                  )}
                  {order.status === 'PLACED' && order.paymentStatus === 'PAID' && (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Payée, en attente de confirmation du vendeur
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <p className="mt-8 text-center text-xs text-slate-400">
          <Link to="/acheteur" className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline">
            Retour à mon espace
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </p>
      </motion.div>
    </div>
  );
}
