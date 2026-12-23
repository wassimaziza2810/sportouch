// Phase 3 — Order status rules, ownership-friendly actions and working-day helpers.

export const AUTO_CANCEL_HOURS = 48;
export const AUTO_COMPLETE_WORKING_DAYS = 10;

// Seller and buyer actions allowed by the specification.
// Each action maps an actor role and allowed source statuses to one target status.
export const ORDER_ACTIONS = {
  confirm: { actors: ['SELLER'], from: ['PLACED'], to: 'CONFIRMED', reasonRequired: false },
  ship: { actors: ['SELLER'], from: ['CONFIRMED'], to: 'SHIPPED', reasonRequired: false },
  deliver: { actors: ['SELLER'], from: ['SHIPPED'], to: 'DELIVERED', reasonRequired: false },
  refuse: { actors: ['SELLER'], from: ['SHIPPED'], to: 'REFUSED', reasonRequired: true },
  cancel: { actors: ['BUYER', 'SELLER'], from: ['PLACED', 'CONFIRMED'], to: 'CANCELLED', reasonRequired: true },
  complete: { actors: ['BUYER'], from: ['DELIVERED'], to: 'COMPLETED', reasonRequired: false },
};

const STATUS_LABELS_FR = {
  PLACED: 'en attente de confirmation',
  CONFIRMED: 'confirmée',
  SHIPPED: 'expédiée',
  DELIVERED: 'livrée',
  COMPLETED: 'terminée',
  CANCELLED: 'annulée',
  REFUSED: 'refusée',
};

export function statusLabelFr(status) {
  return STATUS_LABELS_FR[status] || status;
}

export function canPerformOrderAction({ actorRole, action, fromStatus }) {
  const rule = ORDER_ACTIONS[action];
  if (!rule) {
    return { ok: false, status: 400, message: 'Action de commande inconnue.' };
  }
  if (!rule.actors.includes(actorRole)) {
    return { ok: false, status: 403, message: 'Vous n’êtes pas autorisé à effectuer cette action.' };
  }
  if (!rule.from.includes(fromStatus)) {
    return {
      ok: false,
      status: 409,
      code: 'INVALID_ORDER_TRANSITION',
      message: `Transition impossible : une commande ${statusLabelFr(fromStatus)} ne peut pas passer à « ${statusLabelFr(rule.to)} ».`,
    };
  }
  return { ok: true, to: rule.to, reasonRequired: !!rule.reasonRequired };
}

// ---- Working days (exclude weekends Saturday/Sunday and configured holidays) ----

export function buildHolidayIndex(holidays = []) {
  const full = new Set();
  const recurring = new Set();
  for (const h of holidays) {
    const raw = h?.date ?? h;
    const iso = raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) continue;
    if (h?.isRecurringYearly) {
      recurring.add(iso.slice(5)); // MM-DD
    } else {
      full.add(iso);
    }
  }
  return { full, recurring };
}

function toIsoDate(value) {
  return (value instanceof Date ? value : new Date(value)).toISOString().slice(0, 10);
}

export function isWeekend(date) {
  const day = (date instanceof Date ? date : new Date(date)).getUTCDay();
  return day === 0 || day === 6; // Sunday, Saturday
}

export function isHoliday(date, holidayIndex = { full: new Set(), recurring: new Set() }) {
  const iso = toIsoDate(date);
  return holidayIndex.full.has(iso) || holidayIndex.recurring.has(iso.slice(5));
}

export function addWorkingDays(start, days, holidayIndex = { full: new Set(), recurring: new Set() }) {
  const cursor = new Date(start);
  let added = 0;
  let guard = 0;
  while (added < days && guard < 10000) {
    guard++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (!isWeekend(cursor) && !isHoliday(cursor, holidayIndex)) {
      added++;
    }
  }
  return cursor;
}

export function countWorkingDaysBetween(start, end, holidayIndex = { full: new Set(), recurring: new Set() }) {
  const cursor = new Date(start);
  const limit = new Date(end);
  let count = 0;
  let guard = 0;
  while (cursor < limit && guard < 10000) {
    guard++;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    if (cursor <= limit && !isWeekend(cursor) && !isHoliday(cursor, holidayIndex)) {
      count++;
    }
  }
  return count;
}

// ---- Automatic rules ----

export function getAutoCancelDeadline(createdAt) {
  return new Date(new Date(createdAt).getTime() + AUTO_CANCEL_HOURS * 60 * 60 * 1000);
}

export function shouldAutoCancel(order, now = new Date()) {
  return order?.status === 'PLACED' && now >= getAutoCancelDeadline(order.createdAt);
}

export function shouldAutoComplete(order, now = new Date(), holidayIndex) {
  if (!order || order.status !== 'DELIVERED' || !order.deliveredAt) return false;
  // An active delivery dispute blocks manual and automatic completion until an admin decides.
  if ((order.disputes || []).some((d) => d.status === 'OPEN')) return false;
  const deadline = addWorkingDays(order.deliveredAt, AUTO_COMPLETE_WORKING_DAYS, holidayIndex);
  return now >= deadline;
}
