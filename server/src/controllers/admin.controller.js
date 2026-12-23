import { prisma } from '../config/prisma.js';
import { recordActionLog, sanitizeUser } from '../utils/audit.js';
import { toTndString } from '../utils/currency.js';

function mapPlan(plan) {
  return {
    ...plan,
    monthlyPriceTnd: toTndString(plan.monthlyPriceTnd),
    commissionRatePct: Number(plan.commissionRatePct).toFixed(2),
  };
}

function mapSeller(sp) {
  return {
    ...sp,
    plan: sp.plan ? mapPlan(sp.plan) : null,
    sports: (sp.sports || []).map((s) => s.sport || s),
    user: sp.user ? sanitizeUser(sp.user) : null,
  };
}

export async function getOverview(_req, res, next) {
  try {
    const [
      totalUsers,
      buyersCount,
      suspendedUsersCount,
      pendingSellers,
      approvedSellers,
      rejectedSellers,
      pendingAppeals,
      plansCount,
      holidaysCount,
      totalProducts,
      approvedProducts,
      pendingProducts,
      productAppeals,
      openFlags,
      totalOrders,
      placedOrders,
      openReturns,
      contestedReturns,
      openDisputes,
      totalReviews,
      totalInvoices,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { role: 'BUYER' } }),
      prisma.user.count({ where: { status: 'SUSPENDED' } }),
      prisma.sellerProfile.count({ where: { approvalStatus: 'PENDING' } }),
      prisma.sellerProfile.count({ where: { approvalStatus: 'APPROVED' } }),
      prisma.sellerProfile.count({ where: { approvalStatus: 'REJECTED' } }),
      prisma.sellerProfile.count({ where: { appealStatus: 'PENDING' } }),
      prisma.plan.count(),
      prisma.holiday.count(),
      prisma.product.count(),
      prisma.product.count({ where: { status: 'APPROVED' } }),
      prisma.product.count({ where: { status: 'PENDING' } }),
      prisma.product.count({ where: { appealStatus: 'PENDING' } }),
      prisma.productFlag.count({ where: { status: 'OPEN' } }),
      prisma.order.count(),
      prisma.order.count({ where: { status: 'PLACED' } }),
      prisma.returnRequest.count({ where: { status: { in: ['REQUESTED', 'SENT_BACK', 'RECEIVED'] } } }),
      prisma.returnRequest.count({ where: { isContested: true } }),
      prisma.dispute.count({ where: { status: 'OPEN' } }),
      prisma.review.count(),
      prisma.invoice.count(),
    ]);

    return res.json({
      stats: {
        totalUsers,
        buyersCount,
        suspendedUsersCount,
        pendingSellers,
        approvedSellers,
        rejectedSellers,
        pendingAppeals,
        plansCount,
        holidaysCount,
        totalProducts,
        approvedProducts,
        pendingProducts,
        productAppeals,
        openFlags,
        totalOrders,
        placedOrders,
        openReturns,
        contestedReturns,
        openDisputes,
        totalReviews,
        totalInvoices,
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function listSellers(req, res, next) {
  try {
    const { status, search } = req.query;
    const where = {};
    if (status && ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'].includes(status)) {
      where.approvalStatus = status;
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [
        { shopName: { contains: q } },
        { city: { contains: q } },
        { rneNumber: { contains: q } },
        { user: { fullName: { contains: q } } },
        { user: { email: { contains: q } } },
      ];
    }

    const sellers = await prisma.sellerProfile.findMany({
      where,
      orderBy: [{ approvalStatus: 'asc' }, { createdAt: 'desc' }],
      include: {
        user: true,
        plan: true,
        sports: { include: { sport: { select: { id: true, slug: true, nameFr: true } } } },
      },
    });

    return res.json({ sellers: sellers.map(mapSeller) });
  } catch (err) {
    return next(err);
  }
}

export async function approveSeller(req, res, next) {
  try {
    const sellerId = req.params.id;
    const reason = req.body.reason || 'Dossier vendeur validé.';

    const existing = await prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!existing) {
      return res.status(404).json({ message: 'Demande vendeur introuvable.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const sp = await tx.sellerProfile.update({
        where: { id: sellerId },
        data: {
          approvalStatus: 'APPROVED',
          rejectionReason: null,
          suspensionReason: null,
          approvedAt: new Date(),
          approvedById: req.user.id,
          appealStatus: existing.appealStatus === 'PENDING' ? 'ACCEPTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          user: true,
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true } } } },
        },
      });

      await tx.user.update({
        where: { id: existing.userId },
        data: { status: 'ACTIVE', suspendedReason: null, suspendedAt: null },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.userId,
        entityType: 'SELLER_PROFILE',
        entityId: sellerId,
        action: 'SELLER_APPROVED',
        reason,
      });

      return sp;
    });

    return res.json({
      message: 'Vendeur approuvé avec succès.',
      seller: mapSeller(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function rejectSeller(req, res, next) {
  try {
    const sellerId = req.params.id;
    const { reason } = req.body;

    const existing = await prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!existing) {
      return res.status(404).json({ message: 'Demande vendeur introuvable.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const sp = await tx.sellerProfile.update({
        where: { id: sellerId },
        data: {
          approvalStatus: 'REJECTED',
          rejectionReason: reason,
          appealStatus: existing.appealStatus === 'PENDING' ? 'REJECTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          user: true,
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.userId,
        entityType: 'SELLER_PROFILE',
        entityId: sellerId,
        action: 'SELLER_REJECTED',
        reason,
      });

      return sp;
    });

    return res.json({
      message: 'Demande vendeur refusée.',
      seller: mapSeller(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function suspendSeller(req, res, next) {
  try {
    const sellerId = req.params.id;
    const { reason } = req.body;

    const existing = await prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!existing) {
      return res.status(404).json({ message: 'Profil vendeur introuvable.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          status: 'SUSPENDED',
          suspendedReason: reason,
          suspendedAt: new Date(),
        },
      });

      const sp = await tx.sellerProfile.update({
        where: { id: sellerId },
        data: {
          approvalStatus: 'SUSPENDED',
          suspensionReason: reason,
        },
        include: {
          user: true,
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.userId,
        entityType: 'SELLER_PROFILE',
        entityId: sellerId,
        action: 'SELLER_SUSPENDED',
        reason,
      });

      return sp;
    });

    return res.json({
      message: 'Boutique et compte vendeur suspendus.',
      seller: mapSeller(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function unsuspendSeller(req, res, next) {
  try {
    const sellerId = req.params.id;
    const reason = req.body.reason || 'Suspension levée par un administrateur.';

    const existing = await prisma.sellerProfile.findUnique({ where: { id: sellerId } });
    if (!existing) {
      return res.status(404).json({ message: 'Profil vendeur introuvable.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: {
          status: 'ACTIVE',
          suspendedReason: null,
          suspendedAt: null,
        },
      });

      const sp = await tx.sellerProfile.update({
        where: { id: sellerId },
        data: {
          approvalStatus: 'APPROVED',
          suspensionReason: null,
          appealStatus: existing.appealStatus === 'PENDING' ? 'ACCEPTED' : existing.appealStatus,
          appealReviewedAt: existing.appealStatus === 'PENDING' ? new Date() : existing.appealReviewedAt,
        },
        include: {
          user: true,
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: existing.userId,
        entityType: 'SELLER_PROFILE',
        entityId: sellerId,
        action: 'SELLER_UNSUSPENDED',
        reason,
      });

      return sp;
    });

    return res.json({
      message: 'Suspension levée avec succès.',
      seller: mapSeller(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listUsers(req, res, next) {
  try {
    const { role, status, search } = req.query;
    const where = {};
    if (role && ['BUYER', 'SELLER_INDIVIDUAL', 'SELLER_BUSINESS', 'ADMIN'].includes(role)) {
      where.role = role;
    }
    if (status && ['ACTIVE', 'SUSPENDED'].includes(status)) {
      where.status = status;
    }
    if (search && String(search).trim()) {
      const q = String(search).trim();
      where.OR = [{ fullName: { contains: q } }, { email: { contains: q } }, { phone: { contains: q } }];
    }

    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      include: {
        sellerProfile: { select: { id: true, shopName: true, approvalStatus: true } },
      },
    });

    return res.json({ users: users.map(sanitizeUser) });
  } catch (err) {
    return next(err);
  }
}

export async function suspendUser(req, res, next) {
  try {
    const userId = req.params.id;
    const { reason } = req.body;

    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Vous ne pouvez pas suspendre votre propre compte.' });
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      include: { sellerProfile: true },
    });
    if (!target) {
      return res.status(404).json({ message: 'Utilisateur introuvable.' });
    }
    if (target.role === 'ADMIN') {
      return res.status(403).json({ message: 'Impossible de suspendre un compte administrateur.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: { status: 'SUSPENDED', suspendedReason: reason, suspendedAt: new Date() },
      });

      if (target.sellerProfile) {
        await tx.sellerProfile.update({
          where: { id: target.sellerProfile.id },
          data: { approvalStatus: 'SUSPENDED', suspensionReason: reason },
        });
      }

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: userId,
        entityType: 'USER',
        entityId: userId,
        action: 'USER_SUSPENDED',
        reason,
      });

      return u;
    });

    return res.json({ message: 'Compte suspendu.', user: sanitizeUser(updated) });
  } catch (err) {
    return next(err);
  }
}

export async function unsuspendUser(req, res, next) {
  try {
    const userId = req.params.id;
    const reason = req.body.reason || 'Compte réactivé.';

    const target = await prisma.user.findUnique({
      where: { id: userId },
      include: { sellerProfile: true },
    });
    if (!target) {
      return res.status(404).json({ message: 'Utilisateur introuvable.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const u = await tx.user.update({
        where: { id: userId },
        data: { status: 'ACTIVE', suspendedReason: null, suspendedAt: null },
      });

      if (target.sellerProfile && target.sellerProfile.approvalStatus === 'SUSPENDED') {
        await tx.sellerProfile.update({
          where: { id: target.sellerProfile.id },
          data: { approvalStatus: 'APPROVED', suspensionReason: null },
        });
      }

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: userId,
        entityType: 'USER',
        entityId: userId,
        action: 'USER_UNSUSPENDED',
        reason,
      });

      return u;
    });

    return res.json({ message: 'Compte réactivé.', user: sanitizeUser(updated) });
  } catch (err) {
    return next(err);
  }
}

export async function deleteUser(req, res, next) {
  try {
    const userId = req.params.id;

    if (userId === req.user.id) {
      return res.status(400).json({ message: 'Vous ne pouvez pas supprimer votre propre compte.' });
    }

    const target = await prisma.user.findUnique({ where: { id: userId } });
    if (!target) {
      return res.status(404).json({ message: 'Utilisateur introuvable.' });
    }
    if (target.role === 'ADMIN') {
      return res.status(403).json({ message: 'Impossible de supprimer un compte administrateur.' });
    }
    // Core business rule: never delete accounts that have orders
    if (target.hasOrders) {
      return res.status(409).json({
        message: 'Impossible de supprimer un compte ayant des commandes. Veuillez le suspendre à la place.',
        code: 'CANNOT_DELETE_WITH_ORDERS',
      });
    }
    // Keep financial history: an account with invoices cannot be hard-deleted
    const sellerProfile = await prisma.sellerProfile.findUnique({ where: { userId: target.id } });
    if (sellerProfile) {
      const invoiceCount = await prisma.invoice.count({ where: { sellerProfileId: sellerProfile.id } });
      if (invoiceCount > 0) {
        return res.status(409).json({
          message: 'Impossible de supprimer un compte ayant des factures. Veuillez le suspendre à la place.',
          code: 'CANNOT_DELETE_WITH_INVOICES',
        });
      }
    }

    await prisma.$transaction(async (tx) => {
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: null,
        entityType: 'USER',
        entityId: userId,
        action: 'USER_DELETED',
        metadata: { email: target.email, role: target.role },
      });
      await tx.user.delete({ where: { id: userId } });
    });

    return res.json({ message: 'Compte supprimé.' });
  } catch (err) {
    return next(err);
  }
}

export async function listPlans(_req, res, next) {
  try {
    const plans = await prisma.plan.findMany({ orderBy: { sortOrder: 'asc' } });
    return res.json({ plans: plans.map(mapPlan) });
  } catch (err) {
    return next(err);
  }
}

export async function updatePlan(req, res, next) {
  try {
    const planId = req.params.id;
    const { nameFr, descriptionFr, monthlyPriceTnd, maxActiveProducts, commissionRatePct } = req.body;

    const data = {};
    if (nameFr !== undefined) data.nameFr = nameFr;
    if (descriptionFr !== undefined) data.descriptionFr = descriptionFr;
    if (monthlyPriceTnd !== undefined) data.monthlyPriceTnd = toTndString(monthlyPriceTnd);
    if (maxActiveProducts !== undefined) data.maxActiveProducts = maxActiveProducts;
    if (commissionRatePct !== undefined) data.commissionRatePct = Number(commissionRatePct).toFixed(2);

    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.plan.update({ where: { id: planId }, data });
      await recordActionLog(tx, {
        actorId: req.user.id,
        entityType: 'PLAN',
        entityId: planId,
        action: 'PLAN_UPDATED',
        metadata: data,
      });
      return p;
    });

    return res.json({ message: 'Forfait mis à jour.', plan: mapPlan(updated) });
  } catch (err) {
    return next(err);
  }
}

