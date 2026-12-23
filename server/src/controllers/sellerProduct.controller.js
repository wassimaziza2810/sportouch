import fs from 'node:fs';
import path from 'node:path';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { recordActionLog } from '../utils/audit.js';
import { toTndString } from '../utils/currency.js';
import {
  ACTIVE_LISTING_STATUSES,
  checkPlanLimit,
  expectedConditionForRole,
  isConditionAllowed,
  serializeProduct,
  validateProductAttributes,
} from '../utils/productRules.js';

const SELLER_PRODUCT_INCLUDE = {
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: { sortOrder: 'asc' } },
  sport: { select: { id: true, slug: true, nameFr: true, icon: true, filterSchema: true } },
};

function removeUploadedFile(url) {
  if (!url || !url.startsWith('/uploads/')) return;
  const filePath = path.join(env.uploadDir, path.basename(url));
  fs.promises.unlink(filePath).catch(() => {});
}

async function countActiveListings(sellerProfileId, client = prisma) {
  return client.product.count({
    where: {
      sellerProfileId,
      status: { in: ACTIVE_LISTING_STATUSES },
    },
  });
}

function buildVariantRows(variants = []) {
  return variants.map((v, index) => ({
    name: v.name,
    priceTnd: v.priceTnd !== undefined && v.priceTnd !== null ? toTndString(v.priceTnd) : null,
    stock: v.stock ?? 0,
    isActive: true,
    sortOrder: index,
  }));
}

function sellerSportIds(req) {
  return (req.user.sellerProfile?.sports || []).map((s) => s.sportId || s.sport?.id);
}

export async function listMyProducts(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const { status } = req.query;
    const where = { sellerProfileId: profile.id };
    if (status && ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED', 'ARCHIVED'].includes(status)) {
      where.status = status;
    }

    const [products, activeCount, countsByStatus] = await Promise.all([
      prisma.product.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        include: {
          ...SELLER_PRODUCT_INCLUDE,
          _count: { select: { flags: { where: { status: 'OPEN' } } } },
        },
      }),
      countActiveListings(profile.id),
      prisma.product.groupBy({
        by: ['status'],
        where: { sellerProfileId: profile.id },
        _count: { _all: true },
      }),
    ]);

    const statusCounts = {};
    for (const row of countsByStatus) {
      statusCounts[row.status] = row._count._all;
    }

    return res.json({
      products: products.map((p) => serializeProduct(p)),
      usage: {
        activeCount,
        maxActiveProducts: profile.plan?.maxActiveProducts ?? null,
        totalCount: Object.values(statusCounts).reduce((a, b) => a + b, 0),
        statusCounts,
      },
      rights: {
        sellerType: req.user.role,
        allowedCondition: expectedConditionForRole(req.user.role),
      },
    });
  } catch (err) {
    return next(err);
  }
}

export async function getMyProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const product = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
      include: {
        ...SELLER_PRODUCT_INCLUDE,
        flags: { orderBy: { createdAt: 'desc' } },
      },
    });
    if (!product) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    return res.json({ product: serializeProduct(product) });
  } catch (err) {
    return next(err);
  }
}

