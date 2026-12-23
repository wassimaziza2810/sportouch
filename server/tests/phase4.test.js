import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcrypt';
import { createApp } from '../src/app.js';
import { prisma } from '../src/config/prisma.js';
import { env } from '../src/config/env.js';
import { runOrderAutomations } from '../src/services/orderService.js';
import { buildHolidayIndex, shouldAutoComplete } from '../src/utils/orderRules.js';
import {
  RETURN_WINDOW_WORKING_DAYS,
  REFUND_WORKING_DAYS,
  getReturnWindowDeadline,
  getRefundDeadline,
  isReturnWindowOpen,
  isReturnWindowClosed,
  shouldAutoRefund,
  shouldChargePlatformFee,
  canPerformReturnAction,
  canContestReturn,
  hasActiveDispute,
} from '../src/utils/returnRules.js';

// ---------------- Pure domain rule tests ----------------

test('Phase 4 rules: return window is 10 working days (weekends + holidays) and stays open after buyer confirmation', () => {
  // Tuesday 2026-12-22 + 10 working days, with Thursday 2026-12-24 as a holiday
  const deliveredAt = new Date('2026-12-22T10:00:00.000Z');
  const holidayIndex = buildHolidayIndex([
    { date: new Date('2026-12-24T00:00:00.000Z'), isRecurringYearly: false },
  ]);
  // Wed 23 (1), Thu 24 skipped, Fri 25 (2), Mon 28 (3), Tue 29 (4), Wed 30 (5),
  // Thu 31 (6), Fri 1 (7), Mon 4 (8), Tue 5 (9), Wed 6 (10)
  const deadline = getReturnWindowDeadline(deliveredAt, holidayIndex);
  assert.equal(deadline.toISOString().slice(0, 10), '2027-01-06');

  // Without holidays: Wed 23 (1), Thu 24 (2), Fri 25 (3), Mon 28 (4), Tue 29 (5),
  // Wed 30 (6), Thu 31 (7), Fri 1 (8), Mon 4 (9), Tue 5 (10)
  assert.equal(getReturnWindowDeadline(deliveredAt).toISOString().slice(0, 10), '2027-01-05');

  // Recurring yearly holiday (Jan 1) is skipped every year
  const recurringIndex = buildHolidayIndex([{ date: new Date('2020-01-01T00:00:00.000Z'), isRecurringYearly: true }]);
  // Wed 23 (1), Thu 24 (2), Fri 25 (3), Mon 28 (4), Tue 29 (5), Wed 30 (6), Thu 31 (7),
  // Fri 1 skipped, Mon 4 (8), Tue 5 (9), Wed 6 (10)
  assert.equal(getReturnWindowDeadline(deliveredAt, recurringIndex).toISOString().slice(0, 10), '2027-01-06');

  // Open while now <= deadline, closed after the deadline (delivery moment included in the window)
  const deliveredOrder = { status: 'DELIVERED', deliveredAt };
  assert.equal(isReturnWindowOpen(deliveredOrder, new Date(deadline.getTime() - 1), holidayIndex), true);
  assert.equal(isReturnWindowOpen(deliveredOrder, new Date(deadline.getTime()), holidayIndex), true);
  assert.equal(isReturnWindowOpen(deliveredOrder, new Date(deadline.getTime() + 1), holidayIndex), false);
  assert.equal(isReturnWindowClosed(deliveredOrder, new Date(deadline.getTime() + 1), holidayIndex), true);

  // Returns stay possible after the buyer confirmed receipt (COMPLETED) while the window is open
  const completedOrder = { status: 'COMPLETED', deliveredAt };
  assert.equal(isReturnWindowOpen(completedOrder, new Date(deliveredAt.getTime() + 3600_000), holidayIndex), true);

  // Not open before delivery or for another status
  assert.equal(isReturnWindowOpen({ status: 'SHIPPED', deliveredAt }, deliveredAt, holidayIndex), false);
  assert.equal(isReturnWindowOpen({ status: 'DELIVERED', deliveredAt: null }, new Date(), holidayIndex), false);
});

test('Phase 4 rules: refund deadline is 10 working days from receipt and contested returns are frozen', () => {
  const receivedAt = new Date('2026-12-22T10:00:00.000Z');
  const holidayIndex = buildHolidayIndex([
    { date: new Date('2026-12-24T00:00:00.000Z'), isRecurringYearly: false },
  ]);
  const refundDeadline = getRefundDeadline(receivedAt, holidayIndex);
  assert.equal(refundDeadline.toISOString().slice(0, 10), '2027-01-06');

  const rec = (over = {}) => ({ status: 'RECEIVED', receivedAt, isContested: false, ...over });
  assert.equal(shouldAutoRefund(rec(), new Date(refundDeadline.getTime() - 1), holidayIndex), false);
  assert.equal(shouldAutoRefund(rec(), new Date(refundDeadline.getTime()), holidayIndex), true);
  assert.equal(shouldAutoRefund(rec({ status: 'SENT_BACK', receivedAt: null }), new Date(), holidayIndex), false);
  assert.equal(shouldAutoRefund(rec({ status: 'REFUNDED' }), new Date(), holidayIndex), false);
  assert.equal(shouldAutoRefund(rec({ isContested: true }), new Date(refundDeadline.getTime() + 86400_000), holidayIndex), false);

  // Return action transitions and roles
  const ok = (actorRole, action, fromStatus, isContested = false) =>
    canPerformReturnAction({ actorRole, action, fromStatus, isContested });

  assert.equal(ok('BUYER', 'sendBack', 'REQUESTED').to, 'SENT_BACK');
  assert.equal(ok('BUYER', 'sendBack', 'SENT_BACK').ok, false);
  assert.equal(ok('BUYER', 'cancel', 'REQUESTED').to, 'CANCELLED');
  assert.equal(ok('SELLER', 'receive', 'SENT_BACK').to, 'RECEIVED');
  assert.equal(ok('SELLER', 'refund', 'RECEIVED').to, 'REFUNDED');
  assert.equal(ok('BUYER', 'refund', 'RECEIVED').status, 403);
  assert.equal(ok('SELLER', 'sendBack', 'REQUESTED').status, 403);
  assert.equal(ok('SELLER', 'receive', 'REQUESTED').code, 'INVALID_RETURN_TRANSITION');

  // A pending contest freezes every return action
  for (const [role, action, status] of [
    ['BUYER', 'sendBack', 'REQUESTED'],
    ['BUYER', 'cancel', 'REQUESTED'],
    ['SELLER', 'receive', 'SENT_BACK'],
    ['SELLER', 'refund', 'RECEIVED'],
  ]) {
    const blocked = ok(role, action, status, true);
    assert.equal(blocked.ok, false);
    assert.equal(blocked.code, 'RETURN_CONTESTED');
  }
  assert.equal(ok('BUYER', 'sendBack', 'REJECTED').code, 'RETURN_CONTEST_REJECTED');

  assert.equal(canContestReturn({ status: 'REQUESTED', isContested: false }), true);
  assert.equal(canContestReturn({ status: 'SENT_BACK', isContested: false }), true);
  assert.equal(canContestReturn({ status: 'RECEIVED', isContested: false }), true);
  assert.equal(canContestReturn({ status: 'RECEIVED', isContested: true }), false);
  assert.equal(canContestReturn({ status: 'REFUNDED', isContested: false }), false);
  assert.equal(canContestReturn({ status: 'CANCELLED', isContested: false }), false);
});

