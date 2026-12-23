import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { createAuthMiddleware } from '../src/middleware/auth.js';
import { signAuthToken } from '../src/utils/jwt.js';
import { env } from '../src/config/env.js';
import { toTndString } from '../src/utils/currency.js';
import { registerBuyerSchema, registerSellerSchema, reasonSchema } from '../src/validators/auth.validators.js';

function mockRes() {
  const res = {
    statusCode: 200,
    body: null,
    clearedCookies: [],
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    clearCookie(name) {
      this.clearedCookies.push(name);
      return this;
    },
  };
  return res;
}

function makeFakeDb(usersById) {
  return {
    user: {
      async findUnique({ where }) {
        return usersById[where.id] || null;
      },
    },
  };
}

async function runChain(handlers, req) {
  const res = mockRes();
  let index = 0;
  let reachedEnd = false;

  async function next(err) {
    if (err) throw err;
    if (index >= handlers.length) {
      reachedEnd = true;
      return;
    }
    const fn = handlers[index++];
    await fn(req, res, next);
  }

  await next();
  return { res, reachedEnd };
}

const USERS = {
  1: { id: 1, role: 'BUYER', status: 'ACTIVE', email: 'buyer@test.tn' },
  2: {
    id: 2,
    role: 'SELLER_INDIVIDUAL',
    status: 'ACTIVE',
    email: 'ind-pending@test.tn',
    sellerProfile: { id: 10, approvalStatus: 'PENDING' },
  },
  3: {
    id: 3,
    role: 'SELLER_INDIVIDUAL',
    status: 'ACTIVE',
    email: 'ind-approved@test.tn',
    sellerProfile: { id: 11, approvalStatus: 'APPROVED' },
  },
  4: {
    id: 4,
    role: 'SELLER_BUSINESS',
    status: 'ACTIVE',
    email: 'biz-rejected@test.tn',
    sellerProfile: { id: 12, approvalStatus: 'REJECTED' },
  },
  5: {
    id: 5,
    role: 'SELLER_BUSINESS',
    status: 'ACTIVE',
    email: 'biz-approved@test.tn',
    sellerProfile: { id: 13, approvalStatus: 'APPROVED' },
  },
  6: { id: 6, role: 'ADMIN', status: 'ACTIVE', email: 'admin@test.tn' },
  7: {
    id: 7,
    role: 'BUYER',
    status: 'SUSPENDED',
    suspendedReason: 'Abus répétés',
    email: 'suspended@test.tn',
  },
};

const { requireAuth, requireRole, requireApprovedSeller } = createAuthMiddleware(makeFakeDb(USERS));

function reqWithUser(userId) {
  const token = signAuthToken({ sub: userId, role: USERS[userId].role });
  return { cookies: { [env.cookieName]: token } };
}

test('RBAC: missing or invalid JWT cookie returns 401', async () => {
  const noCookie = await runChain([requireAuth], { cookies: {} });
  assert.equal(noCookie.res.statusCode, 401);
  assert.equal(noCookie.reachedEnd, false);

  const badCookie = await runChain([requireAuth], { cookies: { [env.cookieName]: 'not-a-valid-jwt' } });
  assert.equal(badCookie.res.statusCode, 401);
  assert.equal(badCookie.reachedEnd, false);
  assert.ok(badCookie.res.clearedCookies.includes(env.cookieName));
});

test('RBAC: suspended account is blocked with 403 ACCOUNT_SUSPENDED', async () => {
  const { res, reachedEnd } = await runChain([requireAuth], reqWithUser(7));
  assert.equal(reachedEnd, false);
  assert.equal(res.statusCode, 403);
  assert.equal(res.body.code, 'ACCOUNT_SUSPENDED');
  assert.equal(res.body.reason, 'Abus répétés');
});

test('RBAC: buyer can access buyer route, blocked from seller & admin', async () => {
  const buyerOk = await runChain([requireAuth, requireRole('BUYER')], reqWithUser(1));
  assert.equal(buyerOk.reachedEnd, true);

  const sellerBlocked = await runChain(
    [requireAuth, requireRole('SELLER_INDIVIDUAL', 'SELLER_BUSINESS')],
    reqWithUser(1)
  );
  assert.equal(sellerBlocked.res.statusCode, 403);

  const adminBlocked = await runChain([requireAuth, requireRole('ADMIN')], reqWithUser(1));
  assert.equal(adminBlocked.res.statusCode, 403);
});

