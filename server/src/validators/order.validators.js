import { z } from 'zod';

const phoneRegex = /^[+]?[\d\s\-()]{8,20}$/;

function optionalId(val) {
  if (val === undefined || val === null || val === '' || val === 'null' || val === 'undefined') return null;
  const n = Number(val);
  return Number.isInteger(n) && n > 0 ? n : NaN;
}

export const cartAddSchema = z.object({
  productId: z.preprocess((v) => Number(v), z.number({ invalid_type_error: 'Produit invalide.' }).int().positive('Produit invalide.')),
  variantId: z.preprocess(optionalId, z.number().int().positive().nullable()).default(null),
  quantity: z.preprocess(
    (v) => (v === undefined || v === null || v === '' ? 1 : Number(v)),
    z.number({ invalid_type_error: 'Quantité invalide.' }).int().min(1, 'Quantité invalide.').max(99, '99 unités maximum par article.')
  ),
});

export const cartUpdateSchema = z.object({
  quantity: z.preprocess(
    (v) => Number(v),
    z.number({ invalid_type_error: 'Quantité invalide.' }).int().min(1, 'Quantité invalide.').max(99, '99 unités maximum par article.')
  ),
});

export const checkoutSchema = z.object({
  paymentMethod: z.enum(['COD', 'ONLINE_DEMO'], {
    errorMap: () => ({ message: 'Mode de paiement invalide (livraison ou démo en ligne).' }),
  }),
  shipping: z.object({
    fullName: z.string().trim().min(2, 'Nom complet requis.').max(120),
    phone: z.string().trim().regex(phoneRegex, 'Numéro de téléphone invalide.'),
    addressLine: z.string().trim().min(5, 'Adresse requise (min. 5 caractères).').max(255),
    city: z.string().trim().min(2, 'Ville requise.').max(80),
    postalCode: z.string().trim().max(16).optional().or(z.literal('')),
    notes: z.string().trim().max(500).optional().or(z.literal('')),
  }),
});

export const orderReasonSchema = z.object({
  reason: z.string().trim().min(5, 'Un motif est requis (min. 5 caractères).').max(1000),
});

export const simulatePaymentSchema = z.object({
  outcome: z.enum(['SUCCESS', 'FAIL'], {
    errorMap: () => ({ message: 'Résultat de paiement invalide.' }),
  }),
});