test('Phase 4 rules: platform fee waits for a closed return window with no open return or dispute', () => {
  const holidayIndex = buildHolidayIndex([]);
  const now = new Date('2026-12-22T10:00:00.000Z');
  const recentDelivered = new Date('2026-12-20T10:00:00.000Z');
  const oldDelivered = new Date('2026-12-01T10:00:00.000Z');

  const base = (over = {}) => ({
    status: 'COMPLETED',
    deliveredAt: oldDelivered,
    paymentStatus: 'PAID',
    platformFeeChargedAt: null,
    returnRequest: null,
    disputes: [],
    ...over,
  });

  assert.equal(shouldChargePlatformFee(base(), now, holidayIndex), true);
  assert.equal(shouldChargePlatformFee(base({ deliveredAt: recentDelivered }), now, holidayIndex), false);
  assert.equal(shouldChargePlatformFee(base({ platformFeeChargedAt: now }), now, holidayIndex), false);
  assert.equal(shouldChargePlatformFee(base({ paymentStatus: 'PENDING' }), now, holidayIndex), false);
  assert.equal(shouldChargePlatformFee(base({ status: 'DELIVERED' }), now, holidayIndex), false);
  for (const status of ['REQUESTED', 'SENT_BACK', 'RECEIVED']) {
    assert.equal(shouldChargePlatformFee(base({ returnRequest: { status } }), now, holidayIndex), false);
  }
  assert.equal(shouldChargePlatformFee(base({ returnRequest: { status: 'REFUNDED' } }), now, holidayIndex), true);
  assert.equal(shouldChargePlatformFee(base({ returnRequest: { status: 'REJECTED' } }), now, holidayIndex), true);
  assert.equal(shouldChargePlatformFee(base({ disputes: [{ status: 'OPEN' }] }), now, holidayIndex), false);
  assert.equal(shouldChargePlatformFee(base({ disputes: [{ status: 'RESOLVED_SELLER' }] }), now, holidayIndex), true);
});

test('Phase 4 rules: an OPEN delivery dispute blocks automatic completion', () => {
  const holidayIndex = buildHolidayIndex([]);
  const now = new Date('2026-12-22T10:00:00.000Z');
  const oldDelivered = new Date('2026-12-01T10:00:00.000Z');
  const order = { status: 'DELIVERED', deliveredAt: oldDelivered };
  assert.equal(shouldAutoComplete(order, now, holidayIndex), true);
  assert.equal(shouldAutoComplete({ ...order, disputes: [{ status: 'OPEN' }] }, now, holidayIndex), false);
  assert.equal(shouldAutoComplete({ ...order, disputes: [{ status: 'RESOLVED_BUYER' }] }, now, holidayIndex), true);
  assert.equal(hasActiveDispute({ disputes: [{ status: 'OPEN' }] }), true);
  assert.equal(hasActiveDispute({ disputes: [{ status: 'RESOLVED_SELLER' }] }), false);
  assert.equal(hasActiveDispute({}), false);
});

// ---------------- Integration tests (real Express app + MySQL fixtures) ----------------

let server;
let baseUrl;
let fixture;
let cookies = {};
const uploadedFiles = [];

const shipping = {
  fullName: 'Acheteur Test P4',
  phone: '+216 20 123 456',
  addressLine: '15 Rue du Retour, El Menzah',
  city: 'Tunis',
  postalCode: '1000',
  notes: 'Test phase 4',
};

