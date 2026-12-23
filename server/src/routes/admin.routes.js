import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateIdParam } from '../middleware/validate.js';
import {
  reasonSchema,
  optionalReasonSchema,
  updatePlanSchema,
  createHolidaySchema,
} from '../validators/auth.validators.js';
import { resolveFlagSchema } from '../validators/product.validators.js';
import { listAllOrders } from '../controllers/order.controller.js';
import { resolveReturnSchema, resolveDisputeSchema } from '../validators/phase4.validators.js';
import { listAdminReturns, resolveContestedReturn } from '../controllers/return.controller.js';
import { listAdminDisputes, resolveDispute } from '../controllers/dispute.controller.js';
import { generateSubscriptionsSchema } from '../validators/phase5.validators.js';
import {
  listAdminInvoices,
  generateSubscriptionInvoices,
  getAdminStatistics,
} from '../controllers/invoice.controller.js';
import {
  listProductsAdmin,
  approveProduct,
  rejectProduct,
  suspendProduct,
  unsuspendProduct,
  listFlags,
  resolveFlag,
} from '../controllers/productAdmin.controller.js';
import {
  getOverview,
  listSellers,
  approveSeller,
  rejectSeller,
  suspendSeller,
  unsuspendSeller,
  listUsers,
  suspendUser,
  unsuspendUser,
  deleteUser,
  listPlans,
  updatePlan,
  listHolidays,
  createHoliday,
  deleteHoliday,
  listActionLogs,
} from '../controllers/admin.controller.js';

const router = Router();

router.use(requireAuth, requireRole('ADMIN'));

router.get('/overview', getOverview);

router.get('/sellers', listSellers);
router.post('/sellers/:id/approve', validateIdParam('id'), validateBody(optionalReasonSchema), approveSeller);
router.post('/sellers/:id/reject', validateIdParam('id'), validateBody(reasonSchema), rejectSeller);
router.post('/sellers/:id/suspend', validateIdParam('id'), validateBody(reasonSchema), suspendSeller);
router.post('/sellers/:id/unsuspend', validateIdParam('id'), validateBody(optionalReasonSchema), unsuspendSeller);

router.get('/users', listUsers);
router.post('/users/:id/suspend', validateIdParam('id'), validateBody(reasonSchema), suspendUser);
router.post('/users/:id/unsuspend', validateIdParam('id'), validateBody(optionalReasonSchema), unsuspendUser);
router.delete('/users/:id', validateIdParam('id'), deleteUser);

router.get('/plans', listPlans);
router.patch('/plans/:id', validateIdParam('id'), validateBody(updatePlanSchema), updatePlan);

router.get('/holidays', listHolidays);
router.post('/holidays', validateBody(createHolidaySchema), createHoliday);
router.delete('/holidays/:id', validateIdParam('id'), deleteHoliday);

router.get('/logs', listActionLogs);

// Phase 2 — Product moderation & flags
router.get('/products', listProductsAdmin);
router.post('/products/:id/approve', validateIdParam('id'), validateBody(optionalReasonSchema), approveProduct);
router.post('/products/:id/reject', validateIdParam('id'), validateBody(reasonSchema), rejectProduct);
router.post('/products/:id/suspend', validateIdParam('id'), validateBody(reasonSchema), suspendProduct);
router.post('/products/:id/unsuspend', validateIdParam('id'), validateBody(optionalReasonSchema), unsuspendProduct);

router.get('/flags', listFlags);
router.post('/flags/:id/resolve', validateIdParam('id'), validateBody(resolveFlagSchema), resolveFlag);

// Phase 3 — Read-only orders oversight
router.get('/orders', listAllOrders);

// Phase 4 — Contested returns & delivery disputes
router.get('/returns', listAdminReturns);
router.post(
  '/returns/:id/resolve',
  validateIdParam('id'),
  validateBody(resolveReturnSchema),
  resolveContestedReturn
);
router.get('/disputes', listAdminDisputes);
router.post(
  '/disputes/:id/resolve',
  validateIdParam('id'),
  validateBody(resolveDisputeSchema),
  resolveDispute
);

// Phase 5 — Invoices, fees & platform statistics
router.get('/invoices', listAdminInvoices);
router.post(
  '/invoices/generate-subscriptions',
  validateBody(generateSubscriptionsSchema),
  generateSubscriptionInvoices
);
router.get('/statistics', getAdminStatistics);

export default router;
