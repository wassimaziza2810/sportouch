// Phase 5 — Fee, invoice and platform statistics calculations.
// All money is computed in integer millimes (1 TND = 1000 millimes) to avoid
// floating point drift, then formatted with 3 decimals.

import { toTndString } from './currency.js';

export const INVOICE_TYPES = ['COMMISSION', 'PLAN_SUBSCRIPTION'];
export const INVOICE_STATUSES = ['ISSUED', 'CANCELLED'];
export const SUBSCRIPTION_DUE_DAYS = 15;

export function toMillimes(value) {
  const num = Number(value ?? 0);
  return Number.isFinite(num) ? Math.round(num * 1000) : 0;
}

export function fromMillimes(millimes) {
  return toTndString((Number(millimes) || 0) / 1000);
}

// Commission on a product subtotal: round to the nearest millime.
export function calculateCommissionMillimes(subtotalMillimes, commissionRatePct) {
  const rate = Number(commissionRatePct ?? 0);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
    throw new Error('Invalid commission rate.');
  }
  return Math.round((subtotalMillimes * rate) / 100);
}

// Settlement of an order: subtotal, platform commission and seller payout.
// The stored snapshot commission is used when present; the computed value is
// always returned so callers and tests can verify they match.
export function calculateOrderSettlement(order = {}) {
  const subtotalMillimes = toMillimes(order.subtotalTnd);
  const ratePct = Number(order.commissionRatePct ?? 0);
  const computedCommissionMillimes = calculateCommissionMillimes(subtotalMillimes, ratePct);
  const snapshotMillimes =
    order.commissionAmountTnd !== undefined && order.commissionAmountTnd !== null
      ? toMillimes(order.commissionAmountTnd)
      : null;
  const commissionMillimes = snapshotMillimes !== null ? snapshotMillimes : computedCommissionMillimes;
  const payoutMillimes = subtotalMillimes - commissionMillimes;
  return {
    subtotalMillimes,
    ratePct,
    commissionMillimes,
    computedCommissionMillimes,
    payoutMillimes,
    subtotalTnd: fromMillimes(subtotalMillimes),
    commissionTnd: fromMillimes(commissionMillimes),
    payoutTnd: fromMillimes(payoutMillimes),
  };
}

export function commissionInvoiceNumber(order, issuedAt = new Date()) {
  const monthKey = new Date(issuedAt).toISOString().slice(0, 7).replace('-', '');
  return `FAC-C-${monthKey}-${String(order.id).padStart(6, '0')}`;
}

// Build the database payload for an order commission invoice.
// Returns null when the commission amount is zero (no invoice needed).
export function buildCommissionInvoiceData(order, issuedAt = new Date()) {
  const settlement = calculateOrderSettlement(order);
  if (settlement.commissionMillimes <= 0) return null;
  return {
    invoiceNumber: commissionInvoiceNumber(order, issuedAt),
    type: 'COMMISSION',
    status: 'ISSUED',
    sellerProfileId: order.sellerProfileId,
    orderId: order.id,
    planId: null,
    subtotalTnd: settlement.subtotalTnd,
    commissionRatePct: settlement.ratePct.toFixed(2),
    amountTnd: settlement.commissionTnd,
    sellerPayoutTnd: settlement.payoutTnd,
    periodKey: null,
    periodStart: null,
    periodEnd: null,
    issuedAt,
    dueAt: null,
    notes: `Commission plateforme — commande ${order.orderNumber || order.id}`,
  };
}

// Parse a YYYY-MM billing month into UTC period bounds [start, end).
export function parsePeriodKey(periodKey) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(periodKey || ''));
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]); // 1-12
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  return {
    periodKey: `${year}-${String(month).padStart(2, '0')}`,
    periodStart,
    periodEnd,
  };
}

export function subscriptionInvoiceNumber(sellerProfileId, periodKey) {
  return `FAC-A-${String(periodKey).replace('-', '')}-${String(sellerProfileId).padStart(6, '0')}`;
}

// Monthly plan subscription invoice for one seller. Returns null for free plans.
export function buildSubscriptionInvoiceData({ sellerProfileId, plan, periodKey, issuedAt = new Date() }) {
  const bounds = parsePeriodKey(periodKey);
  if (!bounds) {
    throw new Error('Invalid billing month (expected YYYY-MM).');
  }
  const amountMillimes = toMillimes(plan?.monthlyPriceTnd);
  if (!plan || amountMillimes <= 0) return null;
  const dueAt = new Date(bounds.periodEnd.getTime() + SUBSCRIPTION_DUE_DAYS * 24 * 60 * 60 * 1000);
  return {
    invoiceNumber: subscriptionInvoiceNumber(sellerProfileId, bounds.periodKey),
    type: 'PLAN_SUBSCRIPTION',
    status: 'ISSUED',
    sellerProfileId,
    orderId: null,
    planId: plan.id,
    subtotalTnd: fromMillimes(amountMillimes),
    commissionRatePct: null,
    amountTnd: fromMillimes(amountMillimes),
    sellerPayoutTnd: null,
    periodKey: bounds.periodKey,
    periodStart: bounds.periodStart,
    periodEnd: bounds.periodEnd,
    issuedAt,
    dueAt,
    notes: `Abonnement ${plan.nameFr} — ${bounds.periodKey}`,
  };
}

