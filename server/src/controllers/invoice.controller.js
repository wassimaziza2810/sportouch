import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { toTndString } from '../utils/currency.js';
import {
  INVOICE_STATUSES,
  INVOICE_TYPES,
  buildSubscriptionInvoiceData,
  computePlatformStats,
  parsePeriodKey,
} from '../utils/billingRules.js';

export function formatInvoice(inv) {
  if (!inv) return null;
  const hasRate = inv.commissionRatePct !== null && inv.commissionRatePct !== undefined;
  const hasPayout = inv.sellerPayoutTnd !== null && inv.sellerPayoutTnd !== undefined;
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    type: inv.type,
    status: inv.status,
    sellerProfileId: inv.sellerProfileId,
    shopName: inv.sellerProfile?.shopName || null,
    shopSlug: inv.sellerProfile?.shopSlug || null,
    orderId: inv.orderId || null,
    orderNumber: inv.order?.orderNumber || null,
    planId: inv.planId || null,
    planName: inv.plan?.nameFr || null,
    subtotalTnd: toTndString(inv.subtotalTnd),
    commissionRatePct: hasRate ? Number(inv.commissionRatePct).toFixed(2) : null,
    amountTnd: toTndString(inv.amountTnd),
    sellerPayoutTnd: hasPayout ? toTndString(inv.sellerPayoutTnd) : null,
    periodKey: inv.periodKey || null,
    periodStart: inv.periodStart || null,
    periodEnd: inv.periodEnd || null,
    issuedAt: inv.issuedAt,
    dueAt: inv.dueAt || null,
    cancelledAt: inv.cancelledAt || null,
    notes: inv.notes || null,
    createdAt: inv.createdAt,
  };
}

const INVOICE_INCLUDE = {
  order: { select: { id: true, orderNumber: true } },
  plan: { select: { id: true, nameFr: true } },
  sellerProfile: { select: { id: true, shopName: true, shopSlug: true } },
};

function summarizeInvoices(invoices) {
  let commissionMillimes = 0;
  let subscriptionMillimes = 0;
  for (const inv of invoices) {
    if (inv.status !== 'ISSUED') continue;
    const amount = Math.round(Number(inv.amountTnd) * 1000);
    if (inv.type === 'COMMISSION') commissionMillimes += amount;
    else if (inv.type === 'PLAN_SUBSCRIPTION') subscriptionMillimes += amount;
  }
  return {
    issuedCount: invoices.filter((i) => i.status === 'ISSUED').length,
    commissionTnd: toTndString(commissionMillimes / 1000),
    subscriptionTnd: toTndString(subscriptionMillimes / 1000),
    totalTnd: toTndString((commissionMillimes + subscriptionMillimes) / 1000),
  };
}

// ---------- Seller invoices (own shop only) ----------

export async function listSellerInvoices(req, res, next) {
  try {
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({ message: 'Profil vendeur introuvable.' });
    }
    const invoices = await prisma.invoice.findMany({
      where: { sellerProfileId: profile.id },
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      include: INVOICE_INCLUDE,
    });
    return res.json({
      invoices: invoices.map(formatInvoice),
      summary: summarizeInvoices(invoices),
    });
  } catch (err) {
    return next(err);
  }
}

// ---------- Admin invoices ----------

export async function listAdminInvoices(req, res, next) {
  try {
    const { type, status, sellerProfileId, orderId } = req.query;
    const where = {};
    if (type && INVOICE_TYPES.includes(type)) where.type = type;
    if (status && INVOICE_STATUSES.includes(status)) where.status = status;
    if (sellerProfileId && /^\d+$/.test(String(sellerProfileId))) {
      where.sellerProfileId = Number(sellerProfileId);
    }
    if (orderId && /^\d+$/.test(String(orderId))) {
      where.orderId = Number(orderId);
    }
    const invoices = await prisma.invoice.findMany({
      where,
      orderBy: [{ issuedAt: 'desc' }, { id: 'desc' }],
      include: INVOICE_INCLUDE,
    });
    return res.json({
      invoices: invoices.map(formatInvoice),
      summary: summarizeInvoices(invoices),
    });
  } catch (err) {
    return next(err);
  }
}

