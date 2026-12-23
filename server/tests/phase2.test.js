import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import {
  productCreateSchema,
  productUpdateSchema,
  productFlagSchema,
  productAppealSchema,
  resolveFlagSchema,
} from '../src/validators/product.validators.js';
import {
  isConditionAllowed,
  checkPlanLimit,
  validateProductAttributes,
  computeAvailableStock,
  serializeProduct,
} from '../src/utils/productRules.js';
import { buildProductWhere, parsePagination, resolveOrderBy } from '../src/controllers/catalog.controller.js';

const FOOTBALL_SPORT = {
  id: 1,
  slug: 'football',
  filterSchema: {
    fields: [
      { key: 'surface', labelFr: 'Surface', options: ['Gazon', 'Synthétique', 'Salle'] },
      { key: 'size', labelFr: 'Pointure / Taille', options: ['S', 'M', 'L', '42'] },
    ],
  },
};

test('Phase 2 rules: seller role locks item condition (used for individuals, new for businesses)', () => {
  assert.equal(isConditionAllowed('SELLER_INDIVIDUAL', 'USED'), true);
  assert.equal(isConditionAllowed('SELLER_INDIVIDUAL', 'NEW'), false);
  assert.equal(isConditionAllowed('SELLER_BUSINESS', 'NEW'), true);
  assert.equal(isConditionAllowed('SELLER_BUSINESS', 'USED'), false);
  assert.equal(isConditionAllowed('BUYER', 'NEW'), false);
});

test('Phase 2 rules: plan active listing limit', () => {
  const basic = { maxActiveProducts: 15 };
  assert.equal(checkPlanLimit(basic, 14).allowed, true);
  assert.equal(checkPlanLimit(basic, 14).remaining, 1);
  const blocked = checkPlanLimit(basic, 15);
  assert.equal(blocked.allowed, false);
  assert.match(blocked.message, /Limite/);

  const gold = { maxActiveProducts: null };
  assert.equal(checkPlanLimit(gold, 9999).allowed, true);
  assert.equal(checkPlanLimit(gold, 9999).remaining, null);
});

test('Phase 2 rules: product attributes are validated against the sport filter schema', () => {
  const ok = validateProductAttributes(FOOTBALL_SPORT, { surface: 'Gazon', size: '42', empty: '' });
  assert.deepEqual(ok.errors, {});
  assert.deepEqual(ok.attributes, { surface: 'Gazon', size: '42' });

  const unknownKey = validateProductAttributes(FOOTBALL_SPORT, { weight: '10kg' });
  assert.ok(unknownKey.errors['attributes.weight']);

  const badOption = validateProductAttributes(FOOTBALL_SPORT, { surface: 'Béton' });
  assert.ok(badOption.errors['attributes.surface']);
});

test('Phase 2 rules: stock uses active variants when present, else base stock', () => {
  assert.equal(computeAvailableStock({ stock: 7, variants: [] }), 7);
  assert.equal(
    computeAvailableStock({
      stock: 0,
      variants: [
        { stock: 3, isActive: true },
        { stock: 5, isActive: true },
        { stock: 9, isActive: false },
      ],
    }),
    8
  );
});

test('Phase 2 rules: product serialization formats TND with 3 decimals', () => {
  const serialized = serializeProduct({
    id: 1,
    name: 'Ballon',
    description: 'Desc',
    condition: 'NEW',
    priceTnd: 89,
    stock: 4,
    attributes: { surface: 'Gazon' },
    status: 'APPROVED',
    images: [],
    variants: [{ id: 1, name: 'Taille 5', priceTnd: 99.5, stock: 2, isActive: true, sortOrder: 0 }],
  });
  assert.equal(serialized.priceTnd, '89.000');
  assert.equal(serialized.variants[0].priceTnd, '99.500');
  assert.equal(serialized.stock, 2);
  assert.equal(serialized.attributes.surface, 'Gazon');
});

test('Validation: product create accepts multipart strings and JSON variants', () => {
  const parsed = productCreateSchema.safeParse({
    name: 'Ballon de football',
    description: 'Ballon cousu main pour gazon et synthétique, très bonne qualité.',
    sportId: '1',
    condition: 'NEW',
    priceTnd: '89.5',
    stock: '10',
    attributes: JSON.stringify({ surface: 'Gazon' }),
    variants: JSON.stringify([
      { name: 'Taille 4', priceTnd: '79', stock: '4' },
      { name: 'Taille 5', priceTnd: '', stock: 6 },
    ]),
    status: 'APPROVED',
    role: 'ADMIN',
  });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.priceTnd, 89.5);
  assert.equal(parsed.data.sportId, 1);
  assert.deepEqual(parsed.data.attributes, { surface: 'Gazon' });
  assert.equal(parsed.data.variants.length, 2);
  assert.equal(parsed.data.variants[1].priceTnd, undefined);
  assert.equal('status' in parsed.data, false);
  assert.equal('role' in parsed.data, false);
});

