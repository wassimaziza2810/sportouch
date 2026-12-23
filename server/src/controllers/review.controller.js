import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { formatPublicReview, formatReview, maskBuyerName } from '../services/afterSaleService.js';

// Verified-buyer review: only the buyer of a COMPLETED, non-refunded order can review a purchased item once.
export async function createReview(req, res, next) {
  try {
    const { orderItemId, rating, comment } = req.body;

    const orderItem = await prisma.orderItem.findUnique({
      where: { id: orderItemId },
      include: { order: true, review: true },
    });
    if (!orderItem || orderItem.order.buyerId !== req.user.id) {
      return res.status(404).json({ message: 'Article de commande introuvable.' });
    }
    if (orderItem.order.status !== 'COMPLETED') {
      return res.status(409).json({
        message: 'Vous pourrez laisser un avis après réception confirmée de la commande.',
        code: 'ORDER_NOT_COMPLETED',
      });
    }
    if (orderItem.order.paymentStatus === 'REFUNDED') {
      return res.status(409).json({
        message: 'Un avis n’est pas possible pour une commande remboursée.',
        code: 'ORDER_REFUNDED',
      });
    }
    if (!orderItem.productId) {
      return res.status(409).json({
        message: 'Le produit n’est plus disponible pour un avis.',
        code: 'PRODUCT_UNAVAILABLE',
      });
    }
    if (orderItem.review) {
      return res.status(409).json({
        message: 'Vous avez déjà laissé un avis pour cet article.',
        code: 'ALREADY_REVIEWED',
      });
    }

    const cleanComment = (comment || '').trim() || null;
    const created = await prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          orderId: orderItem.orderId,
          orderItemId: orderItem.id,
          productId: orderItem.productId,
          buyerId: req.user.id,
          sellerProfileId: orderItem.order.sellerProfileId,
          rating,
          comment: cleanComment,
          isVerifiedBuyer: true,
        },
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'REVIEW',
        entityId: review.id,
        action: 'REVIEW_CREATED',
        metadata: {
          orderNumber: orderItem.order.orderNumber,
          productId: orderItem.productId,
          rating,
        },
      });
      return review;
    });

    return res.status(201).json({
      message: 'Avis publié. Merci pour votre retour.',
      review: formatReview(created),
    });
  } catch (err) {
    return next(err);
  }
}

export async function listMyReviews(req, res, next) {
  try {
    const reviews = await prisma.review.findMany({
      where: { buyerId: req.user.id },
      orderBy: { createdAt: 'desc' },
      include: { product: { select: { id: true, name: true } } },
    });
    return res.json({
      reviews: reviews.map((r) => ({
        ...formatReview(r),
        productName: r.product?.name || null,
        buyerName: maskBuyerName(req.user.fullName),
      })),
    });
  } catch (err) {
    return next(err);
  }
}

// Public product reviews: only verified-buyer reviews are shown, with masked buyer names.
export async function listProductReviews(req, res, next) {
  try {
    const productId = Number(req.params.id);
    const product = await prisma.product.findFirst({
      where: { id: productId, status: 'APPROVED' },
      select: { id: true },
    });
    if (!product) {
      return res.status(404).json({ message: 'Produit introuvable.' });
    }

    const reviews = await prisma.review.findMany({
      where: { productId, isVerifiedBuyer: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
      include: { buyer: { select: { fullName: true } } },
    });

    const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    for (const r of reviews) {
      sum += r.rating;
      if (distribution[r.rating] !== undefined) distribution[r.rating] += 1;
    }
    const count = reviews.length;

    return res.json({
      reviews: reviews.map(formatPublicReview),
      summary: {
        count,
        average: count ? Number((sum / count).toFixed(2)) : 0,
        distribution,
      },
    });
  } catch (err) {
    return next(err);
  }
}
