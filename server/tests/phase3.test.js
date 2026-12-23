import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import bcrypt from 'bcrypt';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { runOrderAutomations } from '../src/services/orderService.js';
import {
  canPerformOrderAction,
  addWorkingDays,
  buildHolidayIndex,
  getAutoCancelDeadline,
  shouldAutoCancel,
  shouldAutoComplete,
} from '../src/utils/orderRules.js';

// ---------------- Pure domain rule tests ----------------

test('Phase 3 rules: order transitions depend on actor role and current status', () => {
  // Seller actions
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'confirm', fromStatus: 'PLACED' }).ok, true);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'confirm', fromStatus: 'CONFIRMED' }).ok, false);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'ship', fromStatus: 'PLACED' }).ok, false);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'ship', fromStatus: 'CONFIRMED' }).ok, true);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'deliver', fromStatus: 'SHIPPED' }).ok, true);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'deliver', fromStatus: 'CONFIRMED' }).ok, false);

  // Reason required for refuse and cancel
  const refuse = canPerformOrderAction({ actorRole: 'SELLER', action: 'refuse', fromStatus: 'SHIPPED' });
  assert.equal(refuse.ok, true);
  assert.equal(refuse.reasonRequired, true);
  assert.equal(refuse.to, 'REFUSED');

  for (const status of ['PLACED', 'CONFIRMED']) {
    const buyerCancel = canPerformOrderAction({ actorRole: 'BUYER', action: 'cancel', fromStatus: status });
    assert.equal(buyerCancel.ok, true);
    assert.equal(buyerCancel.reasonRequired, true);
    assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'cancel', fromStatus: status }).ok, true);
  }
  assert.equal(canPerformOrderAction({ actorRole: 'BUYER', action: 'cancel', fromStatus: 'SHIPPED' }).ok, false);

  // Buyer can complete only after delivery
  assert.equal(canPerformOrderAction({ actorRole: 'BUYER', action: 'complete', fromStatus: 'DELIVERED' }).ok, true);
  assert.equal(canPerformOrderAction({ actorRole: 'BUYER', action: 'complete', fromStatus: 'SHIPPED' }).ok, false);

  // Role restrictions
  assert.equal(canPerformOrderAction({ actorRole: 'BUYER', action: 'confirm', fromStatus: 'PLACED' }).ok, false);
  assert.equal(canPerformOrderAction({ actorRole: 'SELLER', action: 'complete', fromStatus: 'DELIVERED' }).ok, false);
  assert.equal(canPerformOrderAction({ actorRole: 'ADMIN', action: 'cancel', fromStatus: 'PLACED' }).ok, false);

  // Finished statuses block any further transition
  const done = canPerformOrderAction({ actorRole: 'BUYER', action: 'cancel', fromStatus: 'COMPLETED' });
  assert.equal(done.ok, false);
  assert.equal(done.status, 409);
  assert.equal(done.code, 'INVALID_ORDER_TRANSITION');
});

test('Phase 3 rules: 48h auto-cancel deadline and 10 working days auto-complete (weekends + holidays)', () => {
  const created = new Date('2026-12-22T10:00:00.000Z');
  assert.equal(getAutoCancelDeadline(created).toISOString(), '2026-12-24T10:00:00.000Z');
  assert.equal(shouldAutoCancel({ status: 'PLACED', createdAt: created }, new Date('2026-12-24T09:59:59.000Z')), false);
  assert.equal(shouldAutoCancel({ status: 'PLACED', createdAt: created }, new Date('2026-12-24T10:00:00.000Z')), true);
  assert.equal(shouldAutoCancel({ status: 'CONFIRMED', createdAt: created }, new Date('2026-12-26T10:00:00.000Z')), false);

  // Monday 2026-12-21 + 5 working days, with Thursday 2026-12-24 as a holiday
  const start = new Date('2026-12-21T12:00:00.000Z');
  const holidayIndex = buildHolidayIndex([
    { date: new Date('2026-12-24T00:00:00.000Z'), isRecurringYearly: false },
  ]);
  // Tue 22 (1), Wed 23 (2), Thu 24 skipped, Fri 25 (3), Sat/Sun skipped, Mon 28 (4), Tue 29 (5)
  assert.equal(addWorkingDays(start, 5, holidayIndex).toISOString().slice(0, 10), '2026-12-29');
  // Without holiday: Tue 22 (1), Wed 23 (2), Thu 24 (3), Fri 25 (4), Mon 28 (5)
  assert.equal(addWorkingDays(start, 5).toISOString().slice(0, 10), '2026-12-28');

  const deliveredOld = { status: 'DELIVERED', deliveredAt: new Date('2026-12-01T00:00:00.000Z') };
  assert.equal(shouldAutoComplete(deliveredOld, new Date('2026-12-20T00:00:00.000Z'), holidayIndex), true);
  const deliveredRecent = { status: 'DELIVERED', deliveredAt: new Date('2026-12-20T00:00:00.000Z') };
  assert.equal(shouldAutoComplete(deliveredRecent, new Date('2026-12-21T00:00:00.000Z'), holidayIndex), false);
  assert.equal(shouldAutoComplete({ status: 'SHIPPED', deliveredAt: new Date('2026-12-01T00:00:00.000Z') }, new Date(), holidayIndex), false);
});

