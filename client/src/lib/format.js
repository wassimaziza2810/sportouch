// Format TND with exactly 3 decimal places (millimes)
export function formatTnd(value) {
  const num = Number(value ?? 0);
  const safe = Number.isFinite(num) ? num : 0;
  return `${new Intl.NumberFormat('fr-TN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(safe)} TND`;
}

export function formatDateFr(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export function formatDateTimeFr(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export const ROLE_LABELS = {
  BUYER: 'Acheteur',
  SELLER_INDIVIDUAL: 'Vendeur particulier',
  SELLER_BUSINESS: 'Vendeur professionnel',
  ADMIN: 'Administrateur',
};

export const APPROVAL_LABELS = {
  PENDING: 'En attente',
  APPROVED: 'Approuvé',
  REJECTED: 'Refusé',
  SUSPENDED: 'Suspendu',
};

export const APPEAL_LABELS = {
  NONE: 'Aucun recours',
  PENDING: 'Recours en cours',
  ACCEPTED: 'Recours accepté',
  REJECTED: 'Recours refusé',
};

export const CONDITION_LABELS = {
  NEW: 'Neuf',
  USED: 'Occasion',
};

export const PRODUCT_STATUS_LABELS = {
  PENDING: 'En attente',
  APPROVED: 'En ligne',
  REJECTED: 'Refusé',
  SUSPENDED: 'Suspendu',
  ARCHIVED: 'Archivé',
};

export const PAYMENT_METHOD_LABELS = {
  COD: 'Paiement à la livraison',
  ONLINE_DEMO: 'Paiement en ligne (DÉMO)',
};

export const ORDER_STATUS_LABELS = {
  PLACED: 'En attente de confirmation',
  CONFIRMED: 'Confirmée',
  SHIPPED: 'Expédiée',
  DELIVERED: 'Livrée',
  COMPLETED: 'Terminée',
  CANCELLED: 'Annulée',
  REFUSED: 'Refusée',
};

export const RETURN_STATUS_LABELS = {
  REQUESTED: 'Demande envoyée',
  SENT_BACK: 'Colis renvoyé',
  RECEIVED: 'Colis reçu',
  REFUNDED: 'Remboursée',
  REJECTED: 'Refusée après contestation',
  CANCELLED: 'Annulée',
};

export const DISPUTE_STATUS_LABELS = {
  OPEN: 'Litige ouvert',
  RESOLVED_BUYER: 'Résolu en faveur de l’acheteur',
  RESOLVED_SELLER: 'Résolu en faveur du vendeur',
};

export const INVOICE_TYPE_LABELS = {
  COMMISSION: 'Commission plateforme',
  PLAN_SUBSCRIPTION: 'Abonnement forfait',
};

export const INVOICE_STATUS_LABELS = {
  ISSUED: 'Émise',
  CANCELLED: 'Annulée',
};
