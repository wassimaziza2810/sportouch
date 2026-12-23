import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { serializeProduct } from '../utils/productRules.js';

const ADMIN_PRODUCT_INCLUDE = {
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: { sortOrder: 'asc' } },
  sport: { select: { id: true, slug: true, nameFr: true, icon: true } },
  sellerProfile: {
    include: {
      user: { select: { id: true, fullName: true, email: true, status: true } },
    },
  },
};

export async function listProductsAdmin(req, res, next) {
  try {
    const { status, search, flag } = req.query;
    const where = {};
    if (status && ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ARCHIVED'].includes(status)) {
      where.status = status;
    }
    if (flag === 'open') {
      where.flags = { some: { status: 'OPEN' } };
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { name: { contains: q } },
        { description: { contains: q } },
        { sellerProfile: { shopName: { contains: q } } },
      ];
    }

    const products = await prisma.product.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        ...ADMIN_PRODUCT_INCLUDE,
        _count: { select: { flags: { where: { status: 'OPEN' } } } },
      },
    });

    return res.json({ products: products.map((p) => serializeProduct(p, { includeSeller: true })) });
  } catch (err) {
    return next(err);
  }
}

async function loadProductWithSeller(productId) {
  return prisma.product.findUnique({
    where: { id: productId },
    include: { sellerProfile: { include: { user: { select: { id: true, status: true } } } } },
  });
}

function sellerNotActiveResponse(res) {
  return res.status(409).json({
    message: 'La boutique de ce vendeur n’est pas approuvée et active.',
    code: 'SELLER_NOT_ACTIVE',
  });
}