// ---------------- Integration tests (real Express app + MySQL fixtures) ----------------

let server;
let baseUrl;
let prismaReady = true;
let fixture;
let cookies = {};

const shipping = {
  fullName: 'Acheteur Test P3',
  phone: '+216 20 123 456',
  addressLine: '12 Rue du Sport, El Menzah',
  city: 'Tunis',
  postalCode: '1000',
  notes: 'Sonner à l’interphone',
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

async function addToCart(cookie, productId, quantity = 1, variantId = null) {
  return api('/api/buyer/cart', { method: 'POST', cookie, body: { productId, variantId, quantity } });
}

async function doCheckout(cookie, paymentMethod = 'COD') {
  return api('/api/buyer/checkout', { method: 'POST', cookie, body: { paymentMethod, shipping } });
}

async function getStock() {
  const [pA1, pA2variant1, pA2variant2, pB1] = await Promise.all([
    prisma.product.findUnique({ where: { id: fixture.productA1.id } }),
    prisma.productVariant.findUnique({ where: { id: fixture.productA2V1.id } }),
    prisma.productVariant.findUnique({ where: { id: fixture.productA2V2.id } }),
    prisma.product.findUnique({ where: { id: fixture.productB1.id } }),
  ]);
  return {
    A1: pA1.stock,
    A2V1: pA2variant1.stock,
    A2V2: pA2variant2.stock,
    B1: pB1.stock,
  };
}

async function setStock({ A1, A2V1, A2V2, B1 }) {
  if (A1 !== undefined) await prisma.product.update({ where: { id: fixture.productA1.id }, data: { stock: A1 } });
  if (A2V1 !== undefined) await prisma.productVariant.update({ where: { id: fixture.productA2V1.id }, data: { stock: A2V1 } });
  if (A2V2 !== undefined) await prisma.productVariant.update({ where: { id: fixture.productA2V2.id }, data: { stock: A2V2 } });
  if (B1 !== undefined) await prisma.product.update({ where: { id: fixture.productB1.id }, data: { stock: B1 } });
}

before(async () => {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const passwordHash = await bcrypt.hash('TestPass123!', 4);

  const plan = await prisma.plan.create({
    data: {
      code: `P3T${suffix}`.slice(0, 30),
      nameFr: 'Forfait test Phase 3',
      descriptionFr: 'Forfait de test automatisé pour la phase 3.',
      monthlyPriceTnd: '0.000',
      maxActiveProducts: 50,
      commissionRatePct: '5.00',
      sortOrder: 99,
    },
  });

  const sport = await prisma.sport.create({
    data: {
      slug: `p3-sport-${suffix}`.slice(0, 60),
      nameFr: 'Sport test P3',
      icon: 'goal',
      descriptionFr: 'Sport de test pour la phase 3.',
      filterSchema: null,
    },
  });

  const buyerA = await prisma.user.create({
    data: {
      email: `p3-buyer-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Acheteur A P3',
      phone: '+216 20 111 111',
      role: 'BUYER',
    },
  });
  const buyerB = await prisma.user.create({
    data: {
      email: `p3-buyer-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Acheteur B P3',
      phone: '+216 20 222 222',
      role: 'BUYER',
    },
  });
  const sellerAUser = await prisma.user.create({
    data: {
      email: `p3-seller-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur A P3',
      phone: '+216 20 333 333',
      role: 'SELLER_INDIVIDUAL',
    },
  });
  const sellerBUser = await prisma.user.create({
    data: {
      email: `p3-seller-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur B P3',
      phone: '+216 20 444 444',
      role: 'SELLER_INDIVIDUAL',
    },
  });

  const sellerProfileA = await prisma.sellerProfile.create({
    data: {
      userId: sellerAUser.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: plan.id,
      approvalStatus: 'APPROVED',
      shopName: `P3 Shop A ${suffix}`,
      shopSlug: `p3-shop-a-${suffix}`,
      description: 'Boutique de test automatisé phase 3 (vendeur A).',
      city: 'Tunis',
      approvedAt: new Date(),
      sports: { create: [{ sportId: sport.id }] },
    },
  });
  const sellerProfileB = await prisma.sellerProfile.create({
    data: {
      userId: sellerBUser.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: plan.id,
      approvalStatus: 'APPROVED',
      shopName: `P3 Shop B ${suffix}`,
      shopSlug: `p3-shop-b-${suffix}`,
      description: 'Boutique de test automatisé phase 3 (vendeur B).',
      city: 'Sfax',
      approvedAt: new Date(),
      sports: { create: [{ sportId: sport.id }] },
    },
  });

  const productA1 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileA.id,
      sportId: sport.id,
      name: `P3 Produit A1 ${suffix}`,
      description: 'Produit de test A1 sans variante pour la phase 3.',
      condition: 'USED',
      priceTnd: '20.000',
      stock: 5,
      status: 'APPROVED',
      approvedAt: new Date(),
    },
  });

  const productA2 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileA.id,
      sportId: sport.id,
      name: `P3 Produit A2 ${suffix}`,
      description: 'Produit de test A2 avec deux variantes pour la phase 3.',
      condition: 'USED',
      priceTnd: '15.500',
      stock: 0,
      status: 'APPROVED',
      approvedAt: new Date(),
      variants: {
        create: [
          { name: 'Variante V1', priceTnd: '15.500', stock: 4, sortOrder: 0 },
          { name: 'Variante V2', priceTnd: '18.000', stock: 1, sortOrder: 1 },
        ],
      },
    },
    include: { variants: { orderBy: { sortOrder: 'asc' } } },
  });

  const productB1 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileB.id,
      sportId: sport.id,
      name: `P3 Produit B1 ${suffix}`,
      description: 'Produit de test B1 sans variante pour la phase 3.',
      condition: 'USED',
      priceTnd: '10.000',
      stock: 3,
      status: 'APPROVED',
      approvedAt: new Date(),
    },
  });

  fixture = {
    suffix,
    plan,
    sport,
    buyerA,
    buyerB,
    sellerAUser,
    sellerBUser,
    sellerProfileA,
    sellerProfileB,
    productA1,
    productA2,
    productA2V1: productA2.variants[0],
    productA2V2: productA2.variants[1],
    productB1,
    emailBuyerA: buyerA.email,
    emailBuyerB: buyerB.email,
    emailSellerA: sellerAUser.email,
    emailSellerB: sellerBUser.email,
  };

  const app = createApp();
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;

  cookies = {
    buyerA: await login(fixture.emailBuyerA, 'TestPass123!'),
    buyerB: await login(fixture.emailBuyerB, 'TestPass123!'),
    sellerA: await login(fixture.emailSellerA, 'TestPass123!'),
    sellerB: await login(fixture.emailSellerB, 'TestPass123!'),
  };

  prismaReady = true;
});

