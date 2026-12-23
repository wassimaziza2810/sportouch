import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { toTndString } from '../utils/currency.js';

const router = Router();

router.get('/sports', async (_req, res, next) => {
  try {
    const sports = await prisma.sport.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true,
        slug: true,
        nameFr: true,
        icon: true,
        descriptionFr: true,
        filterSchema: true,
      },
    });
    return res.json({ sports });
  } catch (err) {
    return next(err);
  }
});

router.get('/plans', async (_req, res, next) => {
  try {
    const plans = await prisma.plan.findMany({
      where: { isActive: true },
      orderBy: { sortOrder: 'asc' },
    });
    return res.json({
      plans: plans.map((p) => ({
        id: p.id,
        code: p.code,
        nameFr: p.nameFr,
        descriptionFr: p.descriptionFr,
        monthlyPriceTnd: toTndString(p.monthlyPriceTnd),
        maxActiveProducts: p.maxActiveProducts,
        commissionRatePct: Number(p.commissionRatePct).toFixed(2),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/shops', async (_req, res, next) => {
  try {
    const shops = await prisma.sellerProfile.findMany({
      where: {
        approvalStatus: 'APPROVED',
        user: { status: 'ACTIVE' },
      },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        sellerType: true,
        shopName: true,
        shopSlug: true,
        logoUrl: true,
        slogan: true,
        description: true,
        city: true,
        sports: {
          include: {
            sport: { select: { id: true, slug: true, nameFr: true, icon: true } },
          },
        },
      },
    });

    return res.json({
      shops: shops.map((s) => ({
        ...s,
        sports: s.sports.map((x) => x.sport),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/holidays', async (_req, res, next) => {
  try {
    const holidays = await prisma.holiday.findMany({ orderBy: { date: 'asc' } });
    return res.json({
      holidays: holidays.map((h) => ({
        id: h.id,
        date: h.date.toISOString().slice(0, 10),
        labelFr: h.labelFr,
        isRecurringYearly: h.isRecurringYearly,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
