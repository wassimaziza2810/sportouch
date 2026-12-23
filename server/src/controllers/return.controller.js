import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { formatReturn } from '../services/afterSaleService.js';
import { loadHolidayIndex } from '../services/orderService.js';
import {
  canContestReturn,
  canPerformReturnAction,
  getRefundDeadline,
  isReturnWindowOpen,
  RETURN_ORDER_STATUSES,
} from '../utils/returnRules.js';

const RETURN_LIST_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      totalTnd: true,
      sellerProfile: { select: { shopName: true, shopSlug: true } },
      buyer: { select: { fullName: true, email: true } },
      items: { select: { productName: true, variantName: true, quantity: true } },
    },
  },
};

function mapReturnListItem(ret) {
  return {
    ...formatReturn(ret),
    order: ret.order
      ? {
          id: ret.order.id,
          orderNumber: ret.order.orderNumber,
          status: ret.order.status,
          paymentStatus: ret.order.paymentStatus,
          totalTnd: Number(ret.order.totalTnd).toFixed(3),
          shopName: ret.order.sellerProfile?.shopName || null,
          shopSlug: ret.order.sellerProfile?.shopSlug || null,
          buyerName: ret.order.buyer?.fullName || null,
          buyerEmail: ret.order.buyer?.email || null,
          items: ret.order.items || [],
        }
      : null,
  };
}

async function reloadReturn(id) {
  const ret = await prisma.returnRequest.findUnique({ where: { id } });
  return formatReturn(ret);
}

async function conflict(res, message) {
  return res.status(409).json({ message, code: 'RETURN_STATE_CHANGED' });
}

// ---------- Buyer return actions ----------

