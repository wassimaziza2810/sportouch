import { prisma } from '../config/prisma.js';
import { toTndString } from '../utils/currency.js';
import { recordActionLog } from '../utils/audit.js';
import {
  AUTO_CANCEL_HOURS,
  buildHolidayIndex,
  getAutoCancelDeadline,
  shouldAutoCancel,
  shouldAutoComplete,
} from '../utils/orderRules.js';
import {
  getReturnWindowDeadline,
  hasActiveDispute,
  isReturnWindowOpen,
  shouldAutoRefund,
  shouldChargePlatformFee,
} from '../utils/returnRules.js';
import {
  formatDispute,
  formatReturn,
  formatReview,
} from './afterSaleService.js';
import { buildCommissionInvoiceData } from '../utils/billingRules.js';

const ORDER_ITEM_INCLUDE = { orderBy: { id: 'asc' }, include: { review: true } };

export const ORDER_INCLUDE_BUYER = {
  items: ORDER_ITEM_INCLUDE,
  sellerProfile: {
    select: {
      id: true,
      shopName: true,
      shopSlug: true,
      logoUrl: true,
      city: true,
      sellerType: true,
    },
  },
  payments: { orderBy: { createdAt: 'desc' } },
  returnRequest: true,
  disputes: { orderBy: { createdAt: 'desc' } },
};

export const ORDER_INCLUDE_SELLER = {
  items: ORDER_ITEM_INCLUDE,
  buyer: { select: { id: true, fullName: true, email: true, phone: true } },
  payments: { orderBy: { createdAt: 'desc' } },
  returnRequest: true,
  disputes: { orderBy: { createdAt: 'desc' } },
};

export const ORDER_INCLUDE_ADMIN = {
  items: ORDER_ITEM_INCLUDE,
  buyer: { select: { id: true, fullName: true, email: true, phone: true } },
  sellerProfile: { select: { id: true, shopName: true, shopSlug: true, city: true, sellerType: true } },
  payments: { orderBy: { createdAt: 'desc' } },
  returnRequest: true,
  disputes: { orderBy: { createdAt: 'desc' } },
};

export async function loadHolidayIndex(client = prisma) {
  return buildHolidayIndex(await client.holiday.findMany());
}

export function formatOrder(order, context = {}) {
  if (!order) return null;
  const now = context.now || new Date();
  const holidayIndex = context.holidayIndex || { full: new Set(), recurring: new Set() };
  const returnWindowEndsAt = order.deliveredAt ? getReturnWindowDeadline(order.deliveredAt, holidayIndex) : null;
  const returnWindowOpen = isReturnWindowOpen(order, now, holidayIndex);

  const base = {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentMethod: order.paymentMethod,
    paymentStatus: order.paymentStatus,
    subtotalTnd: toTndString(order.subtotalTnd),
    commissionRatePct: Number(order.commissionRatePct).toFixed(2),
    commissionAmountTnd: toTndString(order.commissionAmountTnd),
    totalTnd: toTndString(order.totalTnd),
    shipping: {
      fullName: order.shippingFullName,
      phone: order.shippingPhone,
      addressLine: order.shippingAddressLine,
      city: order.shippingCity,
      postalCode: order.shippingPostalCode || null,
      notes: order.shippingNotes || null,
    },
    cancelReason: order.cancelReason || null,
    cancelledAt: order.cancelledAt || null,
    cancelledByRole: order.cancelledByRole || null,
    refusalReason: order.refusalReason || null,
    refusedAt: order.refusedAt || null,
    confirmedAt: order.confirmedAt || null,
    shippedAt: order.shippedAt || null,
    deliveredAt: order.deliveredAt || null,
    completedAt: order.completedAt || null,
    stockReleasedAt: order.stockReleasedAt || null,
    // Phase 4 — return window (10 working days) and platform fee eligibility
    returnWindowEndsAt,
    returnWindowOpen,
    platformFeeChargedAt: order.platformFeeChargedAt || null,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    autoCancelAt: order.status === 'PLACED' ? getAutoCancelDeadline(order.createdAt) : null,
    returnRequest: formatReturn(order.returnRequest),
    disputes: (order.disputes || []).map(formatDispute),
    capabilities: {
      canCancel: ['PLACED', 'CONFIRMED'].includes(order.status),
      canComplete: order.status === 'DELIVERED' && !hasActiveDispute(order),
      canPayOnline:
        order.paymentMethod === 'ONLINE_DEMO' &&
        order.status === 'PLACED' &&
        order.paymentStatus !== 'PAID',
      canConfirm: order.status === 'PLACED',
      canShip: order.status === 'CONFIRMED',
      canDeliver: order.status === 'SHIPPED',
      canRefuse: order.status === 'SHIPPED',
      canConfirmReturn: order.status === 'REFUSED' && !order.stockReleasedAt,
      canRequestReturn: !order.returnRequest && returnWindowOpen,
      canOpenDispute: order.status === 'DELIVERED' && !hasActiveDispute(order),
    },
    items: (order.items || []).map((item) => ({
      id: item.id,
      productId: item.productId,
      variantId: item.variantId,
      productName: item.productName,
      variantName: item.variantName || null,
      unitPriceTnd: toTndString(item.unitPriceTnd),
      quantity: item.quantity,
      lineTotalTnd: toTndString(item.lineTotalTnd),
      review: item.review ? formatReview(item.review) : null,
      canReview:
        order.status === 'COMPLETED' &&
        order.paymentStatus !== 'REFUNDED' &&
        !!item.productId &&
        !item.review,
    })),
  };

  if (order.sellerProfile) {
    base.seller = {
      id: order.sellerProfile.id,
      shopName: order.sellerProfile.shopName,
      shopSlug: order.sellerProfile.shopSlug,
      logoUrl: order.sellerProfile.logoUrl || null,
      city: order.sellerProfile.city,
      sellerType: order.sellerProfile.sellerType,
    };
  }

  if (order.buyer) {
    base.buyer = {
      id: order.buyer.id,
      fullName: order.buyer.fullName,
      email: order.buyer.email,
      phone: order.buyer.phone,
    };
  }

  if (order.payments) {
    base.payments = order.payments.map((p) => ({
      id: p.id,
      method: p.method,
      status: p.status,
      amountTnd: toTndString(p.amountTnd),
      reference: p.reference || null,
      paidAt: p.paidAt || null,
      createdAt: p.createdAt,
    }));
  }

  return base;
}

