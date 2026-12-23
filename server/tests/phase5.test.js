import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcrypt';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { runOrderAutomations } from '../src/services/orderService.js';
import { updatePlanSchema } from '../src/validators/auth.validators.js';
import {
  calculateCommissionMillimes,
  calculateOrderSettlement,
  commissionInvoiceNumber,
  buildCommissionInvoiceData,
  parsePeriodKey,
  subscriptionInvoiceNumber,
  buildSubscriptionInvoiceData,
  computePlatformStats,
} from '../src/utils/billingRules.js';

// ---------------- Pure calculation tests ----------------

test('Phase 5 calculations: commission rounds to the nearest millime and payout = subtotal - commission', () => {
  // 71.000 TND at 5% = 3.550 TND
  assert.equal(calculateCommissionMillimes(71000, 5), 3550);
  // 15.500 TND at 3% = 0.465 TND
  assert.equal(calculateCommissionMillimes(15500, 3), 465);
  // 19.999 TND at 1.5% = 0.299985 TND -> 0.300 TND (300 millimes)
  assert.equal(calculateCommissionMillimes(19999, 1.5), 300);
  // Half-millime rounds up: 1.000 TND at 2.5% = 0.025 TND
  assert.equal(calculateCommissionMillimes(1000, 2.5), 25);
  // 33.333 TND at 5% = 1.66665 TND -> 1.667 TND
  assert.equal(calculateCommissionMillimes(33333, 5), 1667);
  assert.equal(calculateCommissionMillimes(71000, 0), 0);
  assert.equal(calculateCommissionMillimes(0, 5), 0);
  assert.throws(() => calculateCommissionMillimes(1000, 101));
  assert.throws(() => calculateCommissionMillimes(1000, -1));

  const settlement = calculateOrderSettlement({
    subtotalTnd: '71.000',
    commissionRatePct: '5.00',
    commissionAmountTnd: '3.550',
  });
  assert.equal(settlement.subtotalTnd, '71.000');
  assert.equal(settlement.commissionTnd, '3.550');
  assert.equal(settlement.payoutTnd, '67.450');
  assert.equal(settlement.computedCommissionMillimes, 3550);
  assert.equal(settlement.commissionMillimes, 3550);
  assert.equal(settlement.payoutMillimes, 67450);

  // Without a snapshot amount, the commission is computed from subtotal and rate
  const computed = calculateOrderSettlement({ subtotalTnd: '19.999', commissionRatePct: '1.50' });
  assert.equal(computed.commissionTnd, '0.300');
  assert.equal(computed.payoutTnd, '19.699');

  // Snapshot commission is honored, so an old order keeps its rate after a plan change
  const snapshot = calculateOrderSettlement({
    subtotalTnd: '60.000',
    commissionRatePct: '5.00',
    commissionAmountTnd: '3.000',
  });
  assert.equal(snapshot.commissionTnd, '3.000');
  assert.equal(snapshot.payoutTnd, '57.000');
});

test('Phase 5 calculations: commission invoice numbering and payload', () => {
  const issuedAt = new Date('2026-12-22T10:00:00.000Z');
  const order = {
    id: 42,
    orderNumber: 'SP-20261222-ABC123',
    sellerProfileId: 7,
    subtotalTnd: '71.000',
    commissionRatePct: '5.00',
    commissionAmountTnd: '3.550',
  };
  assert.equal(commissionInvoiceNumber(order, issuedAt), 'FAC-C-202612-000042');

  const data = buildCommissionInvoiceData(order, issuedAt);
  assert.equal(data.invoiceNumber, 'FAC-C-202612-000042');
  assert.equal(data.type, 'COMMISSION');
  assert.equal(data.status, 'ISSUED');
  assert.equal(data.sellerProfileId, 7);
  assert.equal(data.orderId, 42);
  assert.equal(data.subtotalTnd, '71.000');
  assert.equal(data.commissionRatePct, '5.00');
  assert.equal(data.amountTnd, '3.550');
  assert.equal(data.sellerPayoutTnd, '67.450');
  assert.equal(data.issuedAt, issuedAt);
  assert.match(data.notes, /SP-20261222-ABC123/);

  // Zero commission -> no invoice created
  assert.equal(
    buildCommissionInvoiceData({ ...order, subtotalTnd: '10.000', commissionRatePct: '0.00', commissionAmountTnd: '0.000' }, issuedAt),
    null
  );
});