after(async () => {
  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    if (!fixture) return;
    const userIds = [fixture.buyerA.id, fixture.buyerB.id, fixture.sellerAUser.id, fixture.sellerBUser.id];
    const profileIds = [fixture.sellerProfileA.id, fixture.sellerProfileB.id];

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
    await prisma.plan.delete({ where: { id: fixture.plan.id } });
    await prisma.sport.delete({ where: { id: fixture.sport.id } });
  } finally {
    await prisma.$disconnect();
  }
});

let orderSellerA1;
let orderSellerB1;
let concurrentWinnerOrder;

test('Cart: buyer cart handles lines, seller role is blocked, stock limit is checked on add', async () => {
  const sellerBlocked = await api('/api/buyer/cart', { cookie: cookies.sellerA });
  assert.equal(sellerBlocked.status, 403);

  const addA1 = await addToCart(cookies.buyerA, fixture.productA1.id, 2);
  assert.equal(addA1.status, 201, JSON.stringify(addA1.data));

  const variantMissing = await addToCart(cookies.buyerA, fixture.productA2.id, 1);
  assert.equal(variantMissing.status, 400);

  const addV1 = await addToCart(cookies.buyerA, fixture.productA2.id, 2, fixture.productA2V1.id);
  assert.equal(addV1.status, 201, JSON.stringify(addV1.data));

  const addB1 = await addToCart(cookies.buyerA, fixture.productB1.id, 1);
  assert.equal(addB1.status, 201, JSON.stringify(addB1.data));

  const cart = await api('/api/buyer/cart', { cookie: cookies.buyerA });
  assert.equal(cart.status, 200);
  assert.equal(cart.data.items.length, 3);
  assert.equal(cart.data.summary.itemCount, 5);
  assert.equal(cart.data.summary.sellerCount, 2);
  // 2*20.000 + 2*15.500 + 1*10.000 = 81.000
  assert.equal(cart.data.summary.subtotalTnd, '81.000');

  // Too much quantity is rejected against available stock
  const tooMany = await addToCart(cookies.buyerB, fixture.productA1.id, 6);
  assert.equal(tooMany.status, 409);
  assert.equal(tooMany.data.code, 'STOCK_INSUFFICIENT');

  // Update quantity above stock is rejected, valid update works
  const cartItemA1 = cart.data.items.find((i) => i.productId === fixture.productA1.id);
  const updateTooMuch = await api(`/api/buyer/cart/${cartItemA1.id}`, {
    method: 'PATCH',
    cookie: cookies.buyerA,
    body: { quantity: 99 },
  });
  assert.equal(updateTooMuch.status, 409);
  const updateOk = await api(`/api/buyer/cart/${cartItemA1.id}`, {
    method: 'PATCH',
    cookie: cookies.buyerA,
    body: { quantity: 2 },
  });
  assert.equal(updateOk.status, 200);
});

