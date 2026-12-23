import { prisma } from '../config/prisma.js';
import { toTndString } from '../utils/currency.js';

export const CART_PRODUCT_INCLUDE = {
  images: { orderBy: { sortOrder: 'asc' }, take: 1 },
  variants: { orderBy: { sortOrder: 'asc' } },
  sport: { select: { id: true, slug: true, nameFr: true } },
  sellerProfile: {
    select: {
      id: true,
      shopName: true,
      shopSlug: true,
      city: true,
      logoUrl: true,
      sellerType: true,
      approvalStatus: true,
      user: { select: { status: true } },
    },
  },
};

export function toMillimes(value) {
  return Math.round(Number(value) * 1000);
}

export function fromMillimes(millimes) {
  return toTndString(millimes / 1000);
}

// Evaluate a cart line against current product/variant state and stock.
export function evaluateCartLine(item) {
  const product = item.product;
  const variant = item.variant;
  const issues = [];

  const sellerActive =
    product?.status === 'APPROVED' &&
    product?.sellerProfile?.approvalStatus === 'APPROVED' &&
    product?.sellerProfile?.user?.status === 'ACTIVE';

  if (!product || !sellerActive) {
    issues.push('Produit ou boutique indisponible.');
  }

  const activeVariants = (product?.variants || []).filter((v) => v.isActive !== false);
  if (activeVariants.length > 0 && !variant) {
    issues.push('Veuillez choisir une variante.');
  }
  if (variant && (variant.isActive === false || variant.productId !== product?.id)) {
    issues.push('Variante indisponible.');
  }

  const stock = variant ? variant.stock : product?.stock ?? 0;
  if (stock < item.quantity) {
    issues.push(
      stock <= 0
        ? 'Rupture de stock.'
        : `Stock insuffisant (${stock} disponible${stock > 1 ? 's' : ''}).`
    );
  }

  const unitPrice = variant
    ? variant.priceTnd !== null && variant.priceTnd !== undefined
      ? variant.priceTnd
      : product?.priceTnd
    : product?.priceTnd;
  const unitMillimes = toMillimes(unitPrice || 0);

  return {
    issues,
    available: issues.length === 0,
    stock,
    unitPriceTnd: fromMillimes(unitMillimes),
    unitMillimes,
    lineTotalMillimes: unitMillimes * item.quantity,
    lineTotalTnd: fromMillimes(unitMillimes * item.quantity),
    productName: product?.name || '',
    variantName: variant?.name || null,
  };
}

export function serializeCartItem(item) {
  const evaluation = evaluateCartLine(item);
  const product = item.product;
  const variant = item.variant;
  return {
    id: item.id,
    productId: item.productId,
    variantId: item.variantId,
    quantity: item.quantity,
    available: evaluation.available,
    issues: evaluation.issues,
    stock: evaluation.stock,
    unitPriceTnd: evaluation.unitPriceTnd,
    lineTotalTnd: evaluation.lineTotalTnd,
    productName: product?.name || '',
    variantName: variant?.name || null,
    product: product
      ? {
          id: product.id,
          name: product.name,
          condition: product.condition,
          priceTnd: toTndString(product.priceTnd),
          image: product.images?.[0]?.url || null,
          sport: product.sport ? { id: product.sport.id, slug: product.sport.slug, nameFr: product.sport.nameFr } : null,
        }
      : null,
    variant: variant
      ? {
          id: variant.id,
          name: variant.name,
          priceTnd: variant.priceTnd !== null && variant.priceTnd !== undefined ? toTndString(variant.priceTnd) : null,
          stock: variant.stock,
        }
      : null,
    seller: product?.sellerProfile
      ? {
          id: product.sellerProfile.id,
          shopName: product.sellerProfile.shopName,
          shopSlug: product.sellerProfile.shopSlug,
          city: product.sellerProfile.city,
          sellerType: product.sellerProfile.sellerType,
        }
      : null,
  };
}

export async function getCartPayload(userId, client = prisma) {
  const items = await client.cartItem.findMany({
    where: { userId },
    orderBy: { createdAt: 'asc' },
    include: {
      product: { include: CART_PRODUCT_INCLUDE },
      variant: true,
    },
  });

  let subtotalMillimes = 0;
  let itemCount = 0;
  const sellerIds = new Set();
  const serialized = items.map((item) => {
    const row = serializeCartItem(item);
    subtotalMillimes += evaluateCartLine(item).lineTotalMillimes;
    itemCount += item.quantity;
    if (row.seller) sellerIds.add(row.seller.id);
    return row;
  });

  return {
    items: serialized,
    summary: {
      itemCount,
      lineCount: serialized.length,
      sellerCount: sellerIds.size,
      subtotalTnd: fromMillimes(subtotalMillimes),
      hasIssues: serialized.some((i) => !i.available),
    },
  };
}

