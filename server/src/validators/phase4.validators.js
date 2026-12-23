import { z } from 'zod';

// Reason and photo are optional for a simple return request.
export const returnCreateSchema = z.object({
  reason: z.string().trim().max(1000, 'Motif trop long (1000 caractères max).').optional().or(z.literal('')),
});

export const disputeCreateSchema = z.object({
  reason: z.string().trim().min(5, 'Un motif est requis (min. 5 caractères).').max(1000, 'Motif trop long (1000 caractères max).'),
});

export const contestReturnSchema = z.object({
  reason: z.string().trim().min(5, 'Un motif est requis (min. 5 caractères).').max(1000, 'Motif trop long (1000 caractères max).'),
});

export const resolveReturnSchema = z.object({
  decision: z.enum(['ALLOW_RETURN', 'REJECT_RETURN'], {
    errorMap: () => ({ message: 'Décision invalide.' }),
  }),
  note: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const resolveDisputeSchema = z.object({
  decision: z.enum(['BUYER', 'SELLER'], {
    errorMap: () => ({ message: 'Décision invalide.' }),
  }),
  note: z.string().trim().max(1000, 'Note trop longue (1000 caractères max).').optional().or(z.literal('')),
});

export const reviewCreateSchema = z.object({
  orderItemId: z.preprocess(
    (v) => Number(v),
    z.number({ invalid_type_error: 'Article de commande invalide.' }).int().positive('Article de commande invalide.')
  ),
  rating: z.preprocess(
    (v) => Number(v),
    z.number({ invalid_type_error: 'Note invalide.' }).int().min(1, 'Note de 1 à 5 requise.').max(5, 'Note de 1 à 5 requise.')
  ),
  comment: z.string().trim().max(1000, 'Commentaire trop long (1000 caractères max).').optional().or(z.literal('')),
});