test('Checkout: splits cart into one order per seller, snapshots amounts and reserves stock', async () => {
  const before = await getStock();

  const result = await doCheckout(cookies.buyerA, 'COD');
  assert.equal(result.status, 201, JSON.stringify(result.data));
  assert.equal(result.data.orders.length, 2);

  orderSellerA1 = result.data.orders.find((o) => o.seller.id === fixture.sellerProfileA.id);
  orderSellerB1 = result.data.orders.find((o) => o.seller.id === fixture.sellerProfileB.id);
  assert.ok(orderSellerA1 && orderSellerB1);
  assert.notEqual(orderSellerA1.orderNumber, orderSellerB1.orderNumber);

  // Seller A order: 2*20.000 + 2*15.500 = 71.000, commission 5% = 3.550
  assert.equal(orderSellerA1.status, 'PLACED');
  assert.equal(orderSellerA1.paymentMethod, 'COD');
  assert.equal(orderSellerA1.paymentStatus, 'PENDING');
  assert.equal(orderSellerA1.subtotalTnd, '71.000');
  assert.equal(orderSellerA1.totalTnd, '71.000');
  assert.equal(orderSellerA1.commissionRatePct, '5.00');
  assert.equal(orderSellerA1.commissionAmountTnd, '3.550');
  assert.equal(orderSellerA1.items.length, 2);
  const a1Item = orderSellerA1.items.find((i) => i.productId === fixture.productA1.id);
  const a2Item = orderSellerA1.items.find((i) => i.productId === fixture.productA2.id);
  assert.equal(a1Item.unitPriceTnd, '20.000');
  assert.equal(a1Item.lineTotalTnd, '40.000');
  assert.equal(a2Item.variantName, 'Variante V1');
  assert.equal(a2Item.unitPriceTnd, '15.500');
  assert.equal(a2Item.lineTotalTnd, '31.000');
  assert.equal(orderSellerA1.shipping.addressLine, shipping.addressLine);
  assert.equal(orderSellerA1.shipping.city, 'Tunis');

  // Seller B order: 1*10.000
  assert.equal(orderSellerB1.subtotalTnd, '10.000');
  assert.equal(orderSellerB1.totalTnd, '10.000');
  assert.equal(orderSellerB1.commissionAmountTnd, '0.500');

  // Stock reserved exactly once
  const afterStock = await getStock();
  assert.equal(afterStock.A1, before.A1 - 2);
  assert.equal(afterStock.A2V1, before.A2V1 - 2);
  assert.equal(afterStock.B1, before.B1 - 1);

  // Cart emptied, buyer flagged as having orders
  const cart = await api('/api/buyer/cart', { cookie: cookies.buyerA });
  assert.equal(cart.data.items.length, 0);
  const buyerRow = await prisma.user.findUnique({ where: { id: fixture.buyerA.id } });
  assert.equal(buyerRow.hasOrders, true);
});