test('Phase 5 calculations: billing month bounds, subscription invoices and free plans', () => {
  const bounds = parsePeriodKey('2026-12');
  assert.equal(bounds.periodKey, '2026-12');
  assert.equal(bounds.periodStart.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(bounds.periodEnd.toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(parsePeriodKey('2026-13'), null);
  assert.equal(parsePeriodKey('2026-00'), null);
  assert.equal(parsePeriodKey('12-2026'), null);
  assert.equal(parsePeriodKey(''), null);
  assert.equal(subscriptionInvoiceNumber(7, '2026-12'), 'FAC-A-202612-000007');

  const issuedAt = new Date('2026-12-22T10:00:00.000Z');
  const plan = { id: 2, nameFr: 'Argent', monthlyPriceTnd: '29.000' };
  const data = buildSubscriptionInvoiceData({ sellerProfileId: 7, plan, periodKey: '2026-12', issuedAt });
  assert.equal(data.invoiceNumber, 'FAC-A-202612-000007');
  assert.equal(data.type, 'PLAN_SUBSCRIPTION');
  assert.equal(data.status, 'ISSUED');
  assert.equal(data.amountTnd, '29.000');
  assert.equal(data.subtotalTnd, '29.000');
  assert.equal(data.periodKey, '2026-12');
  assert.equal(data.periodStart.toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(data.periodEnd.toISOString(), '2027-01-01T00:00:00.000Z');
  // Due 15 days after the end of the billing month
  assert.equal(data.dueAt.toISOString(), '2027-01-16T00:00:00.000Z');
  assert.equal(data.issuedAt, issuedAt);
  assert.equal(data.planId, 2);

  // Free plan -> no subscription invoice
  assert.equal(
    buildSubscriptionInvoiceData({
      sellerProfileId: 7,
      plan: { id: 1, nameFr: 'Basique', monthlyPriceTnd: '0.000' },
      periodKey: '2026-12',
      issuedAt,
    }),
    null
  );
  assert.throws(() => buildSubscriptionInvoiceData({ sellerProfileId: 7, plan, periodKey: 'bad' }));
});

test('Phase 5 calculations: platform statistics mix orders, fees, invoices, plans and flags', () => {
  const stats = computePlatformStats({
    orders: [
      // Paid completed order, fee charged: subtotal 100.000, commission 5.000
      { status: 'COMPLETED', paymentStatus: 'PAID', subtotalTnd: '100.000', commissionAmountTnd: '5.000', totalTnd: '100.000', platformFeeChargedAt: new Date() },
      // Paid delivered order, fee pending: subtotal 50.000, commission 1.500
      { status: 'DELIVERED', paymentStatus: 'PAID', subtotalTnd: '50.000', commissionAmountTnd: '1.500', totalTnd: '50.000', platformFeeChargedAt: null },
      // Paid placed order, not delivered yet: subtotal 20.000, commission 1.000 (not pending)
      { status: 'PLACED', paymentStatus: 'PAID', subtotalTnd: '20.000', commissionAmountTnd: '1.000', totalTnd: '20.000', platformFeeChargedAt: null },
      // Refunded order: counted in refunds only
      { status: 'COMPLETED', paymentStatus: 'REFUNDED', subtotalTnd: '30.000', commissionAmountTnd: '1.500', totalTnd: '30.000', platformFeeChargedAt: null },
      // Unpaid cancelled order
      { status: 'CANCELLED', paymentStatus: 'PENDING', subtotalTnd: '10.000', commissionAmountTnd: '0.500', totalTnd: '10.000', platformFeeChargedAt: null },
    ],
    invoices: [
      { type: 'COMMISSION', status: 'ISSUED', amountTnd: '5.000' },
      { type: 'PLAN_SUBSCRIPTION', status: 'ISSUED', amountTnd: '29.000' },
      { type: 'PLAN_SUBSCRIPTION', status: 'ISSUED', amountTnd: '79.000' },
      { type: 'COMMISSION', status: 'CANCELLED', amountTnd: '4.000' },
    ],
    sellers: [
      { approvalStatus: 'APPROVED', plan: { code: 'BASIC', nameFr: 'Basique', monthlyPriceTnd: '0.000', commissionRatePct: '5.00' } },
      { approvalStatus: 'APPROVED', plan: { code: 'GOLD', nameFr: 'Or', monthlyPriceTnd: '79.000', commissionRatePct: '1.50' } },
      { approvalStatus: 'APPROVED', plan: { code: 'GOLD', nameFr: 'Or', monthlyPriceTnd: '79.000', commissionRatePct: '1.50' } },
      { approvalStatus: 'PENDING', plan: { code: 'SILVER', nameFr: 'Argent', monthlyPriceTnd: '29.000', commissionRatePct: '3.00' } },
    ],
    plans: [{ id: 1 }, { id: 2 }, { id: 3 }],
    flags: [{ status: 'OPEN' }, { status: 'OPEN' }, { status: 'RESOLVED' }, { status: 'DISMISSED' }],
  });

  assert.equal(stats.ordersCount, 5);
  assert.equal(stats.paidOrdersCount, 3);
  assert.deepEqual(stats.ordersByStatus, { COMPLETED: 2, DELIVERED: 1, PLACED: 1, CANCELLED: 1 });
  // Gross paid sales = 100 + 50 + 20
  assert.equal(stats.grossSalesTnd, '170.000');
  assert.equal(stats.refundedTnd, '30.000');
  assert.equal(stats.collectedFeesTnd, '5.000');
  assert.equal(stats.pendingFeesTnd, '1.500');
  // Seller payout = 170.000 - (5.000 + 1.500 + 1.000)
  assert.equal(stats.sellerPayoutsTnd, '162.500');
  assert.deepEqual(stats.invoices, {
    issuedCount: 3,
    cancelledCount: 1,
    commissionTnd: '5.000',
    subscriptionTnd: '108.000',
    totalTnd: '113.000',
  });
  assert.equal(stats.plansCount, 3);
  assert.equal(stats.approvedSellers, 3);
  assert.equal(stats.monthlySubscriptionRunRateTnd, '158.000');
  const basic = stats.sellersByPlan.find((p) => p.code === 'BASIC');
  const gold = stats.sellersByPlan.find((p) => p.code === 'GOLD');
  assert.equal(basic.count, 1);
  assert.equal(gold.count, 2);
  assert.equal(gold.monthlyPriceTnd, '79.000');
  assert.deepEqual(stats.flags, { open: 2, resolved: 1, dismissed: 1 });
});

test('Phase 5 validation: plan updates accept valid bounds and reject out-of-range values', () => {
  assert.equal(updatePlanSchema.safeParse({ commissionRatePct: 0 }).success, true);
  assert.equal(updatePlanSchema.safeParse({ commissionRatePct: 50 }).success, true);
  assert.equal(updatePlanSchema.safeParse({ commissionRatePct: 50.01 }).success, false);
  assert.equal(updatePlanSchema.safeParse({ commissionRatePct: -0.5 }).success, false);
  assert.equal(updatePlanSchema.safeParse({ monthlyPriceTnd: 0 }).success, true);
  assert.equal(updatePlanSchema.safeParse({ monthlyPriceTnd: -0.001 }).success, false);
  assert.equal(updatePlanSchema.safeParse({ maxActiveProducts: 0 }).success, false);
  assert.equal(updatePlanSchema.safeParse({ maxActiveProducts: null }).success, true);
});

// ---------------- Integration tests (real Express app + MySQL fixtures) ----------------

let server;
let baseUrl;
let fixture;
let cookies = {};

const shipping = {
  fullName: 'Acheteur Test P5',
  phone: '+216 20 123 456',
  addressLine: '18 Rue de la Facture, El Menzah',
  city: 'Tunis',
  postalCode: '1000',
  notes: 'Test phase 5',
};

async function api(path, { method = 'GET', cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  return { status: res.status, data };
}

async function login(email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  assert.equal(res.status, 200, `Login failed for ${email}: ${JSON.stringify(data)}`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}

async function placeOrder(cookie, productId, quantity = 1) {
  const add = await api('/api/buyer/cart', { method: 'POST', cookie, body: { productId, quantity } });
  assert.equal(add.status, 201, JSON.stringify(add.data));
  const checkout = await api('/api/buyer/checkout', { method: 'POST', cookie, body: { paymentMethod: 'COD', shipping } });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  return checkout.data.orders[0];
}

async function markPaidOrder(orderId, { status = 'COMPLETED', deliveredAt = new Date(), completedAt = new Date(), paymentStatus = 'PAID' } = {}) {
  const order = await prisma.order.update({
    where: { id: orderId },
    data: { status, deliveredAt, completedAt, paymentStatus },
  });
  if (paymentStatus === 'PAID') {
    const updated = await prisma.payment.updateMany({
      where: { orderId },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (updated.count === 0) {
      await prisma.payment.create({
        data: {
          orderId,
          method: 'COD',
          status: 'PAID',
          amountTnd: order.totalTnd,
          reference: `P5-COD-${orderId}`,
          paidAt: new Date(),
        },
      });
    }
  }
  return order;
}

before(async () => {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const passwordHash = await bcrypt.hash('TestPass123!', 4);

  const planBasic = await prisma.plan.create({
    data: {
      code: `P5B${suffix}`.slice(0, 30),
      nameFr: 'Forfait test P5 Basique',
      descriptionFr: 'Forfait de test automatisé pour la phase 5 (basique).',
      monthlyPriceTnd: '0.000',
      maxActiveProducts: 50,
      commissionRatePct: '5.00',
      sortOrder: 98,
    },
  });
  const planSilver = await prisma.plan.create({
    data: {
      code: `P5S${suffix}`.slice(0, 30),
      nameFr: 'Forfait test P5 Argent',
      descriptionFr: 'Forfait de test automatisé pour la phase 5 (argent).',
      monthlyPriceTnd: '29.000',
      maxActiveProducts: 100,
      commissionRatePct: '3.00',
      sortOrder: 99,
    },
  });
  const sport = await prisma.sport.create({
    data: {
      slug: `p5-sport-${suffix}`.slice(0, 60),
      nameFr: 'Sport test P5',
      icon: 'goal',
      descriptionFr: 'Sport de test pour la phase 5.',
      filterSchema: null,
    },
  });

  const buyerA = await prisma.user.create({
    data: {
      email: `p5-buyer-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Amina P5 Alpha',
      phone: '+216 20 111 111',
      role: 'BUYER',
    },
  });
  const buyerB = await prisma.user.create({
    data: {
      email: `p5-buyer-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Bilel P5 Beta',
      phone: '+216 20 222 222',
      role: 'BUYER',
    },
  });
  const sellerAUser = await prisma.user.create({
    data: {
      email: `p5-seller-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur A P5',
      phone: '+216 20 333 333',
      role: 'SELLER_INDIVIDUAL',
    },
  });
  const sellerBUser = await prisma.user.create({
    data: {
      email: `p5-seller-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur B P5',
      phone: '+216 20 444 444',
      role: 'SELLER_INDIVIDUAL',
    },
  });
  const adminUser = await prisma.user.create({
    data: {
      email: `p5-admin-${suffix}@test.local`,
      passwordHash,
      fullName: 'Admin P5',
      phone: '+216 20 555 555',
      role: 'ADMIN',
    },
  });

  const sellerProfileA = await prisma.sellerProfile.create({
    data: {
      userId: sellerAUser.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: planBasic.id,
      approvalStatus: 'APPROVED',
      shopName: `P5 Shop A ${suffix}`,
      shopSlug: `p5-shop-a-${suffix}`,
      description: 'Boutique de test automatisé phase 5 (vendeur A).',
      city: 'Tunis',
      approvedAt: new Date(),
      sports: { create: [{ sportId: sport.id }] },
    },
  });
  const sellerProfileB = await prisma.sellerProfile.create({
    data: {
      userId: sellerBUser.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: planSilver.id,
      approvalStatus: 'APPROVED',
      shopName: `P5 Shop B ${suffix}`,
      shopSlug: `p5-shop-b-${suffix}`,
      description: 'Boutique de test automatisé phase 5 (vendeur B).',
      city: 'Sfax',
      approvedAt: new Date(),
      sports: { create: [{ sportId: sport.id }] },
    },
  });

  const productA1 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileA.id,
      sportId: sport.id,
      name: `P5 Produit A1 ${suffix}`,
      description: 'Produit de test A1 pour la phase 5.',
      condition: 'USED',
      priceTnd: '20.000',
      stock: 100,
      status: 'APPROVED',
      approvedAt: new Date(),
    },
  });

  fixture = {
    suffix,
    planBasic,
    planSilver,
    sport,
    buyerA,
    buyerB,
    sellerAUser,
    sellerBUser,
    adminUser,
    sellerProfileA,
    sellerProfileB,
    productA1,
  };

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  cookies = {
    buyerA: await login(buyerA.email, 'TestPass123!'),
    buyerB: await login(buyerB.email, 'TestPass123!'),
    sellerA: await login(sellerAUser.email, 'TestPass123!'),
    sellerB: await login(sellerBUser.email, 'TestPass123!'),
    admin: await login(adminUser.email, 'TestPass123!'),
  };
});

after(async () => {
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (!fixture) return;
    const userIds = [
      fixture.buyerA.id,
      fixture.buyerB.id,
      fixture.sellerAUser.id,
      fixture.sellerBUser.id,
      fixture.adminUser.id,
    ];
    const profileIds = [fixture.sellerProfileA.id, fixture.sellerProfileB.id];

    // Deleting orders cascades to items, payments, returns, disputes and reviews.
    await prisma.order.deleteMany({
      where: { OR: [{ buyerId: { in: userIds } }, { sellerProfileId: { in: profileIds } }] },
    });
    await prisma.invoice.deleteMany({ where: { sellerProfileId: { in: profileIds } } });
    await prisma.cartItem.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.actionLog.deleteMany({
      where: { OR: [{ actorId: { in: userIds } }, { targetUserId: { in: userIds } }] },
    });
    await prisma.product.deleteMany({ where: { sellerProfileId: { in: profileIds } } });
    await prisma.sellerProfile.deleteMany({ where: { id: { in: profileIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.plan.deleteMany({ where: { id: { in: [fixture.planBasic.id, fixture.planSilver.id] } } });
    await prisma.sport.delete({ where: { id: fixture.sport.id } });
  } finally {
    await prisma.$disconnect();
  }
});

let planOrderOld;
let planOrderNew;

test('Plans & orders: plan changes apply to new orders only, old order snapshots stay fixed', async () => {
  // Non-admin cannot edit plans
  const forbidden = await api(`/api/admin/plans/${fixture.planBasic.id}`, {
    method: 'PATCH',
    cookie: cookies.sellerA,
    body: { commissionRatePct: 10 },
  });
  assert.equal(forbidden.status, 403);

  // Old order before the plan change: 3 x 20.000 = 60.000 at 5% -> commission 3.000
  planOrderOld = await placeOrder(cookies.buyerA, fixture.productA1.id, 3);
  assert.equal(planOrderOld.subtotalTnd, '60.000');
  assert.equal(planOrderOld.commissionRatePct, '5.00');
  assert.equal(planOrderOld.commissionAmountTnd, '3.000');
  assert.equal(planOrderOld.totalTnd, '60.000');

  // Invalid plan values are rejected
  const badRate = await api(`/api/admin/plans/${fixture.planBasic.id}`, {
    method: 'PATCH',
    cookie: cookies.admin,
    body: { commissionRatePct: 60 },
  });
  assert.equal(badRate.status, 400);
  const badPrice = await api(`/api/admin/plans/${fixture.planBasic.id}`, {
    method: 'PATCH',
    cookie: cookies.admin,
    body: { monthlyPriceTnd: -5 },
  });
  assert.equal(badPrice.status, 400);

  // Admin changes the plan: commission 10%, monthly price 39.000 TND
  const patch = await api(`/api/admin/plans/${fixture.planBasic.id}`, {
    method: 'PATCH',
    cookie: cookies.admin,
    body: { commissionRatePct: 10, monthlyPriceTnd: 39 },
  });
  assert.equal(patch.status, 200, JSON.stringify(patch.data));
  assert.equal(patch.data.plan.commissionRatePct, '10.00');
  assert.equal(patch.data.plan.monthlyPriceTnd, '39.000');

  // Old order keeps its 5% snapshot
  const oldRow = await prisma.order.findUnique({ where: { id: planOrderOld.id } });
  assert.equal(Number(oldRow.commissionRatePct).toFixed(2), '5.00');
  assert.equal(Number(oldRow.commissionAmountTnd).toFixed(3), '0.00' === '0' ? '3.000' : '3.000');
  assert.equal(Number(oldRow.commissionAmountTnd).toFixed(3), '3.000');

  // New order uses the new 10% rate: 1 x 20.000 -> commission 2.000
  planOrderNew = await placeOrder(cookies.buyerA, fixture.productA1.id, 1);
  assert.equal(planOrderNew.subtotalTnd, '20.000');
  assert.equal(planOrderNew.commissionRatePct, '10.00');
  assert.equal(planOrderNew.commissionAmountTnd, '2.000');

  // Seller workspace reflects the updated plan
  const workspace = await api('/api/seller/workspace', { cookie: cookies.sellerA });
  assert.equal(workspace.status, 200);
  assert.equal(workspace.data.workspace.plan.commissionRatePct, '10.00');
  assert.equal(workspace.data.workspace.plan.monthlyPriceTnd, '39.000');

  // Plan update is audited
  const log = await prisma.actionLog.findFirst({
    where: { entityType: 'PLAN', entityId: String(fixture.planBasic.id), action: 'PLAN_UPDATED' },
    orderBy: { id: 'desc' },
  });
  assert.ok(log);
  assert.equal(log.actorId, fixture.adminUser.id);
});

test('Fees & invoices: platform fee automation issues one commission invoice using the order snapshot', async () => {
  const now = new Date();

  // Old order: completed + paid + delivered more than 10 working days ago -> fee eligible
  await markPaidOrder(planOrderOld.id, {
    status: 'COMPLETED',
    deliveredAt: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
    completedAt: new Date(now.getTime() - 19 * 24 * 60 * 60 * 1000),
  });
  // New order: completed today -> return window still open, no fee
  await markPaidOrder(planOrderNew.id, {
    status: 'COMPLETED',
    deliveredAt: new Date(now.getTime() - 60 * 60 * 1000),
    completedAt: now,
  });

  const oldBefore = await prisma.order.findUnique({ where: { id: planOrderOld.id } });
  assert.equal(oldBefore.platformFeeChargedAt, null);
  assert.equal(await prisma.invoice.count({ where: { orderId: planOrderOld.id } }), 0);

  const result = await runOrderAutomations(now);
  assert.ok(result.feesCharged >= 1);

  // Old order: fee charged and one commission invoice with the 5% snapshot (not the new 10% plan)
  const oldAfter = await prisma.order.findUnique({ where: { id: planOrderOld.id } });
  assert.ok(oldAfter.platformFeeChargedAt);
  const invoice = await prisma.invoice.findUnique({ where: { orderId: planOrderOld.id } });
  assert.ok(invoice);
  const monthKey = now.toISOString().slice(0, 7).replace('-', '');
  assert.equal(invoice.invoiceNumber, `FAC-C-${monthKey}-${String(planOrderOld.id).padStart(6, '0')}`);
  assert.equal(invoice.type, 'COMMISSION');
  assert.equal(invoice.status, 'ISSUED');
  assert.equal(invoice.sellerProfileId, fixture.sellerProfileA.id);
  assert.equal(Number(invoice.subtotalTnd).toFixed(3), '60.000');
  assert.equal(Number(invoice.commissionRatePct).toFixed(2), '5.00');
  assert.equal(Number(invoice.amountTnd).toFixed(3), '3.000');
  assert.equal(Number(invoice.sellerPayoutTnd).toFixed(3), '57.000');
  assert.equal(Number(invoice.subtotalTnd).toFixed(3) - Number(invoice.amountTnd).toFixed(3), 57);
  // Calculation check: commission = round(60.000 * 5 / 100)
  assert.equal(calculateOrderSettlement(oldAfter).commissionTnd, Number(invoice.amountTnd).toFixed(3));
  assert.match(invoice.notes, new RegExp(planOrderOld.orderNumber));

  // New order: window still open -> no fee, no invoice
  const newAfter = await prisma.order.findUnique({ where: { id: planOrderNew.id } });
  assert.equal(newAfter.platformFeeChargedAt, null);
  assert.equal(await prisma.invoice.count({ where: { orderId: planOrderNew.id } }), 0);

  // Idempotent: second automation run does not duplicate the invoice or re-charge
  const invoiceCountBefore = await prisma.invoice.count({ where: { orderId: planOrderOld.id } });
  await runOrderAutomations(now);
  assert.equal(await prisma.invoice.count({ where: { orderId: planOrderOld.id } }), invoiceCountBefore);
  assert.equal(invoiceCountBefore, 1);
  const logs = await prisma.actionLog.count({
    where: { entityType: 'ORDER', entityId: String(planOrderOld.id), action: 'PLATFORM_FEE_CHARGED' },
  });
  assert.equal(logs, 1);

  // Seller A sees its commission invoice with the summary; seller B has none of seller A's invoices
  const sellerAInvoices = await api('/api/seller/invoices', { cookie: cookies.sellerA });
  assert.equal(sellerAInvoices.status, 200);
  const listed = sellerAInvoices.data.invoices.find((i) => i.orderId === planOrderOld.id);
  assert.ok(listed);
  assert.equal(listed.amountTnd, '3.000');
  assert.equal(listed.sellerPayoutTnd, '57.000');
  assert.equal(listed.orderNumber, planOrderOld.orderNumber);
  assert.equal(sellerAInvoices.data.summary.commissionTnd, '3.000');
  assert.equal(sellerAInvoices.data.summary.totalTnd, '3.000');

  const sellerBInvoices = await api('/api/seller/invoices', { cookie: cookies.sellerB });
  assert.equal(sellerBInvoices.status, 200);
  assert.ok(!sellerBInvoices.data.invoices.some((i) => i.orderId === planOrderOld.id));

  // Buyer cannot read seller invoices or admin invoice list
  const buyerSellerInvoices = await api('/api/seller/invoices', { cookie: cookies.buyerA });
  assert.equal(buyerSellerInvoices.status, 403);
  const buyerAdminInvoices = await api('/api/admin/invoices', { cookie: cookies.buyerA });
  assert.equal(buyerAdminInvoices.status, 403);
});

test('Plans & invoices: monthly subscription invoices are calculated from plan prices and generation is idempotent', async () => {
  const month = '2026-12';

  // Non-admin and invalid month are rejected
  const forbidden = await api('/api/admin/invoices/generate-subscriptions', {
    method: 'POST',
    cookie: cookies.sellerB,
    body: { month },
  });
  assert.equal(forbidden.status, 403);
  const badMonth = await api('/api/admin/invoices/generate-subscriptions', {
    method: 'POST',
    cookie: cookies.admin,
    body: { month: '2026-13' },
  });
  assert.equal(badMonth.status, 400);
  const missingMonth = await api('/api/admin/invoices/generate-subscriptions', {
    method: 'POST',
    cookie: cookies.admin,
    body: {},
  });
  assert.equal(missingMonth.status, 400);

  const created = await api('/api/admin/invoices/generate-subscriptions', {
    method: 'POST',
    cookie: cookies.admin,
    body: { month },
  });
  assert.ok([200, 201].includes(created.status), JSON.stringify(created.data));
  assert.equal(created.data.month, month);
  assert.ok(created.data.createdCount >= 2);

  const invA = created.data.invoices.find((i) => i.sellerProfileId === fixture.sellerProfileA.id);
  const invB = created.data.invoices.find((i) => i.sellerProfileId === fixture.sellerProfileB.id);
  assert.ok(invA, 'seller A subscription invoice must be created');
  assert.ok(invB, 'seller B subscription invoice must be created');

  // Seller A plan was updated to 39.000 TND in the previous test; seller B stays at 29.000 TND
  assert.equal(invA.amountTnd, '39.000');
  assert.equal(invA.type, 'PLAN_SUBSCRIPTION');
  assert.equal(invA.status, 'ISSUED');
  assert.equal(invA.invoiceNumber, `FAC-A-202612-${String(fixture.sellerProfileA.id).padStart(6, '0')}`);
  assert.equal(invA.periodKey, '2026-12');
  assert.equal(new Date(invA.periodStart).toISOString(), '2026-12-01T00:00:00.000Z');
  assert.equal(new Date(invA.periodEnd).toISOString(), '2027-01-01T00:00:00.000Z');
  assert.equal(new Date(invA.dueAt).toISOString(), '2027-01-16T00:00:00.000Z');
  assert.equal(invB.amountTnd, '29.000');
  assert.equal(invB.invoiceNumber, `FAC-A-202612-${String(fixture.sellerProfileB.id).padStart(6, '0')}`);

  // Second call creates nothing new (idempotent)
  const second = await api('/api/admin/invoices/generate-subscriptions', {
    method: 'POST',
    cookie: cookies.admin,
    body: { month },
  });
  assert.equal(second.status, 200, JSON.stringify(second.data));
  assert.equal(second.data.createdCount, 0);
  assert.ok(second.data.skippedExisting >= 2);

  // Seller A summary and isolation; seller B summary only has its own subscription
  const sellerAInvoices = await api('/api/seller/invoices', { cookie: cookies.sellerA });
  assert.equal(sellerAInvoices.data.summary.subscriptionTnd, '39.000');
  assert.equal(sellerAInvoices.data.summary.commissionTnd, '3.000');
  assert.equal(sellerAInvoices.data.summary.totalTnd, '42.000');
  assert.ok(sellerAInvoices.data.invoices.every((i) => i.sellerProfileId === fixture.sellerProfileA.id));

  const sellerBInvoices = await api('/api/seller/invoices', { cookie: cookies.sellerB });
  assert.equal(sellerBInvoices.data.summary.subscriptionTnd, '29.000');
  assert.equal(sellerBInvoices.data.summary.commissionTnd, '0.000');
  assert.equal(sellerBInvoices.data.summary.totalTnd, '29.000');
  assert.ok(sellerBInvoices.data.invoices.every((i) => i.sellerProfileId === fixture.sellerProfileB.id));

  // Admin invoice filters
  const adminSubs = await api(`/api/admin/invoices?type=PLAN_SUBSCRIPTION&sellerProfileId=${fixture.sellerProfileA.id}`, {
    cookie: cookies.admin,
  });
  assert.equal(adminSubs.status, 200);
  assert.equal(adminSubs.data.invoices.length, 1);
  assert.equal(adminSubs.data.invoices[0].id, invA.id);
  assert.equal(adminSubs.data.summary.subscriptionTnd, '39.000');
  const adminCommissions = await api('/api/admin/invoices?type=COMMISSION', { cookie: cookies.admin });
  assert.equal(adminCommissions.status, 200);
  assert.ok(adminCommissions.data.invoices.every((i) => i.type === 'COMMISSION'));
  assert.ok(adminCommissions.data.invoices.some((i) => i.orderId === planOrderOld.id));

  // Accounts with invoices cannot be hard-deleted (keep financial history)
  const deleteSellerB = await api(`/api/admin/users/${fixture.sellerBUser.id}`, {
    method: 'DELETE',
    cookie: cookies.admin,
  });
  assert.equal(deleteSellerB.status, 409);
  assert.equal(deleteSellerB.data.code, 'CANNOT_DELETE_WITH_INVOICES');
  assert.ok(await prisma.user.findUnique({ where: { id: fixture.sellerBUser.id } }));

  // Clean up subscription invoices created for unrelated (seeded) approved sellers by this test
  const fixtureProfileIds = [fixture.sellerProfileA.id, fixture.sellerProfileB.id];
  const unrelatedIds = created.data.invoices
    .filter((i) => !fixtureProfileIds.includes(i.sellerProfileId))
    .map((i) => i.id);
  if (unrelatedIds.length > 0) {
    await prisma.invoice.deleteMany({ where: { id: { in: unrelatedIds } } });
  }
});

test('Flags & statistics: flags resolve/suspend correctly and admin statistics match database calculations', async () => {
  // Flag validations and ownership
  const unknown = await api('/api/products/99999999/flag', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Produit inexistant signalé pour le test' },
  });
  assert.equal(unknown.status, 404);
  const unauth = await api(`/api/products/${fixture.productA1.id}/flag`, {
    method: 'POST',
    body: { reason: 'Signalement sans authentification' },
  });
  assert.equal(unauth.status, 401);

  const flag1 = await api(`/api/products/${fixture.productA1.id}/flag`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Photos trompeuses sur cette annonce' },
  });
  assert.equal(flag1.status, 201, JSON.stringify(flag1.data));
  assert.equal(flag1.data.flag.status, 'OPEN');

  const duplicate = await api(`/api/products/${fixture.productA1.id}/flag`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Deuxième signalement du même acheteur' },
  });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.code, 'FLAG_ALREADY_OPEN');

  // Another user can flag the same product
  const flag2 = await api(`/api/products/${fixture.productA1.id}/flag`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: { reason: 'Description incomplète, doute sur l’état' },
  });
  assert.equal(flag2.status, 201, JSON.stringify(flag2.data));

  const openFlags = await api('/api/admin/flags?status=OPEN', { cookie: cookies.admin });
  assert.equal(openFlags.status, 200);
  assert.ok(openFlags.data.flags.some((f) => f.id === flag1.data.flag.id));
  assert.ok(openFlags.data.flags.some((f) => f.id === flag2.data.flag.id));

  // Non-admin cannot resolve flags
  const sellerResolve = await api(`/api/admin/flags/${flag1.data.flag.id}/resolve`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { status: 'DISMISSED' },
  });
  assert.equal(sellerResolve.status, 403);

  // Dismiss flag 2 first (dismissing does not suspend the product or touch other flags)
  const dismiss2 = await api(`/api/admin/flags/${flag2.data.flag.id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { status: 'DISMISSED', adminNote: 'Signalement non fondé après vérification' },
  });
  assert.equal(dismiss2.status, 200, JSON.stringify(dismiss2.data));
  const flag2Row = await prisma.productFlag.findUnique({ where: { id: flag2.data.flag.id } });
  assert.equal(flag2Row.status, 'DISMISSED');
  const productStillApproved = await prisma.product.findUnique({ where: { id: fixture.productA1.id } });
  assert.equal(productStillApproved.status, 'APPROVED');

  // Resolve flag 1 with product suspension (resolves all open flags of that product)
  const resolve1 = await api(`/api/admin/flags/${flag1.data.flag.id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { status: 'RESOLVED', adminNote: 'Annonce non conforme, suspension', suspendProduct: true },
  });
  assert.equal(resolve1.status, 200, JSON.stringify(resolve1.data));
  const productAfter = await prisma.product.findUnique({ where: { id: fixture.productA1.id } });
  assert.equal(productAfter.status, 'SUSPENDED');
  assert.equal(productAfter.suspensionReason, 'Annonce non conforme, suspension');
  const flag1Row = await prisma.productFlag.findUnique({ where: { id: flag1.data.flag.id } });
  assert.equal(flag1Row.status, 'RESOLVED');
  assert.equal(flag1Row.resolvedById, fixture.adminUser.id);

  // Resolving an already handled flag is blocked
  const resolve1Again = await api(`/api/admin/flags/${flag1.data.flag.id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { status: 'DISMISSED' },
  });
  assert.equal(resolve1Again.status, 409);

  // Admin statistics endpoint: non-admin blocked
  const forbiddenStats = await api('/api/admin/statistics', { cookie: cookies.buyerA });
  assert.equal(forbiddenStats.status, 403);

  const statsRes = await api('/api/admin/statistics', { cookie: cookies.admin });
  assert.equal(statsRes.status, 200, JSON.stringify(statsRes.data));
  const stats = statsRes.data.stats;

  // Recompute the same statistics directly from database rows with the pure function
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
    prisma.invoice.findMany({ select: { type: true, status: true, amountTnd: true } }),
    prisma.sellerProfile.findMany({
      select: {
        approvalStatus: true,
        plan: { select: { code: true, nameFr: true, monthlyPriceTnd: true, commissionRatePct: true } },
      },
    }),
    prisma.plan.findMany({ select: { id: true, code: true, nameFr: true, monthlyPriceTnd: true, commissionRatePct: true, maxActiveProducts: true } }),
    prisma.productFlag.findMany({ select: { status: true } }),
  ]);
  const expected = computePlatformStats({ orders, invoices, sellers, plans, flags });

  assert.equal(stats.ordersCount, expected.ordersCount);
  assert.equal(stats.paidOrdersCount, expected.paidOrdersCount);
  assert.deepEqual(stats.ordersByStatus, expected.ordersByStatus);
  assert.equal(stats.grossSalesTnd, expected.grossSalesTnd);
  assert.equal(stats.refundedTnd, expected.refundedTnd);
  assert.equal(stats.collectedFeesTnd, expected.collectedFeesTnd);
  assert.equal(stats.pendingFeesTnd, expected.pendingFeesTnd);
  assert.equal(stats.sellerPayoutsTnd, expected.sellerPayoutsTnd);
  assert.deepEqual(stats.invoices, expected.invoices);
  assert.deepEqual(stats.flags, expected.flags);
  assert.equal(stats.monthlySubscriptionRunRateTnd, expected.monthlySubscriptionRunRateTnd);
  assert.equal(stats.approvedSellers, expected.approvedSellers);
  assert.equal(stats.plansCount, expected.plansCount);
  assert.deepEqual(stats.sellersByPlan, expected.sellersByPlan);

  // Known values from our fixture orders
  // planOrderOld: paid completed, fee charged, subtotal 60.000, commission 3.000
  // planOrderNew: paid completed, window open, subtotal 20.000, commission 2.000
  assert.ok(Number(stats.grossSalesTnd) >= 80);
  assert.ok(Number(stats.collectedFeesTnd) >= 3);
  assert.ok(Number(stats.pendingFeesTnd) >= 2);
  assert.ok(Number(stats.invoices.commissionTnd) >= 3);
  assert.ok(Number(stats.invoices.subscriptionTnd) >= 68);
  assert.ok(stats.flags.resolved >= 1);
  assert.ok(stats.flags.dismissed >= 1);

  // Admin overview shows total invoices and health reports phase 5
  const overview = await api('/api/admin/overview', { cookie: cookies.admin });
  assert.equal(overview.status, 200);
  assert.equal(overview.data.stats.totalInvoices, invoices.length);
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.phase, 5);
});

test('Fees & invoices: refunding an order cancels its issued commission invoice', async () => {
  // planOrderOld has an ISSUED commission invoice. Simulate a received return whose refund deadline passed.
  const now = new Date();
  await prisma.returnRequest.create({
    data: {
      orderId: planOrderOld.id,
      buyerId: fixture.buyerA.id,
      sellerProfileId: fixture.sellerProfileA.id,
      status: 'RECEIVED',
      reason: 'Retour reçu avant la facturation',
      receivedAt: new Date(now.getTime() - 20 * 24 * 60 * 60 * 1000),
      refundDueAt: new Date(now.getTime() - 24 * 60 * 60 * 1000),
    },
  });

  const invoiceBefore = await prisma.invoice.findUnique({ where: { orderId: planOrderOld.id } });
  assert.equal(invoiceBefore.status, 'ISSUED');

  const result = await runOrderAutomations(now);
  assert.ok(result.autoRefunded >= 1);

  const orderAfter = await prisma.order.findUnique({ where: { id: planOrderOld.id } });
  assert.equal(orderAfter.paymentStatus, 'REFUNDED');
  const ret = await prisma.returnRequest.findUnique({ where: { orderId: planOrderOld.id } });
  assert.equal(ret.status, 'REFUNDED');
  const invoiceAfter = await prisma.invoice.findUnique({ where: { orderId: planOrderOld.id } });
  assert.equal(invoiceAfter.status, 'CANCELLED');
  assert.ok(invoiceAfter.cancelledAt);

  // Admin filters show it as cancelled and not as issued
  const cancelled = await api('/api/admin/invoices?status=CANCELLED', { cookie: cookies.admin });
  assert.equal(cancelled.status, 200);
  assert.ok(cancelled.data.invoices.some((i) => i.orderId === planOrderOld.id));
  const issued = await api('/api/admin/invoices?status=ISSUED', { cookie: cookies.admin });
  assert.ok(!issued.data.invoices.some((i) => i.orderId === planOrderOld.id));

  // Seller A summary excludes the cancelled commission invoice
  const sellerAInvoices = await api('/api/seller/invoices', { cookie: cookies.sellerA });
  assert.equal(sellerAInvoices.data.summary.commissionTnd, '0.000');
  assert.equal(sellerAInvoices.data.summary.subscriptionTnd, '39.000');
  assert.equal(sellerAInvoices.data.summary.totalTnd, '39.000');
  const cancelledForSeller = sellerAInvoices.data.invoices.find((i) => i.orderId === planOrderOld.id);
  assert.equal(cancelledForSeller.status, 'CANCELLED');
});