export async function listHolidays(_req, res, next) {
  try {
    const holidays = await prisma.holiday.findMany({ orderBy: { date: 'asc' } });
    return res.json({
      holidays: holidays.map((h) => ({
        ...h,
        date: h.date.toISOString().slice(0, 10),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

export async function createHoliday(req, res, next) {
  try {
    const parsedDate = new Date(`${req.body.date}T00:00:00.000Z`);
    const created = await prisma.$transaction(async (tx) => {
      const h = await tx.holiday.create({
        data: {
          date: parsedDate,
          labelFr: req.body.labelFr,
          isRecurringYearly: req.body.isRecurringYearly,
        },
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        entityType: 'HOLIDAY',
        entityId: h.id,
        action: 'HOLIDAY_ADDED',
        metadata: { date: req.body.date, labelFr: req.body.labelFr },
      });
      return h;
    });

    return res.status(201).json({
      message: 'Jour férié ajouté.',
      holiday: { ...created, date: created.date.toISOString().slice(0, 10) },
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteHoliday(req, res, next) {
  try {
    const id = req.params.id;
    await prisma.$transaction(async (tx) => {
      const deleted = await tx.holiday.delete({ where: { id } });
      await recordActionLog(tx, {
        actorId: req.user.id,
        entityType: 'HOLIDAY',
        entityId: id,
        action: 'HOLIDAY_REMOVED',
        metadata: { date: deleted.date.toISOString().slice(0, 10), labelFr: deleted.labelFr },
      });
    });
    return res.json({ message: 'Jour férié supprimé.' });
  } catch (err) {
    return next(err);
  }
}

export async function listActionLogs(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit || 50), 1), 200);
    const logs = await prisma.actionLog.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        actor: { select: { id: true, fullName: true, email: true, role: true } },
        targetUser: { select: { id: true, fullName: true, email: true, role: true } },
      },
    });
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
}