export async function approveProduct(req, res, next) {
  try {
    const productId = req.params.id;
    const reason = req.body.reason || 'Annonce conforme, validée.';

    const existing = await loadProductWithSeller(productId);
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (
      existing.sellerProfile.approvalStatus !== 'APPROVED' ||
      existing.sellerProfile.user.status !== 'ACTIVE'
    ) {
      return sellerNotActiveResponse(res);
    }
    if (existing.status === 'APPROVED') {
      return res.status(400).json({ message: 'Cette annonce est déjà approuvée.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          status: 'APPROVED',
          rejectionReason: null,
          suspensionReason: null,
          approvedAt: new Date(),
          approvedById: req.user.id,
          appealStatus: existing.appealStatus === 'PENDING' ? 'ACCEPTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          ...ADMIN_PRODUCT_INCLUDE,
          _count: { select: { flags: { where: { status: 'OPEN' } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.sellerProfile.user.id,
        entityType: 'PRODUCT',
        entityId: productId,
        action: 'PRODUCT_APPROVED',
        reason,
      });

      return product;
    });

    return res.json({ message: 'Annonce approuvée et publiée.', product: serializeProduct(updated, { includeSeller: true }) });
  } catch (err) {
    return next(err);
  }
}

export async function rejectProduct(req, res, next) {
  try {
    const productId = req.params.id;
    const { reason } = req.body;

    const existing = await loadProductWithSeller(productId);
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status === 'REJECTED') {
      return res.status(400).json({ message: 'Cette annonce est déjà refusée.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          status: 'REJECTED',
          rejectionReason: reason,
          appealStatus: existing.appealStatus === 'PENDING' ? 'REJECTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          ...ADMIN_PRODUCT_INCLUDE,
          _count: { select: { flags: { where: { status: 'OPEN' } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.sellerProfile.user.id,
        entityType: 'PRODUCT',
        entityId: productId,
        action: 'PRODUCT_REJECTED',
        reason,
      });

      return product;
    });

    return res.json({ message: 'Annonce refusée.', product: serializeProduct(updated, { includeSeller: true }) });
  } catch (err) {
    return next(err);
  }
}

export async function suspendProduct(req, res, next) {
  try {
    const productId = req.params.id;
    const { reason } = req.body;

    const existing = await loadProductWithSeller(productId);
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status === 'SUSPENDED') {
      return res.status(400).json({ message: 'Cette annonce est déjà suspendue.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          status: 'SUSPENDED',
          suspensionReason: reason,
        },
        include: {
          ...ADMIN_PRODUCT_INCLUDE,
          _count: { select: { flags: { where: { status: 'OPEN' } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.sellerProfile.user.id,
        entityType: 'PRODUCT',
        entityId: productId,
        action: 'PRODUCT_SUSPENDED',
        reason,
      });

      return product;
    });

    return res.json({ message: 'Annonce suspendue.', product: serializeProduct(updated, { includeSeller: true }) });
  } catch (err) {
    return next(err);
  }
}

export async function unsuspendProduct(req, res, next) {
  try {
    const productId = req.params.id;
    const reason = req.body.reason || 'Suspension levée par un administrateur.';

    const existing = await loadProductWithSeller(productId);
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status !== 'SUSPENDED') {
      return res.status(400).json({ message: 'Cette annonce n’est pas suspendue.' });
    }
    if (
      existing.sellerProfile.approvalStatus !== 'APPROVED' ||
      existing.sellerProfile.user.status !== 'ACTIVE'
    ) {
      return sellerNotActiveResponse(res);
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: productId },
        data: {
          status: 'APPROVED',
          suspensionReason: null,
          appealStatus: existing.appealStatus === 'PENDING' ? 'ACCEPTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          ...ADMIN_PRODUCT_INCLUDE,
          _count: { select: { flags: { where: { status: 'OPEN' } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.sellerProfile.user.id,
        entityType: 'PRODUCT',
        entityId: productId,
        action: 'PRODUCT_UNSUSPENDED',
        reason,
      });

      return product;
    });

    return res.json({ message: 'Suspension levée, annonce publiée.', product: serializeProduct(updated, { includeSeller: true }) });
  } catch (err) {
    return next(err);
  }
}

export async function listFlags(req, res, next) {
  try {
    const { status } = req.query;
    const where = {};
    if (status && ['OPEN', 'RESOLVED', 'DISMISSED'].includes(status)) {
      where.status = status;
    }

    const flags = await prisma.productFlag.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      include: {
        reporter: { select: { id: true, fullName: true, email: true, role: true } },
        product: {
          select: {
            id: true,
            name: true,
            status: true,
            priceTnd: true,
            description: true,
            images: { orderBy: { sortOrder: 'asc' }, take: 1 },
            sellerProfile: { select: { id: true, shopName: true, shopSlug: true } },
            sport: { select: { id: true, slug: true, nameFr: true } },
          },
        },
      },
    });

    return res.json({
      flags: flags.map((f) => ({
        ...f,
        product: f.product
          ? {
              ...f.product,
              priceTnd: Number(f.product.priceTnd).toFixed(3),
            }
          : null,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function resolveFlag(req, res, next) {
  try {
    const flagId = req.params.id;
    const { status, adminNote, suspendProduct: shouldSuspend } = req.body;

    const existing = await prisma.productFlag.findUnique({
      where: { id: flagId },
      include: {
        product: { select: { id: true, name: true, status: true } },
      },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Signalement introuvable.' });
    }
    if (existing.status !== 'OPEN') {
      return res.status(409).json({ message: 'Ce signalement a déjà été traité.' });
    }

    if (status === 'RESOLVED' && shouldSuspend && existing.product.status !== 'SUSPENDED') {
      const reason = (adminNote && adminNote.trim()) || existing.reason;
      await prisma.$transaction(async (tx) => {
        await tx.product.update({
          where: { id: existing.product.id },
          data: { status: 'SUSPENDED', suspensionReason: reason },
        });
        await tx.productFlag.updateMany({
          where: { productId: existing.product.id, status: 'OPEN' },
          data: {
            status: 'RESOLVED',
            adminNote: adminNote || 'Annonce suspendue suite au signalement.',
            resolvedById: req.user.id,
            resolvedAt: new Date(),
          },
        });
        await recordActionLog(tx, {
          actorId: req.user.id,
          entityType: 'PRODUCT',
          entityId: existing.product.id,
          action: 'PRODUCT_SUSPENDED',
          reason,
          metadata: { flagId, source: 'FLAG' },
        });
      });
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.productFlag.update({
          where: { id: flagId },
          data: {
            status,
            adminNote: adminNote || null,
            resolvedById: req.user.id,
            resolvedAt: new Date(),
          },
        });
        await recordActionLog(tx, {
          actorId: req.user.id,
          entityType: 'PRODUCT_FLAG',
          entityId: flagId,
          action: status === 'RESOLVED' ? 'FLAG_RESOLVED' : 'FLAG_DISMISSED',
          reason: adminNote || existing.reason,
          metadata: { productId: existing.product.id },
        });
      });
    }

    return res.json({
      message:
        status === 'RESOLVED' && shouldSuspend
          ? 'Signalement résolu et annonce suspendue.'
          : status === 'RESOLVED'
            ? 'Signalement marqué comme résolu.'
            : 'Signalement rejeté.',
    });
  } catch (err) {
    return next(err);
  }
}
