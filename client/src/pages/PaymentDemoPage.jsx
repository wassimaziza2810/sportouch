import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ArrowLeft, CheckCircle2, XCircle, CreditCard, ShieldCheck, AlertCircle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatTnd } from '../lib/format';
import StatusBadge from '../components/StatusBadge';
import LoadingScreen from '../components/LoadingScreen';

export default function PaymentDemoPage() {
  const { id } = useParams();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [outcomeState, setOutcomeState] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest(`/api/buyer/orders/${id}`)
      .then((res) => {
        if (active) setOrder(res.order);
      })
      .catch((err) => {
        if (active) setError(err.message || 'Commande introuvable.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id]);

  async function simulate(outcome) {
    setBusy(true);
    setFeedback('');
    setError('');
    try {
      const res = await apiRequest(`/api/buyer/orders/${id}/payment/simulate`, {
        method: 'POST',
        body: { outcome },
      });
      setOrder(res.order);
      setOutcomeState(outcome);
      setFeedback(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <LoadingScreen label="Chargement du paiement..." />;

  if (!order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <AlertCircle className="mx-auto h-10 w-10 text-rose-400" />
        <h1 className="mt-3 text-xl font-bold text-slate-900">Commande introuvable</h1>
        <p className="mt-1 text-sm text-slate-500">{error}</p>
        <Link to="/commandes" className="btn-primary mt-5">
          Retour à mes commandes
        </Link>
      </div>
    );
  }

  const canPay = order.capabilities?.canPayOnline;

  return (
    <div className="mx-auto max-w-xl px-4 py-8 sm:py-12">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
        <Link to="/commandes" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-emerald-700">
          <ArrowLeft className="h-3.5 w-3.5" />
          Mes commandes
        </Link>

        <div className="card mt-4 overflow-hidden">
          <div className="bg-slate-900 px-5 py-4 text-white">
            <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
              <CreditCard className="h-4 w-4" />
              Paiement en ligne — DÉMO
            </div>
            <h1 className="mt-1 text-xl font-extrabold">Simulation de paiement</h1>
          </div>

          <div className="space-y-4 p-5">
            <div className="rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-xs font-bold text-slate-500">{order.orderNumber}</span>
                <div className="flex items-center gap-1.5">
                  <StatusBadge status={order.status} />
                  <StatusBadge status={order.paymentStatus} />
                </div>
              </div>
              <div className="mt-3 flex items-end justify-between">
                <div className="text-xs text-slate-500">
                  {order.seller?.shopName}
                  <div className="mt-0.5 text-[11px]">
                    {order.items.length} article{order.items.length > 1 ? 's' : ''}
                  </div>
                </div>
                <div className="tabular-nums text-2xl font-extrabold text-slate-900">
                  {formatTnd(order.totalTnd)}
                </div>
              </div>
            </div>

            {feedback && (
              <div
                className={`flex items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium ${
                  outcomeState === 'SUCCESS'
                    ? 'border border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                {outcomeState === 'SUCCESS' ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                )}
                <span>{feedback}</span>
              </div>
            )}
            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                {error}
              </div>
            )}

            {canPay ? (
              <>
                <p className="text-sm text-slate-600">
                  Ceci est une page de démonstration. Aucune carte bancaire n’est demandée. Choisissez simplement
                  l’un des deux résultats ci-dessous.
                </p>
                <div className="grid gap-3">
                  <button
                    type="button"
                    onClick={() => simulate('SUCCESS')}
                    disabled={busy}
                    className="btn-primary w-full !py-3"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Simuler un succès
                  </button>
                  <button
                    type="button"
                    onClick={() => simulate('FAIL')}
                    disabled={busy}
                    className="btn-danger w-full !py-3"
                  >
                    <XCircle className="h-4 w-4" />
                    Simuler un échec
                  </button>
                </div>
                <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
                  <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  Un échec ne confirme pas la commande : elle reste en attente et vous pouvez réessayer.
                </p>
              </>
            ) : (
              <>
                <div className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
                  {order.paymentStatus === 'PAID'
                    ? 'Cette commande est déjà payée (démo).'
                    : order.status !== 'PLACED'
                      ? 'Cette commande ne peut plus être payée en ligne.'
                      : 'Aucun paiement en ligne n’est requis pour cette commande.'}
                </div>
                <Link to="/commandes" className="btn-secondary w-full">
                  Retour à mes commandes
                </Link>
              </>
            )}

            {canPay && order.paymentStatus === 'PAID' && (
              <Link to="/commandes" className="btn-secondary w-full">
                Retour à mes commandes
              </Link>
            )}
          </div>
        </div>
      </motion.div>
    </div>
  );
}