test('RBAC: sellers (individual & business) cannot access buyer-only endpoints', async () => {
  const indBlocked = await runChain([requireAuth, requireRole('BUYER')], reqWithUser(3));
  assert.equal(indBlocked.res.statusCode, 403);

  const bizBlocked = await runChain([requireAuth, requireRole('BUYER')], reqWithUser(5));
  assert.equal(bizBlocked.res.statusCode, 403);
});

test('RBAC: seller approval gate blocks PENDING and REJECTED sellers from workspace', async () => {
  const pending = await runChain([requireAuth, requireApprovedSeller], reqWithUser(2));
  assert.equal(pending.res.statusCode, 403);
  assert.equal(pending.res.body.code, 'SELLER_PENDING');

  const rejected = await runChain([requireAuth, requireApprovedSeller], reqWithUser(4));
  assert.equal(rejected.res.statusCode, 403);
  assert.equal(rejected.res.body.code, 'SELLER_REJECTED');

  const approvedInd = await runChain([requireAuth, requireApprovedSeller], reqWithUser(3));
  assert.equal(approvedInd.reachedEnd, true);

  const approvedBiz = await runChain([requireAuth, requireApprovedSeller], reqWithUser(5));
  assert.equal(approvedBiz.reachedEnd, true);
});

test('RBAC: admin allowed on admin routes, blocked from buyer/seller routes', async () => {
  const adminOk = await runChain([requireAuth, requireRole('ADMIN')], reqWithUser(6));
  assert.equal(adminOk.reachedEnd, true);

  const adminAsBuyer = await runChain([requireAuth, requireRole('BUYER')], reqWithUser(6));
  assert.equal(adminAsBuyer.res.statusCode, 403);

  const adminAsSeller = await runChain([requireAuth, requireApprovedSeller], reqWithUser(6));
  assert.equal(adminAsSeller.res.statusCode, 403);
});

test('Validation: buyer signup strips untrusted role field', () => {
  const parsed = registerBuyerSchema.safeParse({
    fullName: 'Test Buyer',
    email: 'buyer@sportouch.tn',
    phone: '+216 20 111 222',
    password: 'Password123!',
    role: 'ADMIN',
  });
  assert.equal(parsed.success, true);
  assert.equal('role' in parsed.data, false);
});

test('Validation: business seller requires RNE and slogan; individual does not', () => {
  const bizMissing = registerSellerSchema.safeParse({
    sellerType: 'SELLER_BUSINESS',
    fullName: 'Pro Seller',
    email: 'pro@sportouch.tn',
    phone: '+216 71 000 000',
    password: 'Password123!',
    shopName: 'Pro Shop Tunis',
    description: 'Boutique de sport professionnelle basée à Tunis.',
    city: 'Tunis',
    sportIds: [1],
  });
  assert.equal(bizMissing.success, false);
  const paths = bizMissing.error.issues.map((i) => i.path[0]);
  assert.ok(paths.includes('rneNumber'));
  assert.ok(paths.includes('slogan'));

  const indOk = registerSellerSchema.safeParse({
    sellerType: 'SELLER_INDIVIDUAL',
    fullName: 'Particulier Seller',
    email: 'part@sportouch.tn',
    phone: '+216 22 000 000',
    password: 'Password123!',
    shopName: 'Matériel Occasion Ali',
    description: 'Vente de raquettes et ballons d’occasion bien entretenus.',
    city: 'Sousse',
    sportIds: [1, 2],
  });
  assert.equal(indOk.success, true);
});

test('Validation: moderation reason required and TND uses 3 decimals', () => {
  assert.equal(reasonSchema.safeParse({ reason: '' }).success, false);
  assert.equal(reasonSchema.safeParse({ reason: 'Non conforme' }).success, true);

  assert.equal(toTndString(0), '0.000');
  assert.equal(toTndString(29), '29.000');
  assert.equal(toTndString(79.5), '79.500');
});

test('HTTP integration: Express app serves /api/health and guards protected endpoints', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const healthRes = await fetch(`${baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.status, 'ok');
    assert.equal(health.currency, 'TND');

    const guardedPaths = [
      '/api/auth/me',
      '/api/buyer/access-check',
      '/api/seller/me',
      '/api/seller/workspace',
      '/api/admin/overview',
      '/api/admin/sellers',
      '/api/admin/users',
      '/api/admin/logs',
    ];

    for (const path of guardedPaths) {
      const r = await fetch(`${baseUrl}${path}`);
      assert.equal(r.status, 401, `Expected 401 for unauthenticated ${path}, got ${r.status}`);
    }

    const unknownRes = await fetch(`${baseUrl}/api/does-not-exist`);
    assert.equal(unknownRes.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
