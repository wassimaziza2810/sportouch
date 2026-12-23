import { z } from 'zod';

const phoneRegex = /^[+]?[\d\s\-()]{8,20}$/;

function parseIdArray(val) {
  if (val === undefined || val === null || val === '') return [];
  if (Array.isArray(val)) return val.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
  if (typeof val === 'string') {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) {
        return parsed.map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0);
      }
    } catch {
      return val
        .split(',')
        .map((v) => Number(v.trim()))
        .filter((n) => Number.isInteger(n) && n > 0);
    }
  }
  return [];
}

export const registerBuyerSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom complet requis (min. 2 caractères).').max(120),
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(191),
  phone: z.string().trim().regex(phoneRegex, 'Numéro de téléphone invalide.'),
  password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.').max(128),
  favouriteSportIds: z.preprocess(parseIdArray, z.array(z.number().int().positive()).max(12)).default([]),
});

export const registerSellerSchema = z
  .object({
    sellerType: z.enum(['SELLER_INDIVIDUAL', 'SELLER_BUSINESS'], {
      errorMap: () => ({ message: 'Type de vendeur invalide.' }),
    }),
    fullName: z.string().trim().min(2, 'Nom complet requis.').max(120),
    email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(191),
    phone: z.string().trim().regex(phoneRegex, 'Numéro de téléphone invalide.'),
    password: z.string().min(8, 'Le mot de passe doit contenir au moins 8 caractères.').max(128),
    shopName: z.string().trim().min(3, 'Nom de boutique requis (min. 3 caractères).').max(120),
    slogan: z.string().trim().max(160).optional().or(z.literal('')),
    description: z.string().trim().min(20, 'Description requise (min. 20 caractères).').max(2000),
    city: z.string().trim().min(2, 'Ville requise.').max(80),
    rneNumber: z.string().trim().max(40).optional().or(z.literal('')),
    planCode: z.enum(['BASIC', 'SILVER', 'GOLD']).default('BASIC'),
    sportIds: z.preprocess(parseIdArray, z.array(z.number().int().positive()).min(1, 'Sélectionnez au moins un sport.').max(12)),
  })
  .superRefine((data, ctx) => {
    if (data.sellerType === 'SELLER_BUSINESS') {
      if (!data.rneNumber || data.rneNumber.trim().length < 6) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['rneNumber'],
          message: 'Le numéro RNE est obligatoire pour un vendeur professionnel.',
        });
      }
      if (!data.slogan || data.slogan.trim().length < 4) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['slogan'],
          message: 'Un slogan est requis pour une boutique professionnelle.',
        });
      }
    }
  });

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Adresse e-mail invalide.'),
  password: z.string().min(1, 'Mot de passe requis.'),
});

export const updateMeSchema = z.object({
  fullName: z.string().trim().min(2, 'Nom complet requis.').max(120).optional(),
  phone: z.string().trim().regex(phoneRegex, 'Numéro de téléphone invalide.').optional(),
  favouriteSportIds: z.preprocess(
    (v) => (v === undefined ? undefined : parseIdArray(v)),
    z.array(z.number().int().positive()).max(12).optional()
  ),
});

export const updateSellerProfileSchema = z.object({
  slogan: z.string().trim().max(160).optional().or(z.literal('')),
  description: z.string().trim().min(20, 'Description requise (min. 20 caractères).').max(2000).optional(),
  city: z.string().trim().min(2, 'Ville requise.').max(80).optional(),
  sportIds: z.preprocess(
    (v) => (v === undefined ? undefined : parseIdArray(v)),
    z.array(z.number().int().positive()).min(1, 'Sélectionnez au moins un sport.').max(12).optional()
  ),
});

export const sellerAppealSchema = z.object({
  message: z.string().trim().min(15, 'Veuillez détailler votre recours (min. 15 caractères).').max(1500),
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(5, 'Une justification est requise (min. 5 caractères).').max(1000),
});

export const optionalReasonSchema = z.object({
  reason: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const updatePlanSchema = z.object({
  nameFr: z.string().trim().min(2).max(64).optional(),
  descriptionFr: z.string().trim().min(5).max(500).optional(),
  monthlyPriceTnd: z
    .preprocess((v) => Number(v), z.number().min(0, 'Prix invalide.').max(99999))
    .optional(),
  maxActiveProducts: z
    .preprocess((v) => (v === '' || v === null ? null : Number(v)), z.number().int().min(1).max(100000).nullable())
    .optional(),
  commissionRatePct: z
    .preprocess((v) => Number(v), z.number().min(0).max(50))
    .optional(),
});

export const createHolidaySchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date invalide (AAAA-MM-JJ).'),
  labelFr: z.string().trim().min(2, 'Libellé requis.').max(120),
  isRecurringYearly: z.boolean().default(false),
});