test('Stock: two concurrent checkouts cannot oversell the last unit', async () => {
  await setStock({ B1: 1 });

  const addA = await addToCart(cookies.buyerA, fixture.productB1.id, 1);
  const addB = await addToCart(cookies.buyerB, fixture.productB1.id, 1);
  assert.equal(addA.status, 201, JSON.stringify(addA.data));
  assert.equal(addB.status, 201, JSON.stringify(addB.data));

  const [resA, resB] = await Promise.all([
    doCheckout(cookies.buyerA, 'COD'),
    doCheckout(cookies.buyerB, 'COD'),
  ]);

  const statuses = [resA.status, resB.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], `Expected one success and one conflict, got ${resA.status}/${resB.status}`);

  const failure = resA.status === 409 ? resA : resB;
  assert.equal(failure.data.code, 'STOCK_INSUFFICIENT');

  const stock = await getStock();
  assert.equal(stock.B1, 0);

  const winner = resA.status === 201 ? resA : resB;
  concurrentWinnerOrder = winner.data.orders[0];
  assert.equal(concurrentWinnerOrder.items[0].quantity, 1);

  const ordersForB1 = await prisma.orderItem.count({
    where: { productId: fixture.productB1.id, order: { status: { not: 'CANCELLED' } } },
  });
  // Earlier orderSellerB1 + exactly one concurrent winner
  assert.equal(ordersForB1, 2);
});

test('Stock: checkout rolls back completely when stock is taken before commit', async () => {
  await setStock({ A1: 4 });
  const add = await addToCart(cookies.buyerB, fixture.productA1.id, 2);
  assert.equal(add.status, 201, JSON.stringify(add.data));

  // Simulate a concurrent stock change after the item was added to cart
  await prisma.product.update({ where: { id: fixture.productA1.id }, data: { stock: 1 } });

  const ordersBefore = await prisma.order.count();
  const failed = await doCheckout(cookies.buyerB, 'COD');
  assert.equal(failed.status, 409);
  assert.equal(failed.data.code, 'STOCK_INSUFFICIENT');

  const stock = await getStock();
  assert.equal(stock.A1, 1);
  assert.equal(await prisma.order.count(), ordersBefore);
  // Cart is preserved for the buyer to adjust
  const cart = await api('/api/buyer/cart', { cookie: cookies.buyerB });
  assert.ok(cart.data.items.some((i) => i.productId === fixture.productA1.id));

  // Clean buyerB cart for later tests
  await api('/api/buyer/cart', { method: 'DELETE', cookie: cookies.buyerB });
});

