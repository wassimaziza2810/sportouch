const STYLES = {
  PENDING: 'bg-amber-50 text-amber-800 ring-amber-200',
  APPROVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  ACTIVE: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-800 ring-rose-200',
  SUSPENDED: 'bg-slate-800 text-white ring-slate-700',
  ACCEPTED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  NONE: 'bg-slate-100 text-slate-600 ring-slate-200',
  OPEN: 'bg-amber-50 text-amber-800 ring-amber-200',
  RESOLVED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  DISMISSED: 'bg-slate-100 text-slate-600 ring-slate-200',
  ARCHIVED: 'bg-slate-100 text-slate-600 ring-slate-200',
  PLACED: 'bg-sky-50 text-sky-800 ring-sky-200',
  CONFIRMED: 'bg-blue-50 text-blue-800 ring-blue-200',
  SHIPPED: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  DELIVERED: 'bg-teal-50 text-teal-800 ring-teal-200',
  COMPLETED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  CANCELLED: 'bg-rose-50 text-rose-800 ring-rose-200',
  REFUSED: 'bg-rose-100 text-rose-900 ring-rose-300',
  PAID: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  FAILED: 'bg-rose-50 text-rose-800 ring-rose-200',
  REFUNDED: 'bg-sky-50 text-sky-800 ring-sky-200',
  REQUESTED: 'bg-amber-50 text-amber-800 ring-amber-200',
  SENT_BACK: 'bg-indigo-50 text-indigo-800 ring-indigo-200',
  RECEIVED: 'bg-teal-50 text-teal-800 ring-teal-200',
  RESOLVED_BUYER: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  RESOLVED_SELLER: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  ISSUED: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

const LABELS = {
  PENDING: 'En attente',
  APPROVED: 'Approuvé',
  ACTIVE: 'Actif',
  REJECTED: 'Refusé',
  SUSPENDED: 'Suspendu',
  ACCEPTED: 'Accepté',
  NONE: 'Aucun',
  OPEN: 'Ouvert',
  RESOLVED: 'Résolu',
  DISMISSED: 'Rejeté',
  ARCHIVED: 'Archivé',
  PLACED: 'En attente',
  CONFIRMED: 'Confirmée',
  SHIPPED: 'Expédiée',
  DELIVERED: 'Livrée',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
  REFUSED: 'Refusée',
  PAID: 'Payée',
  FAILED: 'Échouée',
  REFUNDED: 'Remboursée',
  REQUESTED: 'Retour demandé',
  SENT_BACK: 'Colis renvoyé',
  RECEIVED: 'Colis reçu',
  RESOLVED_BUYER: 'Résolu · acheteur',
  RESOLVED_SELLER: 'Résolu · vendeur',
  ISSUED: 'Émise',
};

import { useLanguage } from '../context/LanguageContext';

export default function StatusBadge({ status, label }) {
  const { t } = useLanguage();
  const cls = STYLES[status] || STYLES.NONE;
  const key = 'labels.status.' + status;
  const translated = t(key);
  const text = label || (translated !== key ? translated : LABELS[status] || status);
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${cls}`}>
      {text}
    </span>
  );
}