export async function createProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const files = Array.isArray(req.files) ? req.files : [];

    if (!isConditionAllowed(req.user.role, req.body.condition)) {
      return res.status(400).json({
        message:
          expectedConditionForRole(req.user.role) === 'USED'
            ? 'Un vendeur particulier ne peut publier que des articles d’occasion.'
            : 'Un vendeur professionnel ne peut publier que des produits neufs.',
        code: 'CONDITION_NOT_ALLOWED',
      });
    }

    if (files.length === 0) {
      return res.status(400).json({ message: 'Ajoutez au moins une photo (JPG, PNG ou WebP).' });
    }

    const sport = await prisma.sport.findFirst({ where: { id: req.body.sportId, isActive: true } });
    if (!sport) {
      return res.status(400).json({ message: 'Sport invalide.' });
    }
    if (!sellerSportIds(req).includes(sport.id)) {
      return res.status(400).json({ message: 'Ce sport ne fait pas partie des sports de votre boutique.' });
    }

    const { attributes, errors } = validateProductAttributes(sport, req.body.attributes);
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({
        message: 'Attributs du produit invalides pour ce sport.',
        errors,
      });
    }

    const activeCount = await countActiveListings(profile.id);
    const limit = checkPlanLimit(profile.plan, activeCount);
    if (!limit.allowed) {
      return res.status(409).json({ message: limit.message, code: 'PLAN_LIMIT_REACHED' });
    }

    const created = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerProfileId: profile.id,
          sportId: sport.id,
          name: req.body.name,
          description: req.body.description,
          condition: req.body.condition,
          priceTnd: toTndString(req.body.priceTnd),
          stock: req.body.stock,
          attributes,
          status: 'PENDING',
          images: {
            create: files.map((file, index) => ({
              url: `/uploads/${file.filename}`,
              sortOrder: index,
            })),
          },
          variants: {
            create: buildVariantRows(req.body.variants),
          },
        },
        include: SELLER_PRODUCT_INCLUDE,
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_SUBMITTED',
        metadata: { name: product.name, sportId: sport.id, condition: product.condition },
      });

      return product;
    });

    return res.status(201).json({
      message: 'Annonce créée. Elle est en attente de validation par un administrateur.',
      product: serializeProduct(created),
    });
  } catch (err) {
    return next(err);
  }
}

export async function updateProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
      include: { images: true, variants: true, sport: true },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status === 'ARCHIVED') {
      return res.status(409).json({
        message: 'Cette annonce est archivée. Restaurez-la avant de la modifier.',
        code: 'PRODUCT_ARCHIVED',
      });
    }
    if (existing.status === 'SUSPENDED') {
      return res.status(409).json({
        message: 'Cette annonce est suspendue. Déposez un recours pour demander sa réactivation.',
        code: 'PRODUCT_SUSPENDED',
      });
    }

    const files = Array.isArray(req.files) ? req.files : [];
    const body = req.body;
    const data = {};

    if (body.condition !== undefined) {
      if (!isConditionAllowed(req.user.role, body.condition)) {
        return res.status(400).json({
          message:
            expectedConditionForRole(req.user.role) === 'USED'
              ? 'Un vendeur particulier ne peut publier que des articles d’occasion.'
              : 'Un vendeur professionnel ne peut publier que des produits neufs.',
          code: 'CONDITION_NOT_ALLOWED',
        });
      }
      data.condition = body.condition;
    }

    let sport = existing.sport;
    if (body.sportId !== undefined && body.sportId !== existing.sportId) {
      sport = await prisma.sport.findFirst({ where: { id: body.sportId, isActive: true } });
      if (!sport) {
        return res.status(400).json({ message: 'Sport invalide.' });
      }
      if (!sellerSportIds(req).includes(sport.id)) {
        return res.status(400).json({ message: 'Ce sport ne fait pas partie des sports de votre boutique.' });
      }
      data.sportId = sport.id;
    }

    if (body.attributes !== undefined) {
      const { attributes, errors } = validateProductAttributes(sport, body.attributes);
      if (Object.keys(errors).length > 0) {
        return res.status(400).json({ message: 'Attributs du produit invalides pour ce sport.', errors });
      }
      data.attributes = attributes;
    }

    if (body.name !== undefined) data.name = body.name;
    if (body.description !== undefined) data.description = body.description;
    if (body.priceTnd !== undefined) data.priceTnd = toTndString(body.priceTnd);
    if (body.stock !== undefined) data.stock = body.stock;

    // Images: keep selected existing images, add new uploads
    const keptIds = body.keepImageIds !== undefined ? new Set(body.keepImageIds) : null;
    const keptImages = keptIds ? existing.images.filter((img) => keptIds.has(img.id)) : existing.images;
    const removedImages = existing.images.filter((img) => !keptImages.includes(img));
    const totalImages = keptImages.length + files.length;
    if (totalImages === 0) {
      return res.status(400).json({ message: 'Ajoutez au moins une photo (JPG, PNG ou WebP).' });
    }
    if (totalImages > 6) {
      return res.status(400).json({ message: '6 photos maximum par annonce.' });
    }

    // Editing any listing sends it back to moderation
    data.status = 'PENDING';
    data.rejectionReason = null;
    data.suspensionReason = null;
    data.appealStatus = 'NONE';

    const updated = await prisma.$transaction(async (tx) => {
      if (keptIds || files.length > 0) {
        await tx.productImage.deleteMany({ where: { productId: existing.id } });
        const imageRows = [
          ...keptImages.map((img, index) => ({ url: img.url, sortOrder: index })),
          ...files.map((file, index) => ({
            url: `/uploads/${file.filename}`,
            sortOrder: keptImages.length + index,
          })),
        ];
        await tx.productImage.createMany({
          data: imageRows.map((row) => ({ ...row, productId: existing.id })),
        });
      }

      if (body.variants !== undefined) {
        await tx.productVariant.deleteMany({ where: { productId: existing.id } });
        const rows = buildVariantRows(body.variants);
        if (rows.length > 0) {
          await tx.productVariant.createMany({
            data: rows.map((row) => ({ ...row, productId: existing.id })),
          });
        }
      }

      const product = await tx.product.update({
        where: { id: existing.id },
        data,
        include: SELLER_PRODUCT_INCLUDE,
      });

      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_UPDATED',
        metadata: { name: product.name },
      });

      return product;
    });

    removedImages.forEach((img) => removeUploadedFile(img.url));

    return res.json({
      message: 'Annonce mise à jour et envoyée à la validation.',
      product: serializeProduct(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function archiveProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status === 'ARCHIVED') {
      return res.status(400).json({ message: 'Cette annonce est déjà archivée.' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: existing.id },
        data: { status: 'ARCHIVED' },
        include: SELLER_PRODUCT_INCLUDE,
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_ARCHIVED',
      });
      return product;
    });

    return res.json({ message: 'Annonce archivée.', product: serializeProduct(updated) });
  } catch (err) {
    return next(err);
  }
}