test('Ownership: buyers and sellers only access their own orders', async () => {
  // buyerB cannot read or cancel buyerA's order
  const buyerBRead = await api(`/api/buyer/orders/${orderSellerB1.id}`, { cookie: cookies.buyerB });
  assert.equal(buyerBRead.status, 404);
  const buyerBCancel = await api(`/api/buyer/orders/${orderSellerB1.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: { reason: 'Tentative de cancellation par un autre acheteur' },
  });
  assert.equal(buyerBCancel.status, 404);

  // buyerA sees the order, buyerB list does not contain it
  const buyerARead = await api(`/api/buyer/orders/${orderSellerB1.id}`, { cookie: cookies.buyerA });
  assert.equal(buyerARead.status, 200);
  const buyerBList = await api('/api/buyer/orders', { cookie: cookies.buyerB });
  assert.equal(buyerBList.status, 200);
  assert.ok(!buyerBList.data.orders.some((o) => o.id === orderSellerB1.id));

  // sellerA cannot read or act on sellerB's order
  const sellerARead = await api(`/api/seller/orders/${orderSellerB1.id}`, { cookie: cookies.sellerA });
  assert.equal(sellerARead.status, 404);
  const sellerAConfirm = await api(`/api/seller/orders/${orderSellerB1.id}/confirm`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(sellerAConfirm.status, 404);

  const sellerAList = await api('/api/seller/orders', { cookie: cookies.sellerA });
  assert.ok(!sellerAList.data.orders.some((o) => o.id === orderSellerB1.id));

  // Seller sellerB sees its own order
  const sellerBRead = await api(`/api/seller/orders/${orderSellerB1.id}`, { cookie: cookies.sellerB });
  assert.equal(sellerBRead.status, 200);
});

test('Status flow: seller confirm -> ship -> deliver -> buyer complete, COD paid on delivery', async () => {
  // Cannot ship before confirmation
  const shipTooEarly = await api(`/api/seller/orders/${orderSellerA1.id}/ship`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(shipTooEarly.status, 409);
  assert.equal(shipTooEarly.data.code, 'INVALID_ORDER_TRANSITION');

  // Seller confirms
  const confirm = await api(`/api/seller/orders/${orderSellerA1.id}/confirm`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(confirm.status, 200, JSON.stringify(confirm.data));
  assert.equal(confirm.data.order.status, 'CONFIRMED');
  assert.ok(confirm.data.order.confirmedAt);

  // Cannot confirm twice
  const confirmAgain = await api(`/api/seller/orders/${orderSellerA1.id}/confirm`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(confirmAgain.status, 409);

  // Buyer cannot complete before delivery
  const completeTooEarly = await api(`/api/buyer/orders/${orderSellerA1.id}/complete`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(completeTooEarly.status, 409);

  // Ship then deliver
  const ship = await api(`/api/seller/orders/${orderSellerA1.id}/ship`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(ship.status, 200);
  assert.equal(ship.data.order.status, 'SHIPPED');

  const deliver = await api(`/api/seller/orders/${orderSellerA1.id}/deliver`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(deliver.status, 200);
  assert.equal(deliver.data.order.status, 'DELIVERED');
  assert.ok(deliver.data.order.deliveredAt);
  assert.equal(deliver.data.order.paymentStatus, 'PAID');
  const paidPayments = deliver.data.order.payments.filter((p) => p.status === 'PAID');
  assert.equal(paidPayments.length, 1);
  assert.ok(paidPayments[0].paidAt);

  // Another buyer cannot complete the order
  const otherComplete = await api(`/api/buyer/orders/${orderSellerA1.id}/complete`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: {},
  });
  assert.equal(otherComplete.status, 404);

  // Buyer confirms receipt
  const complete = await api(`/api/buyer/orders/${orderSellerA1.id}/complete`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(complete.status, 200);
  assert.equal(complete.data.order.status, 'COMPLETED');
  assert.ok(complete.data.order.completedAt);

  // Completed order cannot be cancelled anymore
  const cancelCompleted = await api(`/api/buyer/orders/${orderSellerA1.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Annulation tardive après réception' },
  });
  assert.equal(cancelCompleted.status, 409);
});