test('Validation: product rejects bad price, duplicate variants, invalid condition', () => {
  const base = {
    name: 'Ballon de football',
    description: 'Ballon cousu main pour gazon et synthétique, très bonne qualité.',
    sportId: 1,
    condition: 'NEW',
    priceTnd: '89.000',
    stock: 1,
  };
  assert.equal(productCreateSchema.safeParse({ ...base, priceTnd: '0' }).success, false);
  assert.equal(productCreateSchema.safeParse({ ...base, priceTnd: '-5' }).success, false);
  assert.equal(productCreateSchema.safeParse({ ...base, condition: 'REFURBISHED' }).success, false);
  assert.equal(
    productCreateSchema.safeParse({
      ...base,
      variants: [
        { name: 'Taille 42', stock: 1 },
        { name: 'taille 42', stock: 2 },
      ],
    }).success,
    false
  );
});

test('Validation: product update is partial and accepts keepImageIds', () => {
  const parsed = productUpdateSchema.safeParse({ name: 'Nouveau nom', keepImageIds: '[1,2]' });
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.name, 'Nouveau nom');
  assert.deepEqual(parsed.data.keepImageIds, [1, 2]);
});

test('Validation: flag, product appeal and flag resolution rules', () => {
  assert.equal(productFlagSchema.safeParse({ reason: 'ab' }).success, false);
  assert.equal(productFlagSchema.safeParse({ reason: 'Photo trompeuse' }).success, true);

  assert.equal(productAppealSchema.safeParse({ message: 'trop court' }).success, false);
  assert.equal(
    productAppealSchema.safeParse({ message: 'J’ai corrigé les photos et la description.' }).success,
    true
  );

  assert.equal(resolveFlagSchema.safeParse({ status: 'DISMISSED' }).success, true);
  assert.equal(
    resolveFlagSchema.safeParse({ status: 'RESOLVED', adminNote: 'Annonce retirée', suspendProduct: true }).success,
    true
  );
  assert.equal(resolveFlagSchema.safeParse({ status: 'OPEN' }).success, false);
});

test('Catalog: public query builder filters approved, sport, condition, price, seller and attributes', () => {
  const where = buildProductWhere(
    {
      q: 'ballon',
      condition: 'new',
      seller: 'carthage-sport-pro',
      minPrice: '50',
      maxPrice: '100',
      attr_surface: 'Gazon',
    },
    FOOTBALL_SPORT
  );
  const flattened = JSON.stringify(where);
  assert.ok(flattened.includes('"status":"APPROVED"'));
  assert.ok(flattened.includes('"sportId":1'));
  assert.ok(flattened.includes('"condition":"NEW"'));
  assert.ok(flattened.includes('"shopSlug":"carthage-sport-pro"'));
  assert.ok(flattened.includes('"gte":50'));
  assert.ok(flattened.includes('"lte":100'));
  assert.ok(flattened.includes('"path":"$.surface"'));
  assert.ok(flattened.includes('"equals":"Gazon"'));
  assert.ok(flattened.includes('"contains":"ballon"'));

  // Invalid attribute value returns no results instead of leaking unfiltered products
  const bad = buildProductWhere({ attr_surface: 'Béton' }, FOOTBALL_SPORT);
  assert.ok(JSON.stringify(bad).includes('"id":-1'));
});

test('Catalog: pagination bounds and sorting', () => {
  assert.deepEqual(parsePagination({}), { page: 1, limit: 12, skip: 0 });
  assert.deepEqual(parsePagination({ page: '3', limit: '500' }), { page: 3, limit: 48, skip: 96 });
  assert.equal(resolveOrderBy('price_asc')[0].priceTnd, 'asc');
  assert.equal(resolveOrderBy('price_desc')[0].priceTnd, 'desc');
  assert.equal(resolveOrderBy('unknown')[0].createdAt, 'desc');
});

test('HTTP integration: Phase 2 protected endpoints require authentication', async () => {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const guarded = [
      ['GET', '/api/seller/products'],
      ['POST', '/api/seller/products/1/archive'],
      ['DELETE', '/api/seller/products/1'],
      ['POST', '/api/products/1/flag'],
      ['GET', '/api/admin/products'],
      ['POST', '/api/admin/products/1/approve'],
      ['POST', '/api/admin/products/1/reject'],
      ['GET', '/api/admin/flags'],
      ['POST', '/api/admin/flags/1/resolve'],
    ];

    for (const [method, path] of guarded) {
      const res = await fetch(`${baseUrl}${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: method === 'GET' ? undefined : JSON.stringify({}),
      });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${method} ${path}, got ${res.status}`);
    }

    const legacyButUnsafe = await fetch(`${baseUrl}/api/products/not-an-id`);
    assert.equal(legacyButUnsafe.status, 400);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