export async function unarchiveProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (existing.status !== 'ARCHIVED') {
      return res.status(400).json({ message: 'Cette annonce n’est pas archivée.' });
    }

    const activeCount = await countActiveListings(profile.id);
    const limit = checkPlanLimit(profile.plan, activeCount);
    if (!limit.allowed) {
      return res.status(409).json({ message: limit.message, code: 'PLAN_LIMIT_REACHED' });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: existing.id },
        data: {
          status: 'PENDING',
          rejectionReason: null,
          suspensionReason: null,
          appealStatus: 'NONE',
        },
        include: SELLER_PRODUCT_INCLUDE,
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_RESUBMITTED',
      });
      return product;
    });

    return res.json({
      message: 'Annonce restaurée. Elle est en attente de validation.',
      product: serializeProduct(updated),
    });
  } catch (err) {
    return next(err);
  }
}

export async function deleteProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
      include: { images: true },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (['APPROVED', 'SUSPENDED'].includes(existing.status)) {
      return res.status(409).json({
        message: 'Archivez l’annonce avant de la supprimer.',
        code: 'ARCHIVE_FIRST',
      });
    }

    await prisma.$transaction(async (tx) => {
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: existing.id,
        action: 'PRODUCT_DELETED',
        metadata: { name: existing.name, status: existing.status },
      });
      await tx.product.delete({ where: { id: existing.id } });
    });

    existing.images.forEach((img) => removeUploadedFile(img.url));

    return res.json({ message: 'Annonce supprimée.' });
  } catch (err) {
    return next(err);
  }
}

export async function appealProduct(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    const existing = await prisma.product.findFirst({
      where: { id: req.params.id, sellerProfileId: profile.id },
    });
    if (!existing) {
      return res.status(404).json({ message: 'Annonce introuvable.' });
    }
    if (!['REJECTED', 'SUSPENDED'].includes(existing.status)) {
      return res.status(400).json({
        message: 'Un recours ne peut être déposé que pour une annonce refusée ou suspendue.',
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const product = await tx.product.update({
        where: { id: existing.id },
        data: {
          appealMessage: req.body.message,
          appealStatus: 'PENDING',
          appealSubmittedAt: new Date(),
        },
        include: SELLER_PRODUCT_INCLUDE,
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        targetUserId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_APPEAL_SUBMITTED',
        reason: req.body.message,
      });
      return product;
    });

    return res.json({
      message: 'Votre recours a bien été transmis à l’administration.',
      product: serializeProduct(updated),
    });
  } catch (err) {
    return next(err);
  }
}