test('Status flow: cancel requires a reason, restores stock; refused parcel restores stock only after return confirmation', async () => {
  await setStock({ A1: 5, A2V1: 4, A2V2: 2, B1: 3 });

  // Buyer cancel restores both base product and variant stock
  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  await addToCart(cookies.buyerA, fixture.productA2.id, 1, fixture.productA2V2.id);
  const created = await doCheckout(cookies.buyerA, 'COD');
  assert.equal(created.status, 201);
  const order = created.data.orders[0];
  let stock = await getStock();
  assert.equal(stock.A1, 4);
  assert.equal(stock.A2V2, 1);

  const noReason = await api(`/api/buyer/orders/${order.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: '' },
  });
  assert.equal(noReason.status, 400);

  const buyerCancel = await api(`/api/buyer/orders/${order.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Changement d’avis avant préparation' },
  });
  assert.equal(buyerCancel.status, 200, JSON.stringify(buyerCancel.data));
  assert.equal(buyerCancel.data.order.status, 'CANCELLED');
  assert.equal(buyerCancel.data.order.cancelledByRole, 'BUYER');
  assert.ok(buyerCancel.data.order.stockReleasedAt);
  stock = await getStock();
  assert.equal(stock.A1, 5);
  assert.equal(stock.A2V2, 2);

  const cancelAgain = await api(`/api/buyer/orders/${order.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Deuxième tentative d’annulation' },
  });
  assert.equal(cancelAgain.status, 409);

  // Seller cancel with reason restores stock
  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  const order2res = await doCheckout(cookies.buyerA, 'COD');
  const order2 = order2res.data.orders[0];
  assert.equal((await getStock()).A1, 4);

  const sellerCancelNoReason = await api(`/api/seller/orders/${order2.id}/cancel`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: '' },
  });
  assert.equal(sellerCancelNoReason.status, 400);

  const sellerCancel = await api(`/api/seller/orders/${order2.id}/cancel`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: 'Article finalement indisponible en stock' },
  });
  assert.equal(sellerCancel.status, 200);
  assert.equal(sellerCancel.data.order.status, 'CANCELLED');
  assert.equal(sellerCancel.data.order.cancelledByRole, 'SELLER_INDIVIDUAL');
  assert.equal((await getStock()).A1, 5);

  // Refused parcel flow: stock released only after seller confirms the return
  await setStock({ B1: 2 });
  await addToCart(cookies.buyerA, fixture.productB1.id, 1);
  const order3res = await doCheckout(cookies.buyerA, 'COD');
  const order3 = order3res.data.orders[0];
  assert.equal((await getStock()).B1, 1);

  assert.equal(
    (await api(`/api/seller/orders/${order3.id}/confirm`, { method: 'POST', cookie: cookies.sellerB, body: {} })).status,
    200
  );
  assert.equal(
    (await api(`/api/seller/orders/${order3.id}/ship`, { method: 'POST', cookie: cookies.sellerB, body: {} })).status,
    200
  );

  // Cannot cancel after shipping
  const cancelShipped = await api(`/api/buyer/orders/${order3.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Tentative d’annulation après expédition' },
  });
  assert.equal(cancelShipped.status, 409);

  // Wrong seller cannot refuse
  const wrongSellerRefuse = await api(`/api/seller/orders/${order3.id}/refuse`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: 'Mauvaise boutique pour cette commande' },
  });
  assert.equal(wrongSellerRefuse.status, 404);

  const refuseNoReason = await api(`/api/seller/orders/${order3.id}/refuse`, {
    method: 'POST',
    cookie: cookies.sellerB,
    body: { reason: '' },
  });
  assert.equal(refuseNoReason.status, 400);

  const refuse = await api(`/api/seller/orders/${order3.id}/refuse`, {
    method: 'POST',
    cookie: cookies.sellerB,
    body: { reason: 'Colis refusé par le client à la livraison' },
  });
  assert.equal(refuse.status, 200);
  assert.equal(refuse.data.order.status, 'REFUSED');
  assert.equal(refuse.data.order.stockReleasedAt, null);
  assert.equal((await getStock()).B1, 1, 'stock is still reserved until return is confirmed');

  const confirmReturn = await api(`/api/seller/orders/${order3.id}/confirm-return`, {
    method: 'POST',
    cookie: cookies.sellerB,
    body: {},
  });
  assert.equal(confirmReturn.status, 200);
  assert.ok(confirmReturn.data.order.stockReleasedAt);
  assert.equal((await getStock()).B1, 2);

  const confirmReturnAgain = await api(`/api/seller/orders/${order3.id}/confirm-return`, {
    method: 'POST',
    cookie: cookies.sellerB,
    body: {},
  });
  assert.equal(confirmReturnAgain.status, 409);
});

