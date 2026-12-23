import { prisma } from '../config/prisma.js';
import { recordActionLog } from '../utils/audit.js';
import { serializeProduct } from '../utils/productRules.js';

const RESERVED_QUERY_KEYS = new Set([
  'q',
  'sport',
  'condition',
  'seller',
  'city',
  'minPrice',
  'maxPrice',
  'sort',
  'page',
  'limit',
]);

const PUBLIC_PRODUCT_INCLUDE = {
  images: { orderBy: { sortOrder: 'asc' } },
  variants: { orderBy: { sortOrder: 'asc' } },
  sport: { select: { id: true, slug: true, nameFr: true, icon: true, filterSchema: true } },
  sellerProfile: {
    select: {
      id: true,
      shopName: true,
      shopSlug: true,
      city: true,
      logoUrl: true,
      sellerType: true,
      slogan: true,
    },
  },
};

export function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawLimit = Number.parseInt(query.limit, 10) || 12;
  const limit = Math.min(Math.max(rawLimit, 1), 48);
  return { page, limit, skip: (page - 1) * limit };
}

export async function resolveSportFilter(rawSport) {
  if (rawSport === undefined || rawSport === null || String(rawSport).trim() === '') return null;
  const value = String(rawSport).trim();
  if (/^\d+$/.test(value)) {
    return prisma.sport.findUnique({ where: { id: Number(value) } });
  }
  return prisma.sport.findUnique({ where: { slug: value } });
}

// Build a Prisma "where" clause for the public catalog from query params.
export function buildProductWhere(query, sport, baseWhere = {}) {
  const and = [
    { status: 'APPROVED' },
    {
      sellerProfile: {
        approvalStatus: 'APPROVED',
        user: { status: 'ACTIVE' },
      },
    },
    baseWhere,
  ];

  const q = query.q !== undefined ? String(query.q).trim() : '';
  if (q) {
    and.push({
      OR: [
        { name: { contains: q } },
        { description: { contains: q } },
        { sellerProfile: { shopName: { contains: q } } },
      ],
    });
  }

  if (sport) {
    and.push({ sportId: sport.id });
  } else if (query.sport !== undefined && String(query.sport).trim() !== '') {
    // Unknown sport slug/id -> no results
    and.push({ id: -1 });
  }

  const condition = String(query.condition || '').toUpperCase();
  if (['NEW', 'USED'].includes(condition)) {
    and.push({ condition });
  }

  const seller = query.seller !== undefined ? String(query.seller).trim() : '';
  if (seller) {
    if (/^\d+$/.test(seller)) {
      and.push({ sellerProfileId: Number(seller) });
    } else {
      and.push({ sellerProfile: { shopSlug: seller } });
    }
  }

  const city = query.city !== undefined ? String(query.city).trim() : '';
  if (city) {
    and.push({ sellerProfile: { city: { contains: city } } });
  }

  const minPrice = query.minPrice !== undefined && query.minPrice !== '' ? Number(query.minPrice) : NaN;
  if (Number.isFinite(minPrice)) {
    and.push({ priceTnd: { gte: minPrice } });
  }
  const maxPrice = query.maxPrice !== undefined && query.maxPrice !== '' ? Number(query.maxPrice) : NaN;
  if (Number.isFinite(maxPrice)) {
    and.push({ priceTnd: { lte: maxPrice } });
  }

  // Sport-specific attribute filters: attr_<fieldKey>=<option>
  const schemaFields = sport?.filterSchema?.fields || [];
  for (const field of schemaFields) {
    const raw = query[`attr_${field.key}`];
    if (raw !== undefined && String(raw).trim() !== '') {
      const value = String(raw).trim();
      if (field.options?.includes(value)) {
        and.push({ attributes: { path: `$.${field.key}`, equals: value } });
      } else {
        and.push({ id: -1 });
      }
    }
  }

  // Ignore reserved keys; any other unknown keys are not used as filters.
  void RESERVED_QUERY_KEYS;

  return { AND: and };
}

export function resolveOrderBy(sort) {
  switch (String(sort || '').toLowerCase()) {
    case 'price_asc':
      return [{ priceTnd: 'asc' }, { id: 'desc' }];
    case 'price_desc':
      return [{ priceTnd: 'desc' }, { id: 'desc' }];
    case 'name_asc':
      return [{ name: 'asc' }, { id: 'desc' }];
    case 'popular':
      // Best sellers: products with the most ordered units first, then newest.
      return [{ orderItems: { _count: 'desc' } }, { createdAt: 'desc' }, { id: 'desc' }];
    case 'recent':
    default:
      return [{ createdAt: 'desc' }, { id: 'desc' }];
  }
}

async function queryProducts(query, baseWhere = {}) {
  const { page, limit, skip } = parsePagination(query);
  const sport = await resolveSportFilter(query.sport);
  const where = buildProductWhere(query, sport, baseWhere);
  const orderBy = resolveOrderBy(query.sort);

  const [total, rows] = await Promise.all([
    prisma.product.count({ where }),
    prisma.product.findMany({
      where,
      orderBy,
      skip,
      take: limit,
      include: PUBLIC_PRODUCT_INCLUDE,
    }),
  ]);

  return {
    products: rows.map((p) => serializeProduct(p)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function listProducts(req, res, next) {
  try {
    const result = await queryProducts(req.query);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function getProduct(req, res, next) {
  try {
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.id,
        status: 'APPROVED',
        sellerProfile: {
          approvalStatus: 'APPROVED',
          user: { status: 'ACTIVE' },
        },
      },
      include: {
        ...PUBLIC_PRODUCT_INCLUDE,
        sellerProfile: {
          select: {
            id: true,
            shopName: true,
            shopSlug: true,
            city: true,
            logoUrl: true,
            sellerType: true,
            slogan: true,
            description: true,
            createdAt: true,
            user: { select: { id: true, fullName: true } },
          },
        },
      },
    });

    if (!product) {
      return res.status(404).json({ message: 'Produit introuvable ou non disponible.' });
    }

    return res.json({ product: serializeProduct(product, { includeSeller: true }) });
  } catch (err) {
    return next(err);
  }
}

export async function flagProduct(req, res, next) {
  try {
    const product = await prisma.product.findFirst({
      where: {
        id: req.params.id,
        status: 'APPROVED',
        sellerProfile: { approvalStatus: 'APPROVED', user: { status: 'ACTIVE' } },
      },
      select: { id: true, name: true },
    });

    if (!product) {
      return res.status(404).json({ message: 'Produit introuvable ou non disponible.' });
    }

    const existing = await prisma.productFlag.findFirst({
      where: { productId: product.id, reporterId: req.user.id, status: 'OPEN' },
    });
    if (existing) {
      return res.status(409).json({
        message: 'Vous avez déjà signalé ce produit. L’administration va l’examiner.',
        code: 'FLAG_ALREADY_OPEN',
      });
    }

    const flag = await prisma.$transaction(async (tx) => {
      const created = await tx.productFlag.create({
        data: {
          productId: product.id,
          reporterId: req.user.id,
          reason: req.body.reason,
        },
      });
      await recordActionLog(tx, {
        actorId: req.user.id,
        entityType: 'PRODUCT',
        entityId: product.id,
        action: 'PRODUCT_FLAGGED',
        reason: req.body.reason,
      });
      return created;
    });

    return res.status(201).json({
      message: 'Signalement envoyé à l’administration. Merci.',
      flag: { id: flag.id, status: flag.status, createdAt: flag.createdAt },
    });
  } catch (err) {
    return next(err);
  }
}

export { queryProducts };