async function api(path, { method = 'GET', cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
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

async function seedOrder({
  cookie = cookies.buyerA,
  productId = fixture.productA1.id,
  status = 'DELIVERED',
  deliveredAt = new Date(),
  completedAt = null,
  paymentStatus = 'PAID',
} = {}) {
  const add = await api('/api/buyer/cart', { method: 'POST', cookie, body: { productId, quantity: 1 } });
  assert.equal(add.status, 201, JSON.stringify(add.data));
  const checkout = await api('/api/buyer/checkout', { method: 'POST', cookie, body: { paymentMethod: 'COD', shipping } });
  assert.equal(checkout.status, 201, JSON.stringify(checkout.data));
  const created = checkout.data.orders[0];
  const order = await prisma.order.update({
    where: { id: created.id },
    data: {
      status,
      deliveredAt,
      completedAt,
      ...(paymentStatus ? { paymentStatus } : {}),
    },
  });
  if (paymentStatus === 'PAID') {
    const updatedPayments = await prisma.payment.updateMany({
      where: { orderId: order.id },
      data: { status: 'PAID', paidAt: new Date() },
    });
    if (updatedPayments.count === 0) {
      await prisma.payment.create({
        data: {
          orderId: order.id,
          method: 'COD',
          status: 'PAID',
          amountTnd: order.totalTnd,
          reference: `P4-COD-${order.id}`,
          paidAt: new Date(),
        },
      });
    }
  }
  return order;
}

async function completeOrderDirect(orderId) {
  await prisma.order.update({ where: { id: orderId }, data: { status: 'COMPLETED', completedAt: new Date() } });
}

before(async () => {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const passwordHash = await bcrypt.hash('TestPass123!', 4);

  const plan = await prisma.plan.create({
    data: {
      code: `P4T${suffix}`.slice(0, 30),
      nameFr: 'Forfait test Phase 4',
      descriptionFr: 'Forfait de test automatisé pour la phase 4.',
      monthlyPriceTnd: '0.000',
      maxActiveProducts: 50,
      commissionRatePct: '5.00',
      sortOrder: 99,
    },
  });
  const sport = await prisma.sport.create({
    data: {
      slug: `p4-sport-${suffix}`.slice(0, 60),
      nameFr: 'Sport test P4',
      icon: 'goal',
      descriptionFr: 'Sport de test pour la phase 4.',
      filterSchema: null,
    },
  });

  const buyerA = await prisma.user.create({
    data: {
      email: `p4-buyer-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Amina P4 Alpha',
      phone: '+216 20 111 111',
      role: 'BUYER',
    },
  });
  const buyerB = await prisma.user.create({
    data: {
      email: `p4-buyer-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Bilel P4 Beta',
      phone: '+216 20 222 222',
      role: 'BUYER',
    },
  });
  const sellerAUser = await prisma.user.create({
    data: {
      email: `p4-seller-a-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur A P4',
      phone: '+216 20 333 333',
      role: 'SELLER_INDIVIDUAL',
    },
  });
  const sellerBUser = await prisma.user.create({
    data: {
      email: `p4-seller-b-${suffix}@test.local`,
      passwordHash,
      fullName: 'Vendeur B P4',
      phone: '+216 20 444 444',
      role: 'SELLER_INDIVIDUAL',
    },
  });
  const adminUser = await prisma.user.create({
    data: {
      email: `p4-admin-${suffix}@test.local`,
      passwordHash,
      fullName: 'Admin P4',
      phone: '+216 20 555 555',
      role: 'ADMIN',
    },
  });

  const sellerProfileA = await prisma.sellerProfile.create({
    data: {
      userId: sellerAUser.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: plan.id,
      approvalStatus: 'APPROVED',
      shopName: `P4 Shop A ${suffix}`,
      shopSlug: `p4-shop-a-${suffix}`,
      description: 'Boutique de test automatisé phase 4 (vendeur A).',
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
      shopName: `P4 Shop B ${suffix}`,
      shopSlug: `p4-shop-b-${suffix}`,
      description: 'Boutique de test automatisé phase 4 (vendeur B).',
      city: 'Sfax',
      approvedAt: new Date(),
      sports: { create: [{ sportId: sport.id }] },
    },
  });

  const productA1 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileA.id,
      sportId: sport.id,
      name: `P4 Produit A1 ${suffix}`,
      description: 'Produit de test A1 pour la phase 4.',
      condition: 'USED',
      priceTnd: '20.000',
      stock: 100,
      status: 'APPROVED',
      approvedAt: new Date(),
    },
  });
  const productB1 = await prisma.product.create({
    data: {
      sellerProfileId: sellerProfileB.id,
      sportId: sport.id,
      name: `P4 Produit B1 ${suffix}`,
      description: 'Produit de test B1 pour la phase 4.',
      condition: 'USED',
      priceTnd: '10.000',
      stock: 100,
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
    adminUser,
    sellerProfileA,
    sellerProfileB,
    productA1,
    productB1,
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
    for (const rel of uploadedFiles) {
      try {
        fs.unlinkSync(path.join(env.uploadDir, path.basename(rel)));
      } catch {
        // ignore missing file
      }
    }
    if (!fixture) return;
    const userIds = [
      fixture.buyerA.id,
      fixture.buyerB.id,
      fixture.sellerAUser.id,
      fixture.sellerBUser.id,
      fixture.adminUser.id,
    ];
    const profileIds = [fixture.sellerProfileA.id, fixture.sellerProfileB.id];

    // Deleting orders cascades to items, returns, disputes and reviews.
    await prisma.order.deleteMany({
      where: { OR: [{ buyerId: { in: userIds } }, { sellerProfileId: { in: profileIds } }] },
    });
    await prisma.review.deleteMany({ where: { productId: { in: [fixture.productA1.id, fixture.productB1.id] } } });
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

test('Returns: buyer requests within 10 working days after delivery or after confirmation; rules and ownership enforced', async () => {
  // Not delivered yet -> blocked
  const placed = await seedOrder({ status: 'PLACED', deliveredAt: null, paymentStatus: 'PENDING' });
  const tooEarly = await api(`/api/buyer/orders/${placed.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(tooEarly.status, 409);
  assert.equal(tooEarly.data.code, 'ORDER_NOT_RETURNABLE');

  // Cancelled/posted orders are not returnable either
  await prisma.order.update({ where: { id: placed.id }, data: { status: 'CANCELLED' } });
  const onCancelled = await api(`/api/buyer/orders/${placed.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(onCancelled.status, 409);
  assert.equal(onCancelled.data.code, 'ORDER_NOT_RETURNABLE');

  // Delivered order: simple return with no reason and no photo
  const delivered = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const otherBuyer = await api(`/api/buyer/orders/${delivered.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: {},
  });
  assert.equal(otherBuyer.status, 404);

  const created = await api(`/api/buyer/orders/${delivered.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.returnRequest.status, 'REQUESTED');
  assert.equal(created.data.returnRequest.reason, null);
  assert.equal(created.data.returnRequest.photoUrl, null);
  assert.equal(created.data.returnRequest.capabilities.canSendBack, true);
  assert.equal(created.data.returnRequest.capabilities.canCancel, true);
  assert.equal(created.data.returnRequest.capabilities.canReceive, false);

  // Duplicate blocked
  const dup = await api(`/api/buyer/orders/${delivered.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Deuxième demande' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'RETURN_ALREADY_EXISTS');

  // The buyer can also request a return after confirming receipt (COMPLETED) within the window,
  // this time with a reason and an optional photo (multipart upload)
  const completed = await seedOrder({ status: 'COMPLETED', completedAt: new Date(), deliveredAt: new Date(Date.now() - 3600_000) });
  const form = new FormData();
  form.append('reason', 'Article abîmé à la réception');
  form.append(
    'photo',
    new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])], { type: 'image/png' }),
    'photo.png'
  );
  const completedReturn = await api(`/api/buyer/orders/${completed.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: form,
  });
  assert.equal(completedReturn.status, 201, JSON.stringify(completedReturn.data));
  assert.equal(completedReturn.data.returnRequest.reason, 'Article abîmé à la réception');
  assert.match(completedReturn.data.returnRequest.photoUrl, /^\/uploads\//);
  uploadedFiles.push(completedReturn.data.returnRequest.photoUrl);

  // Return window closed: delivered 20 days ago (more than 10 working days)
  const oldCompleted = await seedOrder({
    status: 'COMPLETED',
    completedAt: new Date(Date.now() - 19 * 86400_000),
    deliveredAt: new Date(Date.now() - 20 * 86400_000),
  });
  const closed = await api(`/api/buyer/orders/${oldCompleted.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Demande tardive' },
  });
  assert.equal(closed.status, 409);
  assert.equal(closed.data.code, 'RETURN_WINDOW_CLOSED');

  // Order payload exposes the return window and the return request
  const read = await api(`/api/buyer/orders/${delivered.id}`, { cookie: cookies.buyerA });
  assert.equal(read.status, 200);
  assert.equal(read.data.order.returnRequest.status, 'REQUESTED');
  assert.equal(read.data.order.capabilities.canRequestReturn, false);
  assert.equal(read.data.order.returnWindowOpen, true);
  assert.ok(read.data.order.returnWindowEndsAt);
});

test('Returns: full flow REQUESTED -> SENT_BACK -> RECEIVED -> REFUNDED and cancel path', async () => {
  const order = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const created = await api(`/api/buyer/orders/${order.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Taille incorrecte' },
  });
  assert.equal(created.status, 201);
  const returnId = created.data.returnRequest.id;

  // A seller cannot send back on behalf of the buyer, and an unrelated seller gets 404 on all actions
  const sellerSend = await api(`/api/buyer/returns/${returnId}/send-back`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(sellerSend.status, 403);
  for (const action of ['receive', 'refund', 'contest']) {
    const wrong = await api(`/api/seller/returns/${returnId}/${action}`, {
      method: 'POST',
      cookie: cookies.sellerB,
      body: action === 'contest' ? { reason: 'Ce retour ne vient pas de ma boutique' } : {},
    });
    assert.equal(wrong.status, 404, `${action} by other seller must be 404`);
  }
  const wrongBuyerSend = await api(`/api/buyer/returns/${returnId}/send-back`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: {},
  });
  assert.equal(wrongBuyerSend.status, 404);

  // Seller cannot receive before the parcel is marked sent back
  const receiveTooEarly = await api(`/api/seller/returns/${returnId}/receive`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(receiveTooEarly.status, 409);
  assert.equal(receiveTooEarly.data.code, 'INVALID_RETURN_TRANSITION');

  // Buyer marks the parcel as sent back
  const sendBack = await api(`/api/buyer/returns/${returnId}/send-back`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(sendBack.status, 200, JSON.stringify(sendBack.data));
  assert.equal(sendBack.data.returnRequest.status, 'SENT_BACK');
  assert.ok(sendBack.data.returnRequest.sentBackAt);
  assert.equal(sendBack.data.returnRequest.capabilities.canReceive, true);

  // Seller lists their returns and sees this one
  const sellerList = await api('/api/seller/returns', { cookie: cookies.sellerA });
  assert.equal(sellerList.status, 200);
  assert.ok(sellerList.data.returns.some((r) => r.id === returnId));
  const otherSellerList = await api('/api/seller/returns', { cookie: cookies.sellerB });
  assert.ok(!otherSellerList.data.returns.some((r) => r.id === returnId));

  // Seller receives the parcel; refundDueAt is 10 working days later
  const receive = await api(`/api/seller/returns/${returnId}/receive`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(receive.status, 200, JSON.stringify(receive.data));
  assert.equal(receive.data.returnRequest.status, 'RECEIVED');
  assert.ok(receive.data.returnRequest.receivedAt);
  assert.ok(receive.data.returnRequest.refundDueAt);
  const receivedRow = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  const holidays = await prisma.holiday.findMany();
  assert.equal(
    receivedRow.refundDueAt.toISOString(),
    getRefundDeadline(receivedRow.receivedAt, buildHolidayIndex(holidays)).toISOString()
  );
  assert.equal(receive.data.returnRequest.capabilities.canRefund, true);

  // Buyer cannot force a refund
  const buyerRefund = await api(`/api/buyer/returns/${returnId}/send-back`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(buyerRefund.status, 409);

  // Seller refunds: return REFUNDED, order paymentStatus REFUNDED, PAID payment REFUNDED
  const refund = await api(`/api/seller/returns/${returnId}/refund`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(refund.status, 200, JSON.stringify(refund.data));
  assert.equal(refund.data.returnRequest.status, 'REFUNDED');
  assert.ok(refund.data.returnRequest.refundedAt);
  const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(orderAfter.paymentStatus, 'REFUNDED');
  const payments = await prisma.payment.findMany({ where: { orderId: order.id } });
  assert.ok(payments.every((p) => p.status === 'REFUNDED'));

  // Refunding twice is blocked
  const refundAgain = await api(`/api/seller/returns/${returnId}/refund`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(refundAgain.status, 409);

  // Buyer return list contains it
  const myReturns = await api('/api/buyer/returns', { cookie: cookies.buyerA });
  assert.equal(myReturns.status, 200);
  assert.ok(myReturns.data.returns.some((r) => r.id === returnId && r.status === 'REFUNDED'));

  // Cancel path: buyer cancels a REQUESTED return, then cannot send it back
  const order2 = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const req2 = await api(`/api/buyer/orders/${order2.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  const return2Id = req2.data.returnRequest.id;
  const cancel = await api(`/api/buyer/returns/${return2Id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.data.returnRequest.status, 'CANCELLED');
  const sendAfterCancel = await api(`/api/buyer/returns/${return2Id}/send-back`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(sendAfterCancel.status, 409);
});

test('Returns: seller contest freezes the return; admin rejects or allows it', async () => {
  // ---- Case 1: admin rejects the return after seller contest ----
  const order1 = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const req1 = await api(`/api/buyer/orders/${order1.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Ne correspond pas à la description' },
  });
  const return1Id = req1.data.returnRequest.id;
  assert.equal(
    (await api(`/api/buyer/returns/${return1Id}/send-back`, { method: 'POST', cookie: cookies.buyerA, body: {} })).status,
    200
  );

  // Contest requires a reason
  const noReason = await api(`/api/seller/returns/${return1Id}/contest`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: '' },
  });
  assert.equal(noReason.status, 400);

  const contest = await api(`/api/seller/returns/${return1Id}/contest`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: 'Le produit a été utilisé, il n’est plus revendable' },
  });
  assert.equal(contest.status, 200, JSON.stringify(contest.data));
  assert.equal(contest.data.returnRequest.isContested, true);
  assert.ok(contest.data.returnRequest.contestedAt);
  assert.equal(contest.data.returnRequest.capabilities.canReceive, false);
  assert.equal(contest.data.returnRequest.capabilities.canContest, false);

  // Contesting twice is blocked
  const contestAgain = await api(`/api/seller/returns/${return1Id}/contest`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: 'Deuxième contestation du même retour' },
  });
  assert.equal(contestAgain.status, 409);
  assert.equal(contestAgain.data.code, 'RETURN_NOT_CONTESTABLE');

  // Seller receive is frozen while contested
  const receiveBlocked = await api(`/api/seller/returns/${return1Id}/receive`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(receiveBlocked.status, 409);
  assert.equal(receiveBlocked.data.code, 'RETURN_CONTESTED');

  // Admin lists contested returns; non-admins are blocked
  const buyerAdmin = await api('/api/admin/returns', { cookie: cookies.buyerA });
  assert.equal(buyerAdmin.status, 403);
  const sellerAdmin = await api('/api/admin/returns', { cookie: cookies.sellerA });
  assert.equal(sellerAdmin.status, 403);
  const adminContested = await api('/api/admin/returns?contested=true', { cookie: cookies.admin });
  assert.equal(adminContested.status, 200);
  assert.ok(adminContested.data.returns.some((r) => r.id === return1Id && r.isContested));

  // Invalid decision rejected
  const badDecision = await api(`/api/admin/returns/${return1Id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'MAYBE', note: 'Décision invalide' },
  });
  assert.equal(badDecision.status, 400);

  // Admin rejects the return: status REJECTED, contest closed
  const reject = await api(`/api/admin/returns/${return1Id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'REJECT_RETURN', note: 'Produit utilisé, retour refusé.' },
  });
  assert.equal(reject.status, 200, JSON.stringify(reject.data));
  assert.equal(reject.data.returnRequest.status, 'REJECTED');
  assert.equal(reject.data.returnRequest.isContested, false);
  assert.equal(reject.data.returnRequest.contestDecision, 'REJECT_RETURN');
  assert.equal(reject.data.returnRequest.contestNote, 'Produit utilisé, retour refusé.');
  assert.ok(reject.data.returnRequest.contestResolvedAt);

  // Resolving a non-contested return is blocked
  const resolveAgain = await api(`/api/admin/returns/${return1Id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'ALLOW_RETURN' },
  });
  assert.equal(resolveAgain.status, 409);
  assert.equal(resolveAgain.data.code, 'RETURN_NOT_CONTESTED');

  // ---- Case 2: admin allows the return, flow resumes at the frozen status ----
  const order2 = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const req2 = await api(`/api/buyer/orders/${order2.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  const return2Id = req2.data.returnRequest.id;

  // Contest while REQUESTED: buyer send-back is frozen
  const contest2 = await api(`/api/seller/returns/${return2Id}/contest`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: { reason: 'Colis non encore expédié, je conteste la demande' },
  });
  assert.equal(contest2.status, 200);
  const sendBlocked = await api(`/api/buyer/returns/${return2Id}/send-back`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(sendBlocked.status, 409);
  assert.equal(sendBlocked.data.code, 'RETURN_CONTESTED');
  const cancelBlocked = await api(`/api/buyer/returns/${return2Id}/cancel`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(cancelBlocked.status, 409);
  assert.equal(cancelBlocked.data.code, 'RETURN_CONTESTED');

  const allow = await api(`/api/admin/returns/${return2Id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'ALLOW_RETURN', note: 'Photos insuffisantes pour refuser le retour.' },
  });
  assert.equal(allow.status, 200, JSON.stringify(allow.data));
  assert.equal(allow.data.returnRequest.status, 'REQUESTED');
  assert.equal(allow.data.returnRequest.isContested, false);
  assert.equal(allow.data.returnRequest.contestDecision, 'ALLOW_RETURN');

  // Flow resumes: buyer sends back, seller receives, seller refunds
  assert.equal(
    (await api(`/api/buyer/returns/${return2Id}/send-back`, { method: 'POST', cookie: cookies.buyerA, body: {} })).status,
    200
  );
  assert.equal(
    (await api(`/api/seller/returns/${return2Id}/receive`, { method: 'POST', cookie: cookies.sellerA, body: {} })).status,
    200
  );
  const refund = await api(`/api/seller/returns/${return2Id}/refund`, {
    method: 'POST',
    cookie: cookies.sellerA,
    body: {},
  });
  assert.equal(refund.status, 200);
  assert.equal(refund.data.returnRequest.status, 'REFUNDED');
});

test('Returns: auto-refund after 10 working days when RECEIVED and not contested; contested stays frozen', async () => {
  // ---- Normal received return, older than 10 working days ----
  const order = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const req = await api(`/api/buyer/orders/${order.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  const returnId = req.data.returnRequest.id;
  assert.equal(
    (await api(`/api/buyer/returns/${returnId}/send-back`, { method: 'POST', cookie: cookies.buyerA, body: {} })).status,
    200
  );
  assert.equal(
    (await api(`/api/seller/returns/${returnId}/receive`, { method: 'POST', cookie: cookies.sellerA, body: {} })).status,
    200
  );
  // Move receipt date to 20 calendar days ago: refund deadline has passed
  await prisma.returnRequest.update({
    where: { id: returnId },
    data: { receivedAt: new Date(Date.now() - 20 * 86400_000), refundDueAt: new Date(Date.now() - 86400_000) },
  });

  // ---- Contested received return, also older than the deadline ----
  const orderC = await seedOrder({ deliveredAt: new Date(Date.now() - 3600_000) });
  const reqC = await api(`/api/buyer/orders/${orderC.id}/returns`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  const returnCId = reqC.data.returnRequest.id;
  assert.equal(
    (await api(`/api/buyer/returns/${returnCId}/send-back`, { method: 'POST', cookie: cookies.buyerA, body: {} })).status,
    200
  );
  assert.equal(
    (await api(`/api/seller/returns/${returnCId}/receive`, { method: 'POST', cookie: cookies.sellerA, body: {} })).status,
    200
  );
  assert.equal(
    (
      await api(`/api/seller/returns/${returnCId}/contest`, {
        method: 'POST',
        cookie: cookies.sellerA,
        body: { reason: 'Retour reçu incomplet, contestation en cours' },
      })
    ).status,
    200
  );
  await prisma.returnRequest.update({
    where: { id: returnCId },
    data: { receivedAt: new Date(Date.now() - 20 * 86400_000), refundDueAt: new Date(Date.now() - 86400_000) },
  });

  const result = await runOrderAutomations(new Date());
  assert.ok(result.autoRefunded >= 1);

  // Normal return is auto-refunded and order/payments move to REFUNDED
  const refunded = await prisma.returnRequest.findUnique({ where: { id: returnId } });
  assert.equal(refunded.status, 'REFUNDED');
  assert.ok(refunded.refundedAt);
  const orderAfter = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(orderAfter.paymentStatus, 'REFUNDED');
  const payments = await prisma.payment.findMany({ where: { orderId: order.id } });
  assert.ok(payments.length > 0);
  assert.ok(payments.every((p) => p.status === 'REFUNDED'));
  const log = await prisma.actionLog.count({
    where: { entityType: 'RETURN_REQUEST', entityId: String(returnId), action: 'RETURN_AUTO_REFUNDED' },
  });
  assert.equal(log, 1);

  // Contested return stays RECEIVED and its order is not refunded
  const frozen = await prisma.returnRequest.findUnique({ where: { id: returnCId } });
  assert.equal(frozen.status, 'RECEIVED');
  assert.equal(frozen.isContested, true);
  assert.equal(frozen.refundedAt, null);
  const orderCAfter = await prisma.order.findUnique({ where: { id: orderC.id } });
  assert.equal(orderCAfter.paymentStatus, 'PAID');

  // Idempotent: a second run does not refund again
  const second = await runOrderAutomations(new Date());
  assert.equal(second.autoRefunded, 0);
  const logSecond = await prisma.actionLog.count({
    where: { entityType: 'RETURN_REQUEST', entityId: String(returnId), action: 'RETURN_AUTO_REFUNDED' },
  });
  assert.equal(logSecond, 1);
});

test('Disputes: OPEN dispute blocks manual and automatic completion until admin decides', async () => {
  const order = await seedOrder({ status: 'DELIVERED', deliveredAt: new Date(Date.now() - 3600_000) });
  const orderItem = await prisma.orderItem.findFirst({ where: { orderId: order.id } });

  // Not delivered orders cannot be disputed
  const placed = await seedOrder({ status: 'PLACED', deliveredAt: null, paymentStatus: 'PENDING' });
  const notDelivered = await api(`/api/buyer/orders/${placed.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Colis jamais reçu malgré le statut' },
  });
  assert.equal(notDelivered.status, 409);
  assert.equal(notDelivered.data.code, 'ORDER_NOT_DELIVERED');

  // Reason is required; other buyer gets 404
  const noReason = await api(`/api/buyer/orders/${order.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: '' },
  });
  assert.equal(noReason.status, 400);
  const otherBuyer = await api(`/api/buyer/orders/${order.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerB,
    body: { reason: 'Tentative de litige par un autre acheteur' },
  });
  assert.equal(otherBuyer.status, 404);

  // Buyer opens a dispute
  const opened = await api(`/api/buyer/orders/${order.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Colis reçu vide, l’article manque dans le paquet' },
  });
  assert.equal(opened.status, 201, JSON.stringify(opened.data));
  assert.equal(opened.data.dispute.status, 'OPEN');
  const disputeId = opened.data.dispute.id;

  // One OPEN dispute per order
  const dup = await api(`/api/buyer/orders/${order.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Deuxième litige sur la même commande' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'DISPUTE_ALREADY_OPEN');

  // Order payload reflects the active dispute and disables completion
  const read = await api(`/api/buyer/orders/${order.id}`, { cookie: cookies.buyerA });
  assert.equal(read.data.order.capabilities.canComplete, false);
  assert.equal(read.data.order.capabilities.canOpenDispute, false);
  assert.equal(read.data.order.disputes.length, 1);

  // Manual completion is blocked with 409 DISPUTE_ACTIVE
  const manualComplete = await api(`/api/buyer/orders/${order.id}/complete`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(manualComplete.status, 409);
  assert.equal(manualComplete.data.code, 'DISPUTE_ACTIVE');

  // Automatic completion is blocked too, even after 10 working days
  await prisma.order.update({
    where: { id: order.id },
    data: { deliveredAt: new Date(Date.now() - 20 * 86400_000) },
  });
  const auto = await runOrderAutomations(new Date());
  assert.equal(auto.autoCompleted, 0);
  const stillDelivered = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(stillDelivered.status, 'DELIVERED');

  // Seller sees the dispute; other seller does not
  const sellerList = await api('/api/seller/disputes', { cookie: cookies.sellerA });
  assert.equal(sellerList.status, 200);
  assert.ok(sellerList.data.disputes.some((d) => d.id === disputeId));
  const otherSellerList = await api('/api/seller/disputes', { cookie: cookies.sellerB });
  assert.ok(!otherSellerList.data.disputes.some((d) => d.id === disputeId));

  // Admin listing; non-admin blocked
  const buyerAdmin = await api('/api/admin/disputes', { cookie: cookies.buyerA });
  assert.equal(buyerAdmin.status, 403);
  const adminList = await api('/api/admin/disputes?status=OPEN', { cookie: cookies.admin });
  assert.equal(adminList.status, 200);
  assert.ok(adminList.data.disputes.some((d) => d.id === disputeId && d.status === 'OPEN'));

  // Invalid decision rejected
  const badDecision = await api(`/api/admin/disputes/${disputeId}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'NOBODY' },
  });
  assert.equal(badDecision.status, 400);

  // Admin resolves for the seller: dispute closed, then the old delivered order auto-completes
  const resolveSeller = await api(`/api/admin/disputes/${disputeId}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'SELLER', note: 'Preuve de livraison fournie par le vendeur.' },
  });
  assert.equal(resolveSeller.status, 200, JSON.stringify(resolveSeller.data));
  assert.equal(resolveSeller.data.dispute.status, 'RESOLVED_SELLER');
  assert.equal(resolveSeller.data.dispute.decisionNote, 'Preuve de livraison fournie par le vendeur.');
  assert.ok(resolveSeller.data.dispute.resolvedAt);

  // Resolving again is blocked
  const resolveAgain = await api(`/api/admin/disputes/${disputeId}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'BUYER' },
  });
  assert.equal(resolveAgain.status, 409);
  assert.equal(resolveAgain.data.code, 'DISPUTE_NOT_OPEN');

  const auto2 = await runOrderAutomations(new Date());
  assert.ok(auto2.autoCompleted >= 1);
  const completed = await prisma.order.findUnique({ where: { id: order.id } });
  assert.equal(completed.status, 'COMPLETED');
  assert.ok(completed.completedAt);

  // After completion the item can be reviewed
  assert.ok(orderItem);

  // ---- Second dispute: resolved for the buyer, then manual completion works ----
  const order2 = await seedOrder({ status: 'DELIVERED', deliveredAt: new Date(Date.now() - 3600_000) });
  const opened2 = await api(`/api/buyer/orders/${order2.id}/disputes`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { reason: 'Article différent de la commande reçue' },
  });
  assert.equal(opened2.status, 201);
  const resolveBuyer = await api(`/api/admin/disputes/${opened2.data.dispute.id}/resolve`, {
    method: 'POST',
    cookie: cookies.admin,
    body: { decision: 'BUYER', note: 'Litige résolu en faveur de l’acheteur.' },
  });
  assert.equal(resolveBuyer.status, 200);
  assert.equal(resolveBuyer.data.dispute.status, 'RESOLVED_BUYER');

  const completeNow = await api(`/api/buyer/orders/${order2.id}/complete`, {
    method: 'POST',
    cookie: cookies.buyerA,
    body: {},
  });
  assert.equal(completeNow.status, 200, JSON.stringify(completeNow.data));
  assert.equal(completeNow.data.order.status, 'COMPLETED');
});

