import { Router } from 'express';
import { prisma } from '../config/prisma.js';
import { queryProducts } from '../controllers/catalog.controller.js';

const router = Router();

// Public shop page: shop profile + its approved products (same filters as the catalog)
router.get('/:slug', async (req, res, next) => {
  try {
    const shop = await prisma.sellerProfile.findFirst({
      where: {
        shopSlug: req.params.slug,
        approvalStatus: 'APPROVED',
        user: { status: 'ACTIVE' },
      },
      select: {
        id: true,
        sellerType: true,
        shopName: true,
        shopSlug: true,
        logoUrl: true,
        slogan: true,
        description: true,
        city: true,
        createdAt: true,
        sports: {
          include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } },
        },
      },
    });

    if (!shop) {
      return res.status(404).json({ message: 'Boutique introuvable ou indisponible.' });
    }

    const result = await queryProducts(req.query, { sellerProfileId: shop.id });
    return res.json({
      shop: {
        ...shop,
        sports: shop.sports.map((s) => s.sport),
      },
      ...result,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
