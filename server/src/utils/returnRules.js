// Phase 4 — Returns, delivery disputes and platform fee eligibility rules.

import { addWorkingDays, buildHolidayIndex } from './orderRules.js';

export const RETURN_WINDOW_WORKING_DAYS = 10;
export const REFUND_WORKING_DAYS = 10;
export const OPEN_RETURN_STATUSES = ['REQUESTED', 'SENT_BACK', 'RECEIVED'];
export const RETURN_ORDER_STATUSES = ['DELIVERED', 'COMPLETED'];

const EMPTY_INDEX = { full: new Set(), recurring: new Set() };

const RETURN_STATUS_LABELS_FR = {
  REQUESTED: 'demande envoyée',
  SENT_BACK: 'colis renvoyé',
  RECEIVED: 'colis reçu',
  REFUNDED: 'remboursée',
  REJECTED: 'contestation refusée',
  CANCELLED: 'annulée',
};

export function returnStatusLabelFr(status) {
  return RETURN_STATUS_LABELS_FR[status] || status;
}

export function getHolidayIndex(holidays) {
  return holidays ? buildHolidayIndex(holidays) : EMPTY_INDEX;
}

// ---- Deadlines (working days exclude weekends and configured holidays) ----

export function getReturnWindowDeadline(deliveredAt, holidayIndex = EMPTY_INDEX) {
  return addWorkingDays(deliveredAt, RETURN_WINDOW_WORKING_DAYS, holidayIndex);
}

export function isReturnWindowOpen(order, now = new Date(), holidayIndex = EMPTY_INDEX) {
  if (!order || !order.deliveredAt) return false;
  if (!RETURN_ORDER_STATUSES.includes(order.status)) return false;
  return now <= getReturnWindowDeadline(order.deliveredAt, holidayIndex);
}

export function isReturnWindowClosed(order, now = new Date(), holidayIndex = EMPTY_INDEX) {
  if (!order || !order.deliveredAt) return false;
  return now > getReturnWindowDeadline(order.deliveredAt, holidayIndex);
}

export function getRefundDeadline(receivedAt, holidayIndex = EMPTY_INDEX) {
  return addWorkingDays(receivedAt, REFUND_WORKING_DAYS, holidayIndex);
}

export function isReturnOpen(returnRequest) {
  return !!returnRequest && OPEN_RETURN_STATUSES.includes(returnRequest.status);
}

// A contested return stays frozen until an admin decides.
export function isContestPending(returnRequest) {
  return !!returnRequest?.isContested;
}

export function shouldAutoRefund(returnRequest, now = new Date(), holidayIndex = EMPTY_INDEX) {
  if (!returnRequest || returnRequest.status !== 'RECEIVED' || !returnRequest.receivedAt) return false;
  if (returnRequest.isContested) return false;
  return now >= getRefundDeadline(returnRequest.receivedAt, holidayIndex);
}

// Platform fee is charged only after the return window closes with no open return.
export function shouldChargePlatformFee(order, now = new Date(), holidayIndex = EMPTY_INDEX) {
  if (!order || order.status !== 'COMPLETED' || !order.deliveredAt) return false;
  if (order.platformFeeChargedAt) return false;
  if (order.paymentStatus !== 'PAID') return false;
  if (!isReturnWindowClosed(order, now, holidayIndex)) return false;
  if (isReturnOpen(order.returnRequest)) return false;
  if ((order.disputes || []).some((d) => d.status === 'OPEN')) return false;
  return true;
}

// ---- Return status transitions ----

export const RETURN_ACTIONS = {
  sendBack: { actors: ['BUYER'], from: ['REQUESTED'], to: 'SENT_BACK' },
  cancel: { actors: ['BUYER'], from: ['REQUESTED'], to: 'CANCELLED' },
  receive: { actors: ['SELLER'], from: ['SENT_BACK'], to: 'RECEIVED' },
  refund: { actors: ['SELLER'], from: ['RECEIVED'], to: 'REFUNDED' },
};

export function canPerformReturnAction({ actorRole, action, fromStatus, isContested = false }) {
  const rule = RETURN_ACTIONS[action];
  if (!rule) {
    return { ok: false, status: 400, message: 'Action de retour inconnue.' };
  }
  if (!rule.actors.includes(actorRole)) {
    return { ok: false, status: 403, message: 'Vous n’êtes pas autorisé à effectuer cette action.' };
  }
  if (fromStatus === 'REJECTED') {
    return {
      ok: false,
      status: 409,
      code: 'RETURN_CONTEST_REJECTED',
      message: 'Cette demande de retour a été refusée après contestation.',
    };
  }
  if (!rule.from.includes(fromStatus)) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_RETURN_TRANSITION',
      message: `Transition de retour impossible depuis le statut « ${returnStatusLabelFr(fromStatus)} ».`,
    };
  }
  if (isContested) {
    return {
      ok: false,
      status: 409,
      code: 'RETURN_CONTESTED',
      message: 'Ce retour est contesté et attend la décision d’un administrateur.',
    };
  }
  return { ok: true, to: rule.to };
}

export function canContestReturn(returnRequest) {
  if (!returnRequest) return false;
  if (returnRequest.isContested) return false;
  return ['REQUESTED', 'SENT_BACK', 'RECEIVED'].includes(returnRequest.status);
}

// ---- Delivery disputes ----

export function hasActiveDispute(order) {
  return (order?.disputes || []).some((d) => d.status === 'OPEN');
}