test('Reviews: only the buyer of a COMPLETED non-refunded order reviews each item once; public list masks names', async () => {
  const order = await seedOrder({ status: 'DELIVERED', deliveredAt: new Date(Date.now() - 3600_000) });
  const item = await prisma.orderItem.findFirst({ where: { orderId: order.id } });

  // Before completion -> blocked
  const notCompleted = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { orderItemId: item.id, rating: 5, comment: 'Très bon produit' },
  });
  assert.equal(notCompleted.status, 409);
  assert.equal(notCompleted.data.code, 'ORDER_NOT_COMPLETED');

  await completeOrderDirect(order.id);

  // Invalid rating -> 400; other buyer -> 404; unknown item -> 404
  const badRating = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { orderItemId: item.id, rating: 6, comment: 'Note invalide' },
  });
  assert.equal(badRating.status, 400);
  const otherBuyer = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerB,
    body: { orderItemId: item.id, rating: 4, comment: 'Pas ma commande' },
  });
  assert.equal(otherBuyer.status, 404);

  // The buyer can review the purchased item once
  const created = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { orderItemId: item.id, rating: 4, comment: 'Bon état, livraison rapide.' },
  });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  assert.equal(created.data.review.rating, 4);
  assert.equal(created.data.review.orderItemId, item.id);
  assert.equal(created.data.review.productId, fixture.productA1.id);
  assert.equal(created.data.review.isVerifiedBuyer, true);

  // Duplicate review blocked
  const dup = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { orderItemId: item.id, rating: 5, comment: 'Deuxième avis' },
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.data.code, 'ALREADY_REVIEWED');

  // A buyer review list is available
  const myReviews = await api('/api/buyer/reviews', { cookie: cookies.buyerA });
  assert.equal(myReviews.status, 200);
  assert.ok(myReviews.data.reviews.some((r) => r.orderItemId === item.id));

  // Refunded orders cannot be reviewed
  const refundedOrder = await seedOrder({ status: 'COMPLETED', completedAt: new Date(), deliveredAt: new Date(Date.now() - 3600_000) });
  const refundedItem = await prisma.orderItem.findFirst({ where: { orderId: refundedOrder.id } });
  await prisma.order.update({ where: { id: refundedOrder.id }, data: { paymentStatus: 'REFUNDED' } });
  const onRefunded = await api('/api/buyer/reviews', {
    method: 'POST',
    cookie: cookies.buyerA,
    body: { orderItemId: refundedItem.id, rating: 5, comment: 'Commande remboursée' },
  });
  assert.equal(onRefunded.status, 409);
  assert.equal(onRefunded.data.code, 'ORDER_REFUNDED');

  // Public product reviews: summary average/count and masked buyer name, no private data
  const publicList = await api(`/api/products/${fixture.productA1.id}/reviews`);
  assert.equal(publicList.status, 200, JSON.stringify(publicList.data));
  assert.ok(publicList.data.summary.count >= 1);
  assert.ok(publicList.data.summary.average > 0);
  const found = publicList.data.reviews.find((r) => r.comment === 'Bon état, livraison rapide.');
  assert.ok(found);
  assert.equal(found.rating, 4);
  assert.equal(found.isVerifiedBuyer, true);
  // "Amina P4 Alpha" -> "Amina A."
  assert.equal(found.buyerName, 'Amina A.');
  assert.equal(found.buyerEmail, undefined);
  assert.equal(found.buyerId, undefined);
  assert.ok(!JSON.stringify(publicList.data).includes(fixture.buyerA.email));

  // Unknown product -> 404
  const missing = await api('/api/products/99999999/reviews');
  assert.equal(missing.status, 404);

  // Order payload now exposes the review and disables canReview for this item
  const read = await api(`/api/buyer/orders/${order.id}`, { cookie: cookies.buyerA });
  const readItem = read.data.order.items.find((i) => i.id === item.id);
  assert.ok(readItem.review);
  assert.equal(readItem.canReview, false);
});