// Generate monthly plan subscription invoices for all APPROVED sellers with a paid plan.
// Idempotent: an existing invoice for the same seller and month is skipped.
export async function generateSubscriptionInvoices(req, res, next) {
  try {
    const periodKey = req.body.month;
    const bounds = parsePeriodKey(periodKey);
    if (!bounds) {
      return res.status(400).json({ message: 'Mois invalide (format AAAA-MM).' });
    }

    const sellers = await prisma.sellerProfile.findMany({
      where: { approvalStatus: 'APPROVED' },
      include: { plan: true },
      orderBy: { id: 'asc' },
    });

    const now = new Date();
    const created = [];
    let skippedExisting = 0;
    let skippedFree = 0;

    for (const seller of sellers) {
      const data = buildSubscriptionInvoiceData({
        sellerProfileId: seller.id,
        plan: seller.plan,
        periodKey: bounds.periodKey,
        issuedAt: now,
      });
      if (!data) {
        skippedFree += 1;
        continue;
      }
      const existing = await prisma.invoice.findUnique({
        where: {
          sellerProfileId_type_periodKey: {
            sellerProfileId: seller.id,
            type: 'PLAN_SUBSCRIPTION',
            periodKey: bounds.periodKey,
          },
        },
      });
      if (existing) {
        skippedExisting += 1;
        continue;
      }
      try {
        const inv = await prisma.$transaction(async (tx) => {
          const row = await tx.invoice.create({ data, include: INVOICE_INCLUDE });
          await recordActionLog(tx, {
            actorId: req.user.id,
            targetUserId: seller.userId,
            entityType: 'INVOICE',
            entityId: row.id,
            action: 'SUBSCRIPTION_INVOICE_CREATED',
            metadata: {
              invoiceNumber: row.invoiceNumber,
              sellerProfileId: seller.id,
              periodKey: bounds.periodKey,
              amountTnd: data.amountTnd,
            },
          });
          return row;
        });
        created.push(formatInvoice(inv));
      } catch (err) {
        // Unique race: treat as already existing
        if (err?.code === 'P2002') {
          skippedExisting += 1;
        } else {
          throw err;
        }
      }
    }

    return res.status(created.length > 0 ? 201 : 200).json({
      message:
        created.length > 0
          ? `${created.length} facture(s) d’abonnement créée(s) pour ${bounds.periodKey}.`
          : `Aucune nouvelle facture d’abonnement pour ${bounds.periodKey}.`,
      month: bounds.periodKey,
      createdCount: created.length,
      skippedExisting,
      skippedFree,
      invoices: created,
    });
  } catch (err) {
    return next(err);
  }
}

// ---------- Admin statistics ----------

export async function getAdminStatistics(_req, res, next) {
  try {
    const [orders, invoices, sellers, plans, flags] = await Promise.all([
      prisma.order.findMany({
        select: {
          status: true,
          paymentStatus: true,
          subtotalTnd: true,
          commissionAmountTnd: true,
          totalTnd: true,
          platformFeeChargedAt: true,
        },
      }),
      prisma.invoice.findMany({
        select: { type: true, status: true, amountTnd: true },
      }),
      prisma.sellerProfile.findMany({
        select: {
          approvalStatus: true,
          plan: {
            select: { code: true, nameFr: true, monthlyPriceTnd: true, commissionRatePct: true },
          },
        },
      }),
      prisma.plan.findMany({
        select: { id: true, code: true, nameFr: true, monthlyPriceTnd: true, commissionRatePct: true, maxActiveProducts: true },
        orderBy: { sortOrder: 'asc' },
      }),
      prisma.productFlag.findMany({ select: { status: true } }),
    ]);

    const stats = computePlatformStats({ orders, invoices, sellers, plans, flags });

    return res.json({
      stats: {
        ...stats,
        plans: plans.map((p) => ({
          id: p.id,
          code: p.code,
          nameFr: p.nameFr,
          monthlyPriceTnd: toTndString(p.monthlyPriceTnd),
          commissionRatePct: Number(p.commissionRatePct).toFixed(2),
          maxActiveProducts: p.maxActiveProducts,
        })),
      },
    });
  } catch (err) {
    return next(err);
  }
}
