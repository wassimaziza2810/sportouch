import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { canPerformOrderAction } from '../utils/orderRules.js';
import {
  ORDER_INCLUDE_SELLER,
  formatOrder,
  loadHolidayIndex,
  releaseStockForItems,
  runOrderAutomations,
} from '../services/orderService.js';

const ACTION_LOG_MAP = {
  confirm: 'ORDER_CONFIRMED',
  ship: 'ORDER_SHIPPED',
  deliver: 'ORDER_DELIVERED',
  refuse: 'ORDER_REFUSED',
  cancel: 'ORDER_CANCELLED',
};

const ACTION_MESSAGE_MAP = {
  confirm: 'Commande confirmée.',
  ship: 'Commande marquée comme expédiée.',
  deliver: 'Commande marquée comme livrée.',
  refuse: 'Colis marqué comme refusé. Confirmez le retour du colis pour remettre le stock en vente.',
  cancel: 'Commande annulée. Le stock est de nouveau disponible.',
};

export async function listSellerOrders(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({ message: 'Profil vendeur introuvable.' });
    }
    await runOrderAutomations().catch(() => {});
    const { status } = req.query;
    const where = { sellerProfileId: profile.id };
    if (status && ['PLACED', 'CONFIRMED', 'SHIPPED', 'DELIVERED', 'COMPLETED', 'CANCELLED', 'REFUSED'].includes(status)) {
      where.status = status;
    }
    const holidayIndex = await loadHolidayIndex();
    const orders = await prisma.order.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: ORDER_INCLUDE_SELLER,
    });
    return res.json({ orders: orders.map((order) => formatOrder(order, { holidayIndex })) });
  } catch (err) {
    return next(err);
  }
}

export async function getSellerOrder(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({ message: 'Profil vendeur introuvable.' });
    }
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
      include: ORDER_INCLUDE_SELLER,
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

function buildActionUpdate(action, order, reason, now, actorRole) {
  switch (action) {
    case 'confirm':
      return { status: 'CONFIRMED', confirmedAt: now };
    case 'ship':
      return { status: 'SHIPPED', shippedAt: now };
    case 'deliver':
      return {
        status: 'DELIVERED',
        deliveredAt: now,
        ...(order.paymentMethod === 'COD' ? { paymentStatus: 'PAID' } : {}),
      };
    case 'refuse':
      return {
        status: 'REFUSED',
        refusalReason: reason,
        refusedAt: now,
        ...(order.paymentStatus === 'PAID' ? { paymentStatus: 'REFUNDED' } : {}),
      };
    case 'cancel':
      return {
        status: 'CANCELLED',
        cancelReason: reason,
        cancelledAt: now,
        cancelledByRole: actorRole,
        stockReleasedAt: now,
        ...(order.paymentStatus === 'PAID' ? { paymentStatus: 'REFUNDED' } : {}),
      };
    default:
      return null;
  }
}

// Factory for seller lifecycle actions: confirm, ship, deliver, refuse, cancel.
export function sellerOrderAction(action) {
  return async (req, res, next) => {
    try {
      const profile = req.user.sellerProfile;
      if (!profile) {
        return res.status(403).json({ message: 'Profil vendeur introuvable.' });
      }

      // Ownership: seller can only act on orders of their own shop
      const order = await prisma.order.findFirst({
        where: { id: req.params.id, sellerProfileId: profile.id },
        include: { items: true },
      });
      if (!order) {
        return res.status(404).json({ message: 'Commande introuvable.' });
      }

      const check = canPerformOrderAction({ actorRole: 'SELLER', action, fromStatus: order.status });
      if (!check.ok) {
        return res.status(check.status).json({
          message: check.message,
          ...(check.code ? { code: check.code } : {}),
        });
      }

      const reason = check.reasonRequired ? req.body.reason : null;
      const now = new Date();
      const updateData = buildActionUpdate(action, order, reason, now, req.user.role);

      const updated = await prisma.$transaction(async (tx) => {
        const changed = await tx.order.updateMany({
          where: { id: order.id, sellerProfileId: profile.id, status: order.status },
          data: updateData,
        });
        if (changed.count === 0) {
          const conflict = new Error('Le statut de la commande a changé. Rechargez la page.');
          conflict.status = 409;
          throw conflict;
        }

        if (action === 'deliver' && order.paymentMethod === 'COD') {
          await tx.payment.updateMany({
            where: { orderId: order.id, status: 'PENDING' },
            data: { status: 'PAID', paidAt: now },
          });
        }

        if ((action === 'cancel' || action === 'refuse') && order.paymentStatus === 'PAID') {
          await tx.payment.updateMany({
            where: { orderId: order.id, status: 'PAID' },
            data: { status: 'REFUNDED' },
          });
        }

        if (action === 'cancel') {
          await releaseStockForItems(tx, order.items);
        }

        await recordActionLog(tx, {
          actorId: req.user.id,
          targetUserId: order.buyerId,
          entityType: 'ORDER',
          entityId: order.id,
          action: ACTION_LOG_MAP[action],
          reason,
          metadata: { orderNumber: order.orderNumber, from: order.status, to: updateData.status },
        });

        return tx.order.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE_SELLER });
      });

      const holidayIndex = await loadHolidayIndex();
      return res.json({ message: ACTION_MESSAGE_MAP[action], order: formatOrder(updated, { holidayIndex }) });
    } catch (err) {
      if (err?.status && err.status < 500) {
        return res.status(err.status).json({ message: err.message });
      }
      return next(err);
    }
  };
}

// Seller confirms that a refused parcel came back: restores stock once.
export async function confirmOrderReturn(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({ message: 'Profil vendeur introuvable.' });
    }

    const order = await prisma.order.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
      include: { items: true },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (order.status !== 'REFUSED') {
      return res.status(409).json({
        message: 'Seule une commande refusée peut faire l’objet d’une confirmation de retour.',
        code: 'ORDER_NOT_REFUSED',
      });
    }
    if (order.stockReleasedAt) {
      return res.status(409).json({
        message: 'Le retour de ce colis a déjà été confirmé et le stock restitué.',
        code: 'RETURN_ALREADY_CONFIRMED',
      });
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const changed = await tx.order.updateMany({
        where: { id: order.id, sellerProfileId: profile.id, status: 'REFUSED', stockReleasedAt: null },
        data: { stockReleasedAt: now },
      });
      if (changed.count === 0) {
        const conflict = new Error('Le statut de la commande a changé. Rechargez la page.');
        conflict.status = 409;
        throw conflict;
      }

      await releaseStockForItems(tx, order.items);

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: order.buyerId,
        entityType: 'ORDER',
        entityId: order.id,
        action: 'ORDER_RETURN_CONFIRMED',
        metadata: { orderNumber: order.orderNumber },
      });

      return tx.order.findUnique({ where: { id: order.id }, include: ORDER_INCLUDE_SELLER });
    });

    const holidayIndex = await loadHolidayIndex();
    return res.json({
      message: 'Retour du colis confirmé. Le stock est remis en vente.',
      order: formatOrder(updated, { holidayIndex }),
    });
  } catch (err) {
    if (err?.status && err.status < 500) {
      return res.status(err.status).json({ message: err.message });
    }
    return next(err);
  }
}