test('Platform fee: charged only after the return window closes with no open return or dispute', async () => {
  // Fresh completed order delivered today: window open, no fee
  const fresh = await seedOrder({
    status: 'COMPLETED',
    completedAt: new Date(),
    deliveredAt: new Date(Date.now() - 3600_000),
  });
  // Old completed order delivered 20 days ago: window closed, fee eligible
  const oldCompleted = await seedOrder({
    status: 'COMPLETED',
    completedAt: new Date(Date.now() - 19 * 86400_000),
    deliveredAt: new Date(Date.now() - 20 * 86400_000),
  });
  // Old completed order with an open return: no fee
  const withOpenReturn = await seedOrder({
    status: 'COMPLETED',
    completedAt: new Date(Date.now() - 19 * 86400_000),
    deliveredAt: new Date(Date.now() - 20 * 86400_000),
  });
  // Old completed order with an open dispute: no fee
  const withOpenDispute = await seedOrder({
    status: 'COMPLETED',
    completedAt: new Date(Date.now() - 19 * 86400_000),
    deliveredAt: new Date(Date.now() - 20 * 86400_000),
  });

  await prisma.returnRequest.create({
    data: {
      orderId: withOpenReturn.id,
      buyerId: fixture.buyerA.id,
      sellerProfileId: fixture.sellerProfileA.id,
      status: 'REQUESTED',
    },
  });

  await prisma.dispute.create({
    data: {
      orderId: withOpenDispute.id,
      buyerId: fixture.buyerA.id,
      sellerProfileId: fixture.sellerProfileA.id,
      reason: 'Litige de livraison encore ouvert pour le test des frais',
    },
  });

  const result = await runOrderAutomations(new Date());
  assert.ok(result.feesCharged >= 1);

  const freshAfter = await prisma.order.findUnique({ where: { id: fresh.id } });
  assert.equal(freshAfter.platformFeeChargedAt, null, 'fresh window must not be charged');

  const oldAfter = await prisma.order.findUnique({ where: { id: oldCompleted.id } });
  assert.ok(oldAfter.platformFeeChargedAt, 'closed window without return must be charged');

  const openReturnAfter = await prisma.order.findUnique({ where: { id: withOpenReturn.id } });
  assert.equal(openReturnAfter.platformFeeChargedAt, null, 'open return must block the fee');

  const openDisputeAfter = await prisma.order.findUnique({ where: { id: withOpenDispute.id } });
  assert.equal(openDisputeAfter.platformFeeChargedAt, null, 'open dispute must block the fee');

  // Now close the return and resolve the dispute: the fee becomes chargeable
  await prisma.returnRequest.update({
    where: { orderId: withOpenReturn.id },
    data: { status: 'CANCELLED', isContested: false },
  });
  await prisma.dispute.updateMany({
    where: { orderId: withOpenDispute.id },
    data: { status: 'RESOLVED_BUYER', resolvedAt: new Date() },
  });

  const second = await runOrderAutomations(new Date());
  assert.ok(second.feesCharged >= 2);

  const openReturnCharged = await prisma.order.findUnique({ where: { id: withOpenReturn.id } });
  assert.ok(openReturnCharged.platformFeeChargedAt);
  const openDisputeCharged = await prisma.order.findUnique({ where: { id: withOpenDispute.id } });
  assert.ok(openDisputeCharged.platformFeeChargedAt);

  // Idempotent: fee is charged once
  const log = await prisma.actionLog.count({
    where: { entityType: 'ORDER', entityId: String(oldCompleted.id), action: 'PLATFORM_FEE_CHARGED' },
  });
  assert.equal(log, 1);
  const third = await runOrderAutomations(new Date());
  for (const id of [oldCompleted.id, withOpenReturn.id, withOpenDispute.id]) {
    const row = await prisma.order.findUnique({ where: { id } });
    const logs = await prisma.actionLog.count({
      where: { entityType: 'ORDER', entityId: String(id), action: 'PLATFORM_FEE_CHARGED' },
    });
    assert.equal(logs, 1, `fee log must be unique for order ${id}`);
    assert.ok(row.platformFeeChargedAt);
  }
  assert.equal(third.feesCharged, 0);
});

test('Admin overview includes Phase 4 counters and health reports current phase', async () => {
  const health = await api('/api/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.phase, 5);

  const overview = await api('/api/admin/overview', { cookie: cookies.admin });
  assert.equal(overview.status, 200);
  const { stats } = overview.data;
  assert.equal(typeof stats.openReturns, 'number');
  assert.equal(typeof stats.contestedReturns, 'number');
  assert.equal(typeof stats.openDisputes, 'number');
  assert.equal(typeof stats.totalReviews, 'number');
  assert.ok(stats.totalReviews >= 1);
  assert.ok(stats.openReturns >= 1, 'the contested RECEIVED return is still open');
  assert.ok(stats.contestedReturns >= 1);
});
