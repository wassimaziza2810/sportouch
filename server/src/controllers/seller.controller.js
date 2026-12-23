import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';

function formatSellerProfile(profile) {
  if (!profile) return null;
  return {
    ...profile,
    plan: profile.plan
      ? {
          ...profile.plan,
          monthlyPriceTnd: Number(profile.plan.monthlyPriceTnd).toFixed(3),
          commissionRatePct: Number(profile.plan.commissionRatePct).toFixed(2),
        }
      : null,
    sports: (profile.sports || []).map((s) => s.sport || s),
  };
}

export async function getMySellerProfile(req, res, next) {
  try {
    const profile = await prisma.sellerProfile.findUnique({
      where: { userId: req.user.id },
      include: {
        plan: true,
        sports: { include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } } },
      },
    });
    if (!profile) {
      return res.status(404).json({ message: 'Profil vendeur introuvable.' });
    }
    return res.json({ sellerProfile: formatSellerProfile(profile) });
  } catch (err) {
    return next(err);
  }
}

export async function updateMySellerProfile(req, res, next) {
  try {
    const existing = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
    if (!existing) {
      return res.status(404).json({ message: 'Profil vendeur introuvable.' });
    }

    const { slogan, description, city, sportIds } = req.body;
    const data = {};
    if (slogan !== undefined) data.slogan = slogan || null;
    if (description !== undefined) data.description = description;
    if (city !== undefined) data.city = city;
    if (req.file) data.logoUrl = `/uploads/${req.file.filename}`;

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.sellerProfile.update({
          where: { id: existing.id },
          data,
        });
      }

      if (sportIds !== undefined) {
        const validSports = await tx.sport.findMany({
          where: { id: { in: sportIds }, isActive: true },
          select: { id: true },
        });
        await tx.sellerSport.deleteMany({ where: { sellerProfileId: existing.id } });
        await tx.sellerSport.createMany({
          data: validSports.map((s) => ({ sellerProfileId: existing.id, sportId: s.id })),
        });
      }

      return tx.sellerProfile.findUnique({
        where: { id: existing.id },
        include: {
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } } },
        },
      });
    });

    return res.json({
      message: 'Profil vendeur mis à jour.',
      sellerProfile: formatSellerProfile(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function submitAppeal(req, res, next) {
  try {
    const profile = await prisma.sellerProfile.findUnique({ where: { userId: req.user.id } });
    if (!profile) {
      return res.status(404).json({ message: 'Profil vendeur introuvable.' });
    }

    if (!['REJECTED', 'SUSPENDED'].includes(profile.approvalStatus)) {
      return res.status(400).json({
        message: 'Un recours ne peut être déposé que pour une boutique refusée ou suspendue.',
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const sp = await tx.sellerProfile.update({
        where: { id: profile.id },
        data: {
          appealMessage: req.body.message,
          appealStatus: 'PENDING',
          appealSubmittedAt: new Date(),
        },
        include: {
          plan: true,
          sports: { include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } } },
        },
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'SELLER_PROFILE',
        entityId: profile.id,
        action: 'SELLER_APPEAL_SUBMITTED',
        reason: req.body.message,
      });

      return sp;
    });

    return res.json({
      message: 'Votre recours a bien été transmis à l’administration.',
      sellerProfile: formatSellerProfile(updated),
    });
  } catch (err) {
    return next(err);
  }
}

// Guarded by requireApprovedSeller — verifies role AND admin approval
export function getSellerWorkspace(req, res) {
  const profile = req.user.sellerProfile;
  const isIndividual = req.user.role === 'SELLER_INDIVIDUAL';
  return res.json({
    workspace: {
      sellerType: req.user.role,
      shopName: profile.shopName,
      shopSlug: profile.shopSlug,
      approvalStatus: profile.approvalStatus,
      allowedItemCondition: isIndividual ? 'USED_ONLY' : 'NEW_ONLY',
      allowedItemConditionFr: isIndividual ? 'Occasion uniquement' : 'Neuf uniquement',
      plan: {
        code: profile.plan.code,
        nameFr: profile.plan.nameFr,
        monthlyPriceTnd: Number(profile.plan.monthlyPriceTnd).toFixed(3),
        maxActiveProducts: profile.plan.maxActiveProducts,
        commissionRatePct: Number(profile.plan.commissionRatePct).toFixed(2),
      },
      // Phase 2: listings are managed from the seller space. Order management arrives in Phase 3.
      phaseNotice: 'Gestion des annonces disponible.',
    },
  });
}