export async function requestReturn(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      include: { returnRequest: true },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (!RETURN_ORDER_STATUSES.includes(order.status)) {
      return res.status(409).json({
        message: 'Une demande de retour est possible uniquement après la livraison de la commande.',
        code: 'ORDER_NOT_RETURNABLE',
      });
    }
    if (order.returnRequest) {
      return res.status(409).json({
        message: 'Une demande de retour existe déjà pour cette commande.',
        code: 'RETURN_ALREADY_EXISTS',
      });
    }

    const now = new Date();
    const holidayIndex = await loadHolidayIndex();
    if (!isReturnWindowOpen(order, now, holidayIndex)) {
      return res.status(409).json({
        message: 'Le délai de retour de 10 jours ouvrés après livraison est dépassé.',
        code: 'RETURN_WINDOW_CLOSED',
      });
    }

    const reason = (req.body.reason || '').trim() || null;
    const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;

    const created = await prisma.$transaction(async (tx) => {
      const ret = await tx.returnRequest.create({
        data: {
          orderId: order.id,
          buyerId: req.user.id,
          sellerProfileId: order.sellerProfileId,
          reason,
          photoUrl,
          requestedAt: now,
        },
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'RETURN_REQUEST',
        entityId: ret.id,
        action: 'RETURN_REQUESTED',
        reason,
        metadata: { orderNumber: order.orderNumber, orderId: order.id, hasPhoto: !!photoUrl },
      });
      return ret;
    });

    return res.status(201).json({
      message: 'Demande de retour envoyée. Vous pouvez maintenant renvoyer le colis au vendeur.',
      returnRequest: formatReturn(created),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listMyReturns(req, res, next) {
  try {
    const returns = await prisma.returnRequest.findMany({
      where: { buyerId: req.user.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: RETURN_LIST_INCLUDE,
    });
    return res.json({ returns: returns.map(mapReturnListItem) });
  } catch (err) {
    return next(err);
  }
}

export async function sendBackReturn(req, res, next) {
  try {
    const ret = await prisma.returnRequest.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
    });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    const check = canPerformReturnAction({
      actorRole: 'BUYER',
      action: 'sendBack',
      fromStatus: ret.status,
      isContested: ret.isContested,
    });
    if (!check.ok) {
      return res.status(check.status).json({ message: check.message, ...(check.code ? { code: check.code } : {}) });
    }

    const now = new Date();
    const changed = await prisma.returnRequest.updateMany({
      where: { id: ret.id, buyerId: req.user.id, status: 'REQUESTED', isContested: false },
      data: { status: 'SENT_BACK', sentBackAt: now },
    });
    if (changed.count === 0) return conflict(res, 'Le statut du retour a changé. Rechargez la page.');

    const order = await prisma.order.findUnique({ where: { id: ret.orderId }, select: { orderNumber: true } });
    await recordActionLog(prisma, {
      actorId: req.user.id,
      targetUserId: req.user.id,
      entityType: 'RETURN_REQUEST',
      entityId: ret.id,
      action: 'RETURN_SENT_BACK',
      metadata: { orderNumber: order?.orderNumber || null },
    });

    return res.json({
      message: 'Colis marqué comme renvoyé. Le vendeur va confirmer sa réception.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}

export async function cancelReturn(req, res, next) {
  try {
    const ret = await prisma.returnRequest.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
    });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    const check = canPerformReturnAction({
      actorRole: 'BUYER',
      action: 'cancel',
      fromStatus: ret.status,
      isContested: ret.isContested,
    });
    if (!check.ok) {
      return res.status(check.status).json({ message: check.message, ...(check.code ? { code: check.code } : {}) });
    }

    const changed = await prisma.returnRequest.updateMany({
      where: { id: ret.id, buyerId: req.user.id, status: 'REQUESTED', isContested: false },
      data: { status: 'CANCELLED' },
    });
    if (changed.count === 0) return conflict(res, 'Le statut du retour a changé. Rechargez la page.');

    await recordActionLog(prisma, {
      actorId: req.user.id,
      targetUserId: req.user.id,
      entityType: 'RETURN_REQUEST',
      entityId: ret.id,
      action: 'RETURN_CANCELLED',
    });

    return res.json({
      message: 'Demande de retour annulée.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}

// ---------- Seller return actions ----------

function sellerProfileOf(req, res) {
  const profile = req.user.sellerProfile;
  if (!profile) {
    res.status(403).json({ message: 'Profil vendeur introuvable.' });
    return null;
  }
  return profile;
}

export async function listSellerReturns(req, res, next) {
  try {
    const profile = sellerProfileOf(req, res);
    if (!profile) return undefined;
    const { status } = req.query;
    const where = { sellerProfileId: profile.id };
    if (status && ['REQUESTED', 'SENT_BACK', 'RECEIVED', 'REFUNDED', 'REJECTED', 'CANCELLED'].includes(status)) {
      where.status = status;
    }
    const returns = await prisma.returnRequest.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: RETURN_LIST_INCLUDE,
    });
    return res.json({ returns: returns.map(mapReturnListItem) });
  } catch (err) {
    return next(err);
  }
}

export async function markReturnReceived(req, res, next) {
  try {
    const profile = sellerProfileOf(req, res);
    if (!profile) return undefined;
    const ret = await prisma.returnRequest.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    const check = canPerformReturnAction({
      actorRole: 'SELLER',
      action: 'receive',
      fromStatus: ret.status,
      isContested: ret.isContested,
    });
    if (!check.ok) {
      return res.status(check.status).json({ message: check.message, ...(check.code ? { code: check.code } : {}) });
    }

    const now = new Date();
    const holidayIndex = await loadHolidayIndex();
    const refundDueAt = getRefundDeadline(now, holidayIndex);

    const changed = await prisma.returnRequest.updateMany({
      where: { id: ret.id, sellerProfileId: profile.id, status: 'SENT_BACK', isContested: false },
      data: { status: 'RECEIVED', receivedAt: now, refundDueAt },
    });
    if (changed.count === 0) return conflict(res, 'Le statut du retour a changé. Rechargez la page.');

    const order = await prisma.order.findUnique({ where: { id: ret.orderId }, select: { orderNumber: true } });
    await recordActionLog(prisma, {
      actorId: req.user.id,
      targetUserId: ret.buyerId,
      entityType: 'RETURN_REQUEST',
      entityId: ret.id,
      action: 'RETURN_RECEIVED',
      metadata: { orderNumber: order?.orderNumber || null, refundDueAt: refundDueAt.toISOString() },
    });

    return res.json({
      message: 'Réception du colis retourné confirmée. Remboursement attendu sous 10 jours ouvrés.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}

export async function refundReturn(req, res, next) {
  try {
    const profile = sellerProfileOf(req, res);
    if (!profile) return undefined;
    const ret = await prisma.returnRequest.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    const check = canPerformReturnAction({
      actorRole: 'SELLER',
      action: 'refund',
      fromStatus: ret.status,
      isContested: ret.isContested,
    });
    if (!check.ok) {
      return res.status(check.status).json({ message: check.message, ...(check.code ? { code: check.code } : {}) });
    }

    const now = new Date();
    const result = await prisma.$transaction(async (tx) => {
      const changed = await tx.returnRequest.updateMany({
        where: { id: ret.id, sellerProfileId: profile.id, status: 'RECEIVED', isContested: false },
        data: { status: 'REFUNDED', refundedAt: now },
      });
      if (changed.count === 0) return null;

      const order = await tx.order.findUnique({ where: { id: ret.orderId }, select: { orderNumber: true } });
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
        actorId: req.user.id,
        targetUserId: ret.buyerId,
        entityType: 'RETURN_REQUEST',
        entityId: ret.id,
        action: 'RETURN_REFUNDED',
        metadata: { orderNumber: order?.orderNumber || null },
      });
      return true;
    });

    if (!result) return conflict(res, 'Le statut du retour a changé. Rechargez la page.');

    return res.json({
      message: 'Remboursement confirmé. La commande est marquée remboursée.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}

export async function contestReturn(req, res, next) {
  try {
    const profile = sellerProfileOf(req, res);
    if (!profile) return undefined;
    const ret = await prisma.returnRequest.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    if (!canContestReturn(ret)) {
      return res.status(409).json({
        message: 'Ce retour ne peut plus être contesté.',
        code: 'RETURN_NOT_CONTESTABLE',
      });
    }

    const now = new Date();
    const changed = await prisma.returnRequest.updateMany({
      where: { id: ret.id, sellerProfileId: profile.id, isContested: false, status: { in: ['REQUESTED', 'SENT_BACK', 'RECEIVED'] } },
      data: { isContested: true, contestReason: req.body.reason, contestedAt: now },
    });
    if (changed.count === 0) return conflict(res, 'Le statut du retour a changé. Rechargez la page.');

    const order = await prisma.order.findUnique({ where: { id: ret.orderId }, select: { orderNumber: true } });
    await recordActionLog(prisma, {
      actorId: req.user.id,
      targetUserId: ret.buyerId,
      entityType: 'RETURN_REQUEST',
      entityId: ret.id,
      action: 'RETURN_CONTESTED',
      reason: req.body.reason,
      metadata: { orderNumber: order?.orderNumber || null },
    });

    return res.json({
      message: 'Retour contesté. Un administrateur va examiner le dossier.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}

// ---------- Admin return oversight ----------

export async function listAdminReturns(req, res, next) {
  try {
    const { status, contested } = req.query;
    const where = {};
    if (status && ['REQUESTED', 'SENT_BACK', 'RECEIVED', 'REFUNDED', 'REJECTED', 'CANCELLED'].includes(status)) {
      where.status = status;
    }
    if (contested === 'true' || contested === '1') {
      where.isContested = true;
    }
    const returns = await prisma.returnRequest.findMany({
      where,
      orderBy: [{ isContested: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      include: RETURN_LIST_INCLUDE,
    });
    return res.json({ returns: returns.map(mapReturnListItem) });
  } catch (err) {
    return next(err);
  }
}

export async function resolveContestedReturn(req, res, next) {
  try {
    const ret = await prisma.returnRequest.findUnique({ where: { id: req.params.id } });
    if (!ret) {
      return res.status(404).json({ message: 'Demande de retour introuvable.' });
    }
    if (!ret.isContested) {
      return res.status(409).json({
        message: 'Ce retour n’est pas contesté.',
        code: 'RETURN_NOT_CONTESTED',
      });
    }

    const { decision } = req.body;
    const note = (req.body.note || '').trim() || null;
    const now = new Date();
    const nextStatus = decision === 'REJECT_RETURN' ? 'REJECTED' : ret.status;

    const changed = await prisma.$transaction(async (tx) => {
      const updated = await tx.returnRequest.updateMany({
        where: { id: ret.id, isContested: true },
        data: {
          isContested: false,
          contestResolvedAt: now,
          contestDecision: decision,
          contestNote: note,
          resolvedById: req.user.id,
          status: nextStatus,
        },
      });
      if (updated.count === 0) return false;

      const order = await tx.order.findUnique({ where: { id: ret.orderId }, select: { orderNumber: true } });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: ret.buyerId,
        entityType: 'RETURN_REQUEST',
        entityId: ret.id,
        action: 'RETURN_CONTEST_RESOLVED',
        reason: note,
        metadata: { decision, orderNumber: order?.orderNumber || null },
      });
      return true;
    });

    if (!changed) return conflict(res, 'Le retour a changé. Rechargez la page.');

    return res.json({
      message:
        decision === 'REJECT_RETURN'
          ? 'Contestation acceptée : la demande de retour est refusée.'
          : 'Contestation refusée : la demande de retour peut reprendre son cours.',
      returnRequest: await reloadReturn(ret.id),
    });
  } catch (err) {
    return next(err);
  }
}
