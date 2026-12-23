import crypto from 'node:crypto';
import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { toMillimes, fromMillimes } from './cart.controller.js';
import { ORDER_INCLUDE_BUYER, formatOrder } from '../services/orderService.js';

class CheckoutError extends Error {
  constructor(status, message, code, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function generateOrderNumber() {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `SP-${ymd}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function stockMessage(productName, stock) {
  return stock <= 0
    ? `Rupture de stock pour « ${productName} ».`
    : `Stock insuffisant pour « ${productName} » (${stock} disponible${stock > 1 ? 's' : ''}).`;
}

export async function checkout(req, res, next) {
  try {
    const { paymentMethod, shipping } = req.body;

    const cartItems = await prisma.cartItem.findMany({
      where: { userId: req.user.id },
      orderBy: { createdAt: 'asc' },
      include: {
        product: {
          include: {
            variants: true,
            sellerProfile: {
              include: {
                plan: true,
                user: { select: { status: true } },
              },
            },
          },
        },
        variant: true,
      },
    });

    if (cartItems.length === 0) {
      return res.status(400).json({ message: 'Votre panier est vide.' });
    }

    // Pre-validate every line before touching stock
    for (const item of cartItems) {
      const product = item.product;
      if (!product) {
        throw new CheckoutError(409, 'Un article de votre panier n’est plus disponible.', 'PRODUCT_UNAVAILABLE');
      }
      if (
        product.status !== 'APPROVED' ||
        product.sellerProfile?.approvalStatus !== 'APPROVED' ||
        product.sellerProfile?.user?.status !== 'ACTIVE'
      ) {
        throw new CheckoutError(
          409,
          `Le produit « ${product.name} » n’est plus disponible.`,
          'PRODUCT_UNAVAILABLE',
          { productId: product.id }
        );
      }

      const activeVariants = (product.variants || []).filter((v) => v.isActive !== false);
      if (activeVariants.length > 0 && !item.variant) {
        throw new CheckoutError(400, `Choisissez une variante pour « ${product.name} ».`, 'VARIANT_REQUIRED', {
          productId: product.id,
        });
      }
      if (item.variant && (item.variant.isActive === false || item.variant.productId !== product.id)) {
        throw new CheckoutError(
          409,
          `La variante de « ${product.name} » n’est plus disponible.`,
          'VARIANT_UNAVAILABLE',
          { productId: product.id }
        );
      }

      const stock = item.variant ? item.variant.stock : product.stock;
      if (stock < item.quantity) {
        throw new CheckoutError(409, stockMessage(product.name, stock), 'STOCK_INSUFFICIENT', {
          productId: product.id,
          productName: product.name,
          availableStock: stock,
        });
      }
    }

    const groups = new Map();
    for (const item of cartItems) {
      const sellerId = item.product.sellerProfileId;
      if (!groups.has(sellerId)) groups.set(sellerId, []);
      groups.get(sellerId).push(item);
    }

    const createdOrders = await prisma.$transaction(
      async (tx) => {
        // Atomic stock reservation with conditional updates (prevents overselling)
        for (const item of cartItems) {
          if (item.variantId) {
            const dec = await tx.productVariant.updateMany({
              where: {
                id: item.variantId,
                productId: item.productId,
                isActive: true,
                stock: { gte: item.quantity },
              },
              data: { stock: { decrement: item.quantity } },
            });
            if (dec.count !== 1) {
              const current = await tx.productVariant.findUnique({ where: { id: item.variantId } });
              throw new CheckoutError(
                409,
                stockMessage(item.product.name, current?.stock ?? 0),
                'STOCK_INSUFFICIENT',
                { productId: item.productId, productName: item.product.name }
              );
            }
          } else {
            const dec = await tx.product.updateMany({
              where: {
                id: item.productId,
                status: 'APPROVED',
                stock: { gte: item.quantity },
              },
              data: { stock: { decrement: item.quantity } },
            });
            if (dec.count !== 1) {
              const current = await tx.product.findUnique({ where: { id: item.productId } });
              throw new CheckoutError(
                409,
                stockMessage(item.product.name, current?.stock ?? 0),
                'STOCK_INSUFFICIENT',
                { productId: item.productId, productName: item.product.name }
              );
            }
          }
        }

        const results = [];
        for (const [sellerProfileId, group] of groups.entries()) {
          const seller = group[0].product.sellerProfile;
          const itemRows = [];
          let subtotalMillimes = 0;

          for (const item of group) {
            const unitMillimes = item.variant
              ? toMillimes(item.variant.priceTnd ?? item.product.priceTnd)
              : toMillimes(item.product.priceTnd);
            const lineMillimes = unitMillimes * item.quantity;
            subtotalMillimes += lineMillimes;
            itemRows.push({
              productId: item.productId,
              variantId: item.variantId || null,
              productName: item.product.name,
              variantName: item.variant?.name || null,
              unitPriceTnd: fromMillimes(unitMillimes),
              quantity: item.quantity,
              lineTotalTnd: fromMillimes(lineMillimes),
            });
          }

          // Commission snapshot from the seller plan at order time
          const commissionRatePct = Number(seller.plan?.commissionRatePct ?? 0);
          const commissionMillimes = Math.round((subtotalMillimes * commissionRatePct) / 100);
          const totalTnd = fromMillimes(subtotalMillimes);

          const order = await tx.order.create({
            data: {
              orderNumber: generateOrderNumber(),
              buyerId: req.user.id,
              sellerProfileId,
              status: 'PLACED',
              paymentMethod,
              paymentStatus: 'PENDING',
              subtotalTnd: totalTnd,
              commissionRatePct: commissionRatePct.toFixed(2),
              commissionAmountTnd: fromMillimes(commissionMillimes),
              totalTnd,
              shippingFullName: shipping.fullName,
              shippingPhone: shipping.phone,
              shippingAddressLine: shipping.addressLine,
              shippingCity: shipping.city,
              shippingPostalCode: shipping.postalCode || null,
              shippingNotes: shipping.notes || null,
              items: { create: itemRows },
              payments: {
                create: {
                  method: paymentMethod,
                  status: 'PENDING',
                  amountTnd: totalTnd,
                },
              },
            },
            include: ORDER_INCLUDE_BUYER,
          });

          await recordActionLog(tx, {
            actorId: req.user.id,
            targetUserId: req.user.id,
            entityType: 'ORDER',
            entityId: order.id,
            action: 'ORDER_CREATED',
            metadata: {
              orderNumber: order.orderNumber,
              sellerProfileId,
              totalTnd,
              paymentMethod,
            },
          });

          results.push(order);
        }

        await tx.cartItem.deleteMany({ where: { userId: req.user.id } });
        await tx.user.update({ where: { id: req.user.id }, data: { hasOrders: true } });

        return results;
      },
      { timeout: 15000 }
    );

    return res.status(201).json({
      message:
        paymentMethod === 'ONLINE_DEMO'
          ? 'Commande(s) créée(s). Le paiement en ligne (démo) est en attente.'
          : 'Commande(s) créée(s). Paiement à la livraison.',
      orders: createdOrders.map(formatOrder),
    });
  } catch (err) {
    if (err instanceof CheckoutError) {
      return res.status(err.status).json({
        message: err.message,
        code: err.code,
        ...(err.details ? { details: err.details } : {}),
      });
    }
    return next(err);
  }
}
