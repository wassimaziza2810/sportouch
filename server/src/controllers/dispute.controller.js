import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { formatDispute } from '../services/afterSaleService.js';

const DISPUTE_LIST_INCLUDE = {
  order: {
    select: {
      id: true,
      orderNumber: true,
      status: true,
      paymentStatus: true,
      totalTnd: true,
      buyer: { select: { fullName: true, email: true } },
      sellerProfile: { select: { shopName: true, shopSlug: true } },
    },
  },
};

function mapDisputeListItem(dispute) {
  return {
    ...formatDispute(dispute),
    order: dispute.order
      ? {
          id: dispute.order.id,
          orderNumber: dispute.order.orderNumber,
          status: dispute.order.status,
          paymentStatus: dispute.order.paymentStatus,
          totalTnd: Number(dispute.order.totalTnd).toFixed(3),
          buyerName: dispute.order.buyer?.fullName || null,
          buyerEmail: dispute.order.buyer?.email || null,
          shopName: dispute.order.sellerProfile?.shopName || null,
        }
      : null,
  };
}

// Buyer opens a delivery dispute on a DELIVERED order. It blocks completion until admin decides.
export async function openDispute(req, res, next) {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.id, buyerId: req.user.id },
      include: { disputes: { where: { status: 'OPEN' } } },
    });
    if (!order) {
      return res.status(404).json({ message: 'Commande introuvable.' });
    }
    if (order.status !== 'DELIVERED') {
      return res.status(409).json({
        message: 'Un litige de livraison peut être ouvert uniquement pour une commande marquée livrée.',
        code: 'ORDER_NOT_DELIVERED',
      });
    }
    if (order.disputes.length > 0) {
      return res.status(409).json({
        message: 'Un litige est déjà en cours pour cette commande.',
        code: 'DISPUTE_ALREADY_OPEN',
      });
    }

    const photoUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const created = await prisma.$transaction(async (tx) => {
      const dispute = await tx.dispute.create({
        data: {
          orderId: order.id,
          buyerId: req.user.id,
          sellerProfileId: order.sellerProfileId,
          reason: req.body.reason,
          photoUrl,
        },
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'DISPUTE',
        entityId: dispute.id,
        action: 'DISPUTE_OPENED',
        reason: req.body.reason,
        metadata: { orderId: order.id, orderNumber: order.orderNumber, hasPhoto: !!photoUrl },
      });
      return dispute;
    });

    return res.status(201).json({
      message: 'Litige de livraison ouvert. La commande ne peut pas être terminée avant la décision d’un administrateur.',
      dispute: formatDispute(created),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listSellerDisputes(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({ message: 'Profil vendeur introuvable.' });
    }
    const disputes = await prisma.dispute.findMany({
      where: { sellerProfileId: profile.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: DISPUTE_LIST_INCLUDE,
    });
    return res.json({ disputes: disputes.map(mapDisputeListItem) });
  } catch (err) {
    return next(err);
  }
}

export async function listAdminDisputes(req, res, next) {
  try {
    const { status } = req.query;
    const where = {};
    if (status && ['OPEN', 'RESOLVED_BUYER', 'RESOLVED_SELLER'].includes(status)) {
      where.status = status;
    }
    const disputes = await prisma.dispute.findMany({
      where,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
      include: DISPUTE_LIST_INCLUDE,
    });
    return res.json({ disputes: disputes.map(mapDisputeListItem) });
  } catch (err) {
    return next(err);
  }
}

export async function resolveDispute(req, res, next) {
  try {
    const dispute = await prisma.dispute.findUnique({ where: { id: req.params.id } });
    if (!dispute) {
      return res.status(404).json({ message: 'Litige introuvable.' });
    }
    if (dispute.status !== 'OPEN') {
      return res.status(409).json({
        message: 'Ce litige est déjà résolu.',
        code: 'DISPUTE_NOT_OPEN',
      });
    }

    const { decision } = req.body;
    const nextStatus = decision === 'BUYER' ? 'RESOLVED_BUYER' : 'RESOLVED_SELLER';
    const note = (req.body.note || '').trim() || null;
    const now = new Date();

    const changed = await prisma.$transaction(async (tx) => {
      const updated = await tx.dispute.updateMany({
        where: { id: dispute.id, status: 'OPEN' },
        data: {
          status: nextStatus,
          resolvedAt: now,
          decisionNote: note,
          resolvedById: req.user.id,
        },
      });
      if (updated.count === 0) return false;

      const order = await tx.order.findUnique({ where: { id: dispute.orderId }, select: { orderNumber: true } });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: dispute.buyerId,
        entityType: 'DISPUTE',
        entityId: dispute.id,
        action: 'DISPUTE_RESOLVED',
        reason: note,
        metadata: { decision, orderNumber: order?.orderNumber || null },
      });
      return true;
    });

    if (!changed) {
      return res.status(409).json({ message: 'Le litige a changé. Rechargez la page.' });
    }

    const fresh = await prisma.dispute.findUnique({ where: { id: dispute.id } });
    return res.json({
      message:
        decision === 'BUYER'
          ? 'Litige résolu en faveur de l’acheteur.'
          : 'Litige résolu en faveur du vendeur.',
      dispute: formatDispute(fresh),
    });
  } catch (err) {
    return next(err);
  }
}