// Restore reserved stock for the items of a cancelled or returned order.
export async function releaseStockForItems(tx, items = []) {
  for (const item of items) {
    if (item.variantId) {
      await tx.productVariant.updateMany({
        where: { id: item.variantId },
        data: { stock: { increment: item.quantity } },
      });
    } else if (item.productId) {
      await tx.product.updateMany({
        where: { id: item.productId },
        data: { stock: { increment: item.quantity } },
      });
    }
  }
}

// Automatic rules:
// - PLACED orders without seller confirmation after 48 hours are cancelled and stock is released.
// - DELIVERED orders are completed after 10 working days (weekends and holidays excluded)
//   unless an active delivery dispute blocks completion.
// - RECEIVED returns are refunded after 10 working days unless contested.
// - Platform fee is charged after the return window closes with no open return or dispute.
// Idempotent: safe to call from request handlers and from the background interval.
export async function runOrderAutomations(now = new Date()) {
  const holidayIndex = await loadHolidayIndex();
  let autoCancelled = 0;
  let autoCompleted = 0;
  let autoRefunded = 0;
  let feesCharged = 0;

  const cancelThreshold = new Date(now.getTime() - AUTO_CANCEL_HOURS * 60 * 60 * 1000);
  const placedOrders = await prisma.order.findMany({
    where: { status: 'PLACED', createdAt: { lte: cancelThreshold } },
    include: { items: true },
  });

  for (const order of placedOrders) {
    if (!shouldAutoCancel(order, now)) continue;
    try {
      await prisma.$transaction(async (tx) => {
        const updated = await tx.order.updateMany({
          where: { id: order.id, status: 'PLACED' },
          data: {
            status: 'CANCELLED',
            cancelReason: 'Annulée automatiquement après 48 h sans confirmation du vendeur.',
            cancelledAt: now,
            stockReleasedAt: now,
            ...(order.paymentStatus === 'PAID' ? { paymentStatus: 'REFUNDED' } : {}),
          },
        });
        if (updated.count === 0) return;
        await releaseStockForItems(tx, order.items);
        if (order.paymentStatus === 'PAID') {
          await tx.payment.updateMany({
            where: { orderId: order.id, status: 'PAID' },
            data: { status: 'REFUNDED' },
          });
        }
        await recordActionLog(tx, {
          actorId: null,
          targetUserId: order.buyerId,
          entityType: 'ORDER',
          entityId: order.id,
          action: 'ORDER_AUTO_CANCELLED',
          reason: 'Délai de 48 h dépassé sans confirmation vendeur.',
          metadata: { orderNumber: order.orderNumber },
        });
      });
      autoCancelled++;
    } catch (err) {
      console.error('[ORDER AUTOMATION] auto-cancel failed', order.id, err.message);
    }
  }

  const deliveredOrders = await prisma.order.findMany({
    where: { status: 'DELIVERED', deliveredAt: { not: null } },
    include: { disputes: { where: { status: 'OPEN' } } },
  });
  for (const order of deliveredOrders) {
    if (!shouldAutoComplete(order, now, holidayIndex)) continue;
    try {
      const changed = await prisma.$transaction(async (tx) => {
        const updated = await tx.order.updateMany({
          where: { id: order.id, status: 'DELIVERED' },
          data: { status: 'COMPLETED', completedAt: now },
        });
        if (updated.count === 0) return 0;
        await recordActionLog(tx, {
          actorId: null,
          targetUserId: order.buyerId,
          entityType: 'ORDER',
          entityId: order.id,
          action: 'ORDER_AUTO_COMPLETED',
          reason: 'Délai de 10 jours ouvrés après livraison dépassé.',
          metadata: { orderNumber: order.orderNumber },
        });
        return 1;
      });
      autoCompleted += changed;
    } catch (err) {
      console.error('[ORDER AUTOMATION] auto-complete failed', order.id, err.message);
    }
  }

  // Auto-refund returns received 10 working days ago (unless the seller contested it).
  const receivedReturns = await prisma.returnRequest.findMany({
    where: { status: 'RECEIVED', isContested: false, receivedAt: { not: null } },
  });
  for (const ret of receivedReturns) {
    if (!shouldAutoRefund(ret, now, holidayIndex)) continue;
    try {
      const refunded = await prisma.$transaction(async (tx) => {
        const changed = await tx.returnRequest.updateMany({
          where: { id: ret.id, status: 'RECEIVED', isContested: false },
          data: { status: 'REFUNDED', refundedAt: now },
        });
        if (changed.count === 0) return 0;
        const order = await tx.order.findUnique({ where: { id: ret.orderId } });
        await tx.order.update({
          where: { id: ret.orderId },
          data: { paymentStatus: 'REFUNDED' },
        });
        await tx.payment.updateMany({
          where: { orderId: ret.orderId, status: 'PAID' },
          data: { status: 'REFUNDED' },
        });
        // Cancel any commission invoice already issued for this order
        await tx.invoice.updateMany({
          where: { orderId: ret.orderId, status: 'ISSUED' },
          data: { status: 'CANCELLED', cancelledAt: now },
        });
        await recordActionLog(tx, {
          actorId: null,
          targetUserId: ret.buyerId,
          entityType: 'RETURN_REQUEST',
          entityId: ret.id,
          action: 'RETURN_AUTO_REFUNDED',
          reason: 'Délai de remboursement de 10 jours ouvrés dépassé.',
          metadata: { orderNumber: order?.orderNumber || null },
        });
        return 1;
      });
      autoRefunded += refunded;
    } catch (err) {
      console.error('[ORDER AUTOMATION] auto-refund failed', ret.id, err.message);
    }
  }

  // Charge the platform fee only after the return window closes with no open return or dispute.
  const feeCandidates = await prisma.order.findMany({
    where: { status: 'COMPLETED', deliveredAt: { not: null }, platformFeeChargedAt: null },
    include: { returnRequest: true, disputes: true },
  });
  for (const order of feeCandidates) {
    if (!shouldChargePlatformFee(order, now, holidayIndex)) continue;
    try {
      // Commission invoice uses the retail price and plan rate snapshotted on the order at checkout.
      const invoiceData = buildCommissionInvoiceData(order, now);
      const charged = await prisma.$transaction(async (tx) => {
        const changed = await tx.order.updateMany({
          where: { id: order.id, status: 'COMPLETED', platformFeeChargedAt: null },
          data: { platformFeeChargedAt: now },
        });
        if (changed.count === 0) return 0;
        if (invoiceData) {
          const existingInvoice = await tx.invoice.findUnique({ where: { orderId: order.id } });
          if (!existingInvoice) {
            await tx.invoice.create({ data: invoiceData });
          }
        }
        await recordActionLog(tx, {
          actorId: null,
          targetUserId: order.buyerId,
          entityType: 'ORDER',
          entityId: order.id,
          action: 'PLATFORM_FEE_CHARGED',
          reason: 'Fenêtre de retour clôturée sans retour ouvert.',
          metadata: {
            orderNumber: order.orderNumber,
            commissionRatePct: Number(order.commissionRatePct).toFixed(2),
            amountTnd: toTndString(order.commissionAmountTnd),
          },
        });
        return 1;
      });
      feesCharged += charged;
    } catch (err) {
      console.error('[ORDER AUTOMATION] platform fee failed', order.id, err.message);
    }
  }

  return { autoCancelled, autoCompleted, autoRefunded, feesCharged };
}
