import crypto from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { canPerformOrderAction } from '../utils/orderRules.js';
import {
  ORDER_INCLUDE_BUYER,
  ORDER_INCLUDE_ADMIN,
  formatOrder,
  loadHolidayIndex,
  releaseStockForItems,
  runOrderAutomations,
} from '../services/orderService.js';
import { hasActiveDispute } from '../utils/returnRules.js';

// ---------- Buyer orders ----------

export async function listMyOrders(req, res, next) {
  try {
    await runOrderAutomations().catch(() => {});
    const holidayIndex = await loadHolidayIndex();
    const orders = await prisma.order.findMany({
      where: { buyerId: req.user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ORDER_INCLUDE_BUYER,
    });
    return res.json({ orders: orders.map((order) => formatOrder(order, { holidayIndex })) });
  } catch (err) {
    return next(err);
  }
}

export async function getMyOrder(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      include: ORDER_INCLUDE_BUYER,
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    const holidayIndex = await loadHolidayIndex();
    return res.json({ order: formatOrder(order, { holidayIndex }) });
  } catch (err) {
    return next(err);
  }
}

export async function cancelMyOrder(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      include: { items: true },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }

    const check = canPerformOrderAction({ actorRole: 'BUYER', action: 'cancel', fromStatus: order.status });
    if (!check.ok) {
      return res.status(check.status).json({
        message: check.message,
        ...(check.code ? { code: check.code } : {}),
      });
    }

    const now = new Date();
    const wasPaid = order.paymentStatus === 'PAID';

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: { id: order.id, buyerId: req.user.id, status: order.status },
        data: {
          status: 'CANCELLED',
          cancelReason: req.body.reason,
          cancelledAt: now,
          cancelledByRole: 'BUYER',
          stockReleasedAt: now,
          ...(wasPaid ? { paymentStatus: 'REFUNDED' } : {}),
        },
      });
      if (changed.count === 0) {
        const conflict = new Error('Le statut de la commande a changé. Rechargez la page.');
        conflict.status = 409;
        throw conflict;
      }

      await releaseStockForItems(tx, order.items);
      if (wasPaid) {
        await tx.payment.updateMany({
          where: { orderId: order.id, status: 'PAID' },
          data: { status: 'REFUNDED' },
        });
      }

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'ORDER',
        entityId: order.id,
        action: 'ORDER_CANCELLED',
        reason: req.body.reason,
        metadata: { orderNumber: order.orderNumber, by: 'BUYER' },
      });

      return tx.order.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE_BUYER });
    });

    const holidayIndex = await loadHolidayIndex();
    return res.json({
      message: wasPaid
        ? 'Commande annulée et paiement remboursé (démo).'
        : 'Commande annulée. Le stock est de nouveau disponible.',
      order: formatOrder(updated, { holidayIndex }),
    });
  } catch (err) {
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ message: err.message });
    }
    return next(err);
  }
}

export async function completeMyOrder(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      include: { disputes: { where: { status: 'OPEN' } } },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }

    const check = canPerformOrderAction({ actorRole: 'BUYER', action: 'complete', fromStatus: order.status });
    if (!check.ok) {
      return res.status(check.status).json({
        message: check.message,
        ...(check.code ? { code: check.code } : {}),
      });
    }
    if (hasActiveDispute(order)) {
      return res.status(409).json({
        message: 'Impossible de terminer la commande : un litige de livraison est en cours.',
        code: 'DISPUTE_ACTIVE',
      });
    }

    const now = new Date();
    const changed = await prisma.$transaction(async (tx) => {
      const updated = await tx.order.updateMany({
        where: { id: order.id, buyerId: req.user.id, status: 'DELIVERED' },
        data: { status: 'COMPLETED', completedAt: now },
      });
      if (updated.count === 0) return 0;
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'ORDER',
        entityId: order.id,
        action: 'ORDER_COMPLETED',
        metadata: { orderNumber: order.orderNumber, by: 'BUYER' },
      });
      return 1;
    });

    if (changed === 0) {
      return res.status(409).json({ message: 'Le statut de la commande a changé. Rechargez la page.' });
    }

    const fresh = await prisma.order.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE_BUYER });
    const holidayIndex = await loadHolidayIndex();
    return res.json({
      message: 'Réception confirmée. Commande terminée.',
      order: formatOrder(fresh, { holidayIndex }),
    });
  } catch (err) {
    return next(err);
  }
}

// Online payment DEMO: only two outcomes (success / fail). No card fields.
export async function simulatePayment(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (order.paymentMethod !== 'ONLINE_DEMO') {
      return res.status(400).json({
        message: 'Cette commande est en paiement à la livraison. Aucune simulation n’est nécessaire.',
      });
    }
    if (order.status !== 'PLACED') {
      return res.status(409).json({
        message: 'Cette commande ne peut plus être payée en ligne.',
        code: 'ORDER_NOT_PAYABLE',
      });
    }
    if (order.paymentStatus === 'PAID') {
      return res.status(409).json({ message: 'Cette commande est déjà payée.', code: 'ALREADY_PAID' });
    }

    const now = new Date();
    const success = req.body.outcome === 'SUCCESS';

    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: {
          id: order.id,
          buyerId: req.user.id,
          status: 'PLACED',
          paymentStatus: { in: ['PENDING', 'FAILED'] },
        },
        data: { paymentStatus: success ? 'PAID' : 'FAILED' },
      });
      if (changed.count === 0) {
        const conflict = new Error('Le paiement ou la commande a changé. Rechargez la page.');
        conflict.status = 409;
        throw conflict;
      }

      await tx.payment.create({
        data: {
          orderId: order.id,
          method: 'ONLINE_DEMO',
          status: success ? 'PAID' : 'FAILED',
          amountTnd: order.totalTnd,
          reference: `DEMO-${success ? 'OK' : 'KO'}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
          paidAt: success ? now : null,
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'ORDER',
        entityId: order.id,
        action: 'ORDER_PAYMENT_SIMULATED',
        reason: success ? 'Paiement en ligne (démo) réussi.' : 'Paiement en ligne (démo) échoué.',
        metadata: { orderNumber: order.orderNumber, outcome: req.body.outcome },
      });

      return tx.order.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE_BUYER });
    });

    const holidayIndex = await loadHolidayIndex();
    return res.json({
      message: success
        ? 'Paiement en ligne (démo) accepté.'
        : 'Paiement en ligne (démo) refusé. La commande reste en attente de paiement.',
      order: formatOrder(updated, { holidayIndex }),
    });
  } catch (err) {
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ message: err.message });
    }
    return next(err);
  }
}

// ---------- Admin read-only orders list ----------

export async function listAllOrders(req, res, next) {
  try {
    await runOrderAutomations().catch(() => {});
    const { status } = req.query;
    const where = {};
    if (status && ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUSED'].includes(status)) {
      where.status = status;
    }
    const holidayIndex = await loadHolidayIndex();
    const orders = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ORDER_INCLUDE_ADMIN,
    });
    return res.json({ orders: orders.map((order) => formatOrder(order, { holidayIndex })) });
  } catch (err) {
    return next(err);
  }
}