test('Payment demo: fail does not confirm order, success marks paid, paid cancel refunds', async () => {
  await setStock({ A1: 4 });

  // COD orders cannot be simulated
  const codSim = await api(`/api/buyer/orders/${orderSellerB1.id}/payment/simulate`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { outcome: 'SUCCESS' },
  });
  assert.equal(codSim.status, 400);

  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  const created = await doCheckout(cookies.buyerA, 'ONLINE_DEMO');
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const order = created.data.orders[0];
  assert.equal(order.status, 'PLACED');
  assert.equal(order.paymentMethod, 'ONLINE_DEMO');
  assert.equal(order.paymentStatus, 'PENDING');
  assert.equal((await getStock()).A1, 3);

  // Other buyer cannot simulate payment for this order
  const otherBuyer = await api(`/api/buyer/orders/${order.id}/payment/simulate`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: { outcome: 'SUCCESS' },
  });
  assert.equal(otherBuyer.status, 404);

  // Failed payment: order stays PLACED and is NOT confirmed
  const fail = await api(`/api/buyer/orders/${order.id}/payment/simulate`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { outcome: 'FAIL' },
  });
  assert.equal(fail.status, 200);
  assert.equal(fail.data.order.status, 'PLACED');
  assert.equal(fail.data.order.paymentStatus, 'FAILED');
  assert.ok(!fail.data.order.confirmedAt);
  assert.ok(fail.data.order.capabilities.canPayOnline);

  // Retry and succeed (fake card fields are ignored / absent)
  const success = await api(`/api/buyer/orders/${order.id}/payment/simulate`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { outcome: 'SUCCESS', cardNumber: 'should-be-ignored' },
  });
  assert.equal(success.status, 200);
  assert.equal(success.data.order.status, 'PLACED');
  assert.equal(success.data.order.paymentStatus, 'PAID');
  assert.ok(success.data.order.payments.some((p) => p.status === 'PAID' && p.paidAt));

  // Cannot pay twice
  const again = await api(`/api/buyer/orders/${order.id}/payment/simulate`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { outcome: 'SUCCESS' },
  });
  assert.equal(again.status, 409);

  // Seller ships/delivers flow still applies, but here buyer cancels while PLACED:
  // paid online -> refunded, stock restored
  const cancel = await api(`/api/buyer/orders/${order.id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Annulation après paiement en ligne démo' },
  });
  assert.equal(cancel.status, 200, JSON.stringify(cancel.data));
  assert.equal(cancel.data.order.status, 'CANCELLED');
  assert.equal(cancel.data.order.paymentStatus, 'REFUNDED');
  assert.ok(cancel.data.order.payments.some((p) => p.status === 'REFUNDED'));
  assert.equal((await getStock()).A1, 4);
});

test('Automations: stale PLACED orders auto-cancel with stock restore; old DELIVERED orders auto-complete', async () => {
  await setStock({ A1: 5 });

  // Stale PLACED order
  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  const staleRes = await doCheckout(cookies.buyerA, 'COD');
  const staleOrder = staleRes.data.orders[0];
  assert.equal((await getStock()).A1, 4);
  await prisma.order.update({
    where: { id: staleOrder.id },
    data: { createdAt: new Date(Date.now() - 49 * 60 * 60 * 1000) },
  });

  // Old DELIVERED order + recent DELIVERED order (control)
  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  const oldDeliveredRes = await doCheckout(cookies.buyerA, 'COD');
  const oldDelivered = oldDeliveredRes.data.orders[0];
  await prisma.order.update({
    where: { id: oldDelivered.id },
    data: { status: 'DELIVERED', deliveredAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000), paymentStatus: 'PAID' },
  });

  await addToCart(cookies.buyerA, fixture.productA1.id, 1);
  const recentDeliveredRes = await doCheckout(cookies.buyerA, 'COD');
  const recentDelivered = recentDeliveredRes.data.orders[0];
  await prisma.order.update({
    where: { id: recentDelivered.id },
    data: { status: 'DELIVERED', deliveredAt: new Date(Date.now() - 12 * 60 * 60 * 1000), paymentStatus: 'PAID' },
  });

  const stockBeforeAutomation = await getStock();

  const result = await runOrderAutomations(new Date());
  assert.ok(result.autoCancelled >= 1);
  assert.ok(result.autoCompleted >= 1);

  const staleAfter = await prisma.order.findUnique({ where: { id: staleOrder.id } });
  assert.equal(staleAfter.status, 'CANCELLED');
  assert.match(staleAfter.cancelReason, /48/);
  assert.ok(staleAfter.stockReleasedAt);

  const oldAfter = await prisma.order.findUnique({ where: { id: oldDelivered.id } });
  assert.equal(oldAfter.status, 'COMPLETED');
  assert.ok(oldAfter.completedAt);

  const recentAfter = await prisma.order.findUnique({ where: { id: recentDelivered.id } });
  assert.equal(recentAfter.status, 'DELIVERED');
  assert.equal(recentAfter.completedAt, null);

  // Stale order stock restored; delivered orders keep their reserved stock
  const stockAfter = await getStock();
  assert.equal(stockAfter.A1, stockBeforeAutomation.A1 + 1);

  // Idempotent: a second run does not cancel/complete again or add stock twice
  const second = await runOrderAutomations(new Date());
  assert.equal(second.autoCancelled, 0);
  assert.equal(second.autoCompleted, 0);
  assert.equal((await getStock()).A1, stockAfter.A1);

  const autoLogs = await prisma.actionLog.count({
    where: { entityType: 'ORDER', entityId: String(staleOrder.id), action: 'ORDER_AUTO_CANCELLED' },
  });
  assert.equal(autoLogs, 1);
});
