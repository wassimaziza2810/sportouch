import { z } from 'zod';

// Billing month for monthly plan subscription invoices (YYYY-MM).
export const generateSubscriptionsSchema = z.object({
  month: z.string().trim().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mois invalide (format AAAA-MM).'),
});
