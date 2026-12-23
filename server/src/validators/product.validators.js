import { z } from 'zod';

const MAX_PRICE = 9999999.999;

function parseJsonField(val) {
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (trimmed === '') return undefined;
    try {
      return JSON.parse(trimmed);
    } catch {
      return val;
    }
  }
  return val;
}

function parseIdList(val) {
  if (val === undefined || val === null || val === '') return undefined;
  if (Array.isArray(val)) return val.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
    } catch {
      return val
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
    }
  }
  return undefined;
}

const priceSchema = z.preprocess(
  (v) => (typeof v === 'string' ? Number(v.replace(',', '.')) : v),
  z
    .number({ invalid_type_error: 'Prix invalide.' })
    .min(0.001, 'Le prix doit être supérieur à 0 TND.')
    .max(MAX_PRICE, 'Prix trop élevé.')
);

const variantSchema = z.object({
  name: z.string().trim().min(1, 'Nom de variante requis.').max(120),
  priceTnd: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? undefined : typeof v === 'string' ? Number(v.replace(',', '.')) : v),
    z.number().min(0.001, 'Prix de variante invalide.').max(MAX_PRICE).optional()
  ),
  stock: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : Number(v)),
    z.number({ invalid_type_error: 'Stock invalide.' }).int('Stock invalide.').min(0, 'Stock invalide.').max(1000000)
  ),
});

export const productCreateSchema = z.object({
  name: z.string().trim().min(3, 'Nom du produit requis (min. 3 caractères).').max(140),
  description: z.string().trim().min(20, 'Description requise (min. 20 caractères).').max(4000),
  sportId: z.preprocess((v) => Number(v), z.number({ invalid_type_error: 'Sport invalide.' }).int().positive('Sport invalide.')),
  condition: z.enum(['NEW', 'USED'], {
    errorMap: () => ({ message: 'État du produit invalide (Neuf ou Occasion).' }),
  }),
  priceTnd: priceSchema,
  stock: z.preprocess(
    (v) => (v === '' || v === null || v === undefined ? 0 : Number(v)),
    z.number({ invalid_type_error: 'Stock invalide.' }).int('Stock invalide.').min(0, 'Stock invalide.').max(1000000)
  ),
  attributes: z.preprocess(
    parseJsonField,
    z.record(z.string(), z.union([z.string(), z.number()])).default({})
  ),
  variants: z.preprocess(
    parseJsonField,
    z
      .array(variantSchema)
      .max(20, '20 variantes maximum.')
      .default([])
  )
    .refine((list) => {
      const names = list.map((v) => v.name.toLowerCase());
      return new Set(names).size === names.length;
    }, 'Les noms de variantes doivent être uniques.'),
});

export const productUpdateSchema = productCreateSchema
  .extend({
    keepImageIds: z.preprocess(parseIdList, z.array(z.number().int().positive()).optional()),
  })
  .partial();

export const productFlagSchema = z.object({
  reason: z.string().trim().min(5, 'Motif de signalement requis (min. 5 caractères).').max(1000),
});

export const productAppealSchema = z.object({
  message: z.string().trim().min(15, 'Veuillez détailler votre recours (min. 15 caractères).').max(1500),
});

export const resolveFlagSchema = z.object({
  status: z.enum(['RESOLVED', 'DISMISSED'], {
    errorMap: () => ({ message: 'Décision de signalement invalide.' }),
  }),
  adminNote: z.string().trim().max(1000).optional().or(z.literal('')),
  suspendProduct: z.boolean().optional().default(false),
});
