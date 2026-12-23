import { toTndString } from './currency.js';

// Products with these statuses count toward the seller plan's active listing limit.
export const ACTIVE_LISTING_STATUSES = ['PENDING', 'APPROVED', 'SUSPENDED'];
export const MAX_PRODUCT_IMAGES = 6;
export const MAX_PRODUCT_VARIANTS = 20;

export function expectedConditionForRole(role) {
  if (role === 'SELLER_INDIVIDUAL') return 'USED';
  if (role === 'SELLER_BUSINESS') return 'NEW';
  return null;
}

export function isConditionAllowed(role, condition) {
  return expectedConditionForRole(role) === condition;
}

export function checkPlanLimit(plan, activeCount) {
  const max = plan?.maxActiveProducts;
  if (max === null || max === undefined) {
    return { allowed: true, remaining: null };
  }
  if (activeCount >= max) {
    return {
      allowed: false,
      remaining: 0,
      message: `Limite de votre forfait atteinte (${max} annonces actives). Archivez une annonce ou changez de forfait.`,
    };
  }
  return { allowed: true, remaining: max - activeCount };
}

// Validate sport-specific filter values against the sport's filterSchema.
export function validateProductAttributes(sport, rawAttributes) {
  const attributes = {};
  const errors = {};
  if (rawAttributes === undefined || rawAttributes === null || rawAttributes === '') {
    return { attributes, errors };
  }
  if (typeof rawAttributes !== 'object' || Array.isArray(rawAttributes)) {
    return { attributes, errors: { attributes: 'Attributs invalides.' } };
  }
  const fields = sport?.filterSchema?.fields || [];
  for (const [key, value] of Object.entries(rawAttributes)) {
    if (value === undefined || value === null || value === '') continue;
    const field = fields.find((f) => f.key === key);
    if (!field) {
      errors[`attributes.${key}`] = 'Attribut inconnu pour ce sport.';
      continue;
    }
    const str = String(value);
    if (!Array.isArray(field.options) || !field.options.includes(str)) {
      errors[`attributes.${key}`] = `Valeur invalide pour « ${field.labelFr} ».`;
      continue;
    }
    attributes[key] = str;
  }
  return { attributes, errors };
}

// Compute available stock: sum of active variants when variants exist, else base stock.
export function computeAvailableStock(product) {
  const variants = product.variants || [];
  if (variants.length > 0) {
    return variants.filter((v) => v.isActive !== false).reduce((sum, v) => sum + (v.stock || 0), 0);
  }
  return product.stock || 0;
}

export function serializeProduct(product, { includeSeller = false } = {}) {
  if (!product) return null;

  const images = (product.images || [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((i) => ({ id: i.id, url: i.url, sortOrder: i.sortOrder }));

  const variants = (product.variants || [])
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((v) => ({
      id: v.id,
      name: v.name,
      priceTnd: v.priceTnd !== null && v.priceTnd !== undefined ? toTndString(v.priceTnd) : null,
      stock: v.stock,
      isActive: v.isActive,
    }));

  const base = {
    id: product.id,
    name: product.name,
    description: product.description,
    condition: product.condition,
    priceTnd: toTndString(product.priceTnd),
    baseStock: product.stock,
    stock: computeAvailableStock(product),
    attributes: product.attributes || {},
    status: product.status,
    rejectionReason: product.rejectionReason || null,
    suspensionReason: product.suspensionReason || null,
    appealMessage: product.appealMessage || null,
    appealStatus: product.appealStatus || 'NONE',
    appealSubmittedAt: product.appealSubmittedAt || null,
    appealReviewedAt: product.appealReviewedAt || null,
    approvedAt: product.approvedAt || null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    images,
    variants,
  };

  if (product.sport) {
    base.sport = {
      id: product.sport.id,
      slug: product.sport.slug,
      nameFr: product.sport.nameFr,
      icon: product.sport.icon,
      filterSchema: product.sport.filterSchema || null,
    };
  }

  if (product.sellerProfile) {
    const sp = product.sellerProfile;
    base.seller = {
      id: sp.id,
      shopName: sp.shopName,
      shopSlug: sp.shopSlug,
      city: sp.city,
      logoUrl: sp.logoUrl || null,
      sellerType: sp.sellerType,
      ...(sp.slogan !== undefined ? { slogan: sp.slogan } : {}),
      ...(sp.description !== undefined ? { description: sp.description } : {}),
    };
    if (includeSeller && sp.user) {
      base.seller.user = {
        id: sp.user.id,
        fullName: sp.user.fullName,
        email: sp.user.email,
        status: sp.user.status,
      };
    }
  }

  if (product._count) {
    base.counts = product._count;
  }

  return base;
}