export async function getCart(req, res, next) {
  try {
    return res.json(await getCartPayload(req.user.id));
  } catch (err) {
    return next(err);
  }
}

export async function addToCart(req, res, next) {
  try {
    const { productId, variantId, quantity } = req.body;

    const product = await prisma.product.findFirst({
      where: {
        id: productId,
        status: 'APPROVED',
        sellerProfile: { approvalStatus: 'APPROVED', user: { status: 'ACTIVE' } },
      },
      include: CART_PRODUCT_INCLUDE,
    });
    if (!product) {
      return res.status(404).json({ message: 'Produit introuvable ou indisponible.' });
    }

    const activeVariants = (product.variants || []).filter((v) => v.isActive !== false);
    let variant = null;
    if (activeVariants.length > 0) {
      if (!variantId) {
        return res.status(400).json({ message: 'Veuillez choisir une variante pour ce produit.' });
      }
      variant = activeVariants.find((v) => v.id === variantId);
      if (!variant) {
        return res.status(400).json({ message: 'Variante invalide pour ce produit.' });
      }
    } else if (variantId) {
      return res.status(400).json({ message: 'Ce produit n’a pas de variante.' });
    }

    const existing = await prisma.cartItem.findFirst({
      where: { userId: req.user.id, productId: product.id, variantId: variant ? variant.id : null },
    });
    const newQuantity = (existing?.quantity || 0) + quantity;
    const stock = variant ? variant.stock : product.stock;
    if (newQuantity > stock) {
      return res.status(409).json({
        message:
          stock <= 0
            ? 'Ce produit est en rupture de stock.'
            : `Stock insuffisant : ${stock} disponible${stock > 1 ? 's' : ''}.`,
        code: 'STOCK_INSUFFICIENT',
        availableStock: stock,
      });
    }

    if (existing) {
      await prisma.cartItem.update({
        where: { id: existing.id },
        data: { quantity: newQuantity },
      });
    } else {
      await prisma.cartItem.create({
        data: {
          userId: req.user.id,
          productId: product.id,
          variantId: variant ? variant.id : null,
          quantity,
        },
      });
    }

    const payload = await getCartPayload(req.user.id);
    return res.status(existing ? 200 : 201).json({ message: 'Article ajouté au panier.', ...payload });
  } catch (err) {
    return next(err);
  }
}

export async function updateCartItem(req, res, next) {
  try {
    const item = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      include: { product: { include: CART_PRODUCT_INCLUDE }, variant: true },
    });
    if (!item) {
      return res.status(404).json({ message: 'Article du panier introuvable.' });
    }

    const stock = item.variant ? item.variant.stock : item.product?.stock ?? 0;
    if (req.body.quantity > stock) {
      return res.status(409).json({
        message:
          stock <= 0
            ? 'Ce produit est en rupture de stock.'
            : `Stock insuffisant : ${stock} disponible${stock > 1 ? 's' : ''}.`,
        code: 'STOCK_INSUFFICIENT',
        availableStock: stock,
      });
    }

    await prisma.cartItem.update({
      where: { id: item.id },
      data: { quantity: req.body.quantity },
    });

    const payload = await getCartPayload(req.user.id);
    return res.json({ message: 'Panier mis à jour.', ...payload });
  } catch (err) {
    return next(err);
  }
}

export async function removeCartItem(req, res, next) {
  try {
    const item = await prisma.cartItem.findFirst({
      where: { id: req.params.id, userId: req.user.id },
      select: { id: true },
    });
    if (!item) {
      return res.status(404).json({ message: 'Article du panier introuvable.' });
    }
    await prisma.cartItem.delete({ where: { id: item.id } });
    const payload = await getCartPayload(req.user.id);
    return res.json({ message: 'Article retiré du panier.', ...payload });
  } catch (err) {
    return next(err);
  }
}

export async function clearCart(req, res, next) {
  try {
    await prisma.cartItem.deleteMany({ where: { userId: req.user.id } });
    return res.json({ message: 'Panier vidé.', ...(await getCartPayload(req.user.id)) });
  } catch (err) {
    return next(err);
  }
}