// Platform-wide financial and activity statistics.
// Pure function: takes plain rows so it can be unit-tested with synthetic data.
export function computePlatformStats({ orders = [], invoices = [], sellers = [], plans = [], flags = [] } = {}) {
  const ordersByStatus = {};
  let paidSubtotalMillimes = 0;
  let paidCommissionMillimes = 0;
  let collectedFeesMillimes = 0;
  let pendingFeesMillimes = 0;
  let refundedMillimes = 0;
  let paidOrdersCount = 0;

  for (const order of orders) {
    ordersByStatus[order.status] = (ordersByStatus[order.status] || 0) + 1;
    const subtotalMillimes = toMillimes(order.subtotalTnd);
    const commissionMillimes = toMillimes(order.commissionAmountTnd);
    const totalMillimes = toMillimes(order.totalTnd);

    if (order.paymentStatus === 'REFUNDED') {
      refundedMillimes += totalMillimes;
      continue;
    }
    if (order.paymentStatus !== 'PAID') continue;
    if (order.status === 'CANCELLED' || order.status === 'REFUSED') continue;

    paidOrdersCount += 1;
    paidSubtotalMillimes += subtotalMillimes;
    paidCommissionMillimes += commissionMillimes;

    if (order.platformFeeChargedAt) {
      collectedFeesMillimes += commissionMillimes;
    } else if (order.status === 'DELIVERED' || order.status === 'COMPLETED') {
      pendingFeesMillimes += commissionMillimes;
    }
  }

  let commissionInvoicedMillimes = 0;
  let subscriptionInvoicedMillimes = 0;
  let issuedInvoicesCount = 0;
  let cancelledInvoicesCount = 0;
  for (const inv of invoices) {
    const amountMillimes = toMillimes(inv.amountTnd);
    if (inv.status === 'CANCELLED') {
      cancelledInvoicesCount += 1;
      continue;
    }
    if (inv.status !== 'ISSUED') continue;
    issuedInvoicesCount += 1;
    if (inv.type === 'COMMISSION') commissionInvoicedMillimes += amountMillimes;
    if (inv.type === 'PLAN_SUBSCRIPTION') subscriptionInvoicedMillimes += amountMillimes;
  }

  const sellersByPlan = new Map();
  let approvedSellers = 0;
  let monthlySubscriptionRunRateMillimes = 0;
  for (const seller of sellers) {
    if (seller.approvalStatus !== 'APPROVED') continue;
    approvedSellers += 1;
    const plan = seller.plan || {};
    const key = plan.code || 'UNKNOWN';
    if (!sellersByPlan.has(key)) {
      sellersByPlan.set(key, {
        code: key,
        nameFr: plan.nameFr || key,
        monthlyPriceTnd: fromMillimes(toMillimes(plan.monthlyPriceTnd)),
        commissionRatePct: plan.commissionRatePct !== undefined ? Number(plan.commissionRatePct).toFixed(2) : null,
        count: 0,
      });
    }
    sellersByPlan.get(key).count += 1;
    monthlySubscriptionRunRateMillimes += toMillimes(plan.monthlyPriceTnd);
  }

  const flagsByStatus = { OPEN: 0, RESOLVED: 0, DISMISSED: 0 };
  for (const flag of flags) {
    if (flagsByStatus[flag.status] !== undefined) flagsByStatus[flag.status] += 1;
  }

  const sellerPayoutsMillimes = paidSubtotalMillimes - paidCommissionMillimes;

  return {
    ordersCount: orders.length,
    paidOrdersCount,
    ordersByStatus,
    grossSalesTnd: fromMillimes(paidSubtotalMillimes),
    refundedTnd: fromMillimes(refundedMillimes),
    collectedFeesTnd: fromMillimes(collectedFeesMillimes),
    pendingFeesTnd: fromMillimes(pendingFeesMillimes),
    sellerPayoutsTnd: fromMillimes(sellerPayoutsMillimes),
    invoices: {
      issuedCount: issuedInvoicesCount,
      cancelledCount: cancelledInvoicesCount,
      commissionTnd: fromMillimes(commissionInvoicedMillimes),
      subscriptionTnd: fromMillimes(subscriptionInvoicedMillimes),
      totalTnd: fromMillimes(commissionInvoicedMillimes + subscriptionInvoicedMillimes),
    },
    plansCount: plans.length,
    approvedSellers,
    sellersByPlan: Array.from(sellersByPlan.values()),
    monthlySubscriptionRunRateTnd: fromMillimes(monthlySubscriptionRunRateMillimes),
    flags: {
      open: flagsByStatus.OPEN,
      resolved: flagsByStatus.RESOLVED,
      dismissed: flagsByStatus.DISMISSED,
    },
  };
}
