import { Router } from 'express';
import { requireAuth, requireRole, requireApprovedSeller } from '../middleware/auth.js';
import { validateBody, validateIdParam } from '../middleware/validate.js';
import { uploadLogo, uploadProductImages } from '../middleware/upload.js';
import { updateSellerProfileSchema, sellerAppealSchema } from '../validators/auth.validators.js';
import {
  productCreateSchema,
  productUpdateSchema,
  productAppealSchema,
} from '../validators/product.validators.js';
import { orderReasonSchema } from '../validators/order.validators.js';
import {
  listSellerOrders,
  getSellerOrder,
  sellerOrderAction,
  confirmOrderReturn,
} from '../controllers/sellerOrder.controller.js';
import { contestReturnSchema } from '../validators/phase4.validators.js';
import {
  listSellerReturns,
  markReturnReceived,
  refundReturn,
  contestReturn,
} from '../controllers/return.controller.js';
import { listSellerDisputes } from '../controllers/dispute.controller.js';
import { listSellerInvoices } from '../controllers/invoice.controller.js';
import {
  getMySellerProfile,
  updateMySellerProfile,
  submitAppeal,
  getSellerWorkspace,
} from '../controllers/seller.controller.js';
import {
  listMyProducts,
  getMyProduct,
  createProduct,
  updateProduct,
  archiveProduct,
  unarchiveProduct,
  deleteProduct,
  appealProduct,
} from '../controllers/sellerProduct.controller.js';

const router = Router();

router.use(requireAuth, requireRole('SELLER_INDIVIDUAL', 'SELLER_BUSINESS'));

router.get('/me', getMySellerProfile);
router.patch('/me', uploadLogo.single('logo'), validateBody(updateSellerProfileSchema), updateMySellerProfile);
router.post('/appeal', validateBody(sellerAppealSchema), submitAppeal);
router.get('/workspace', requireApprovedSeller, getSellerWorkspace);

// Phase 2 — Seller listings (approved sellers only)
router.get('/products', requireApprovedSeller, listMyProducts);
router.post(
  '/products',
  requireApprovedSeller,
  uploadProductImages.array('images', 6),
  validateBody(productCreateSchema),
  createProduct
);
router.get('/products/:id', requireApprovedSeller, validateIdParam('id'), getMyProduct);
router.patch(
  '/products/:id',
  requireApprovedSeller,
  validateIdParam('id'),
  uploadProductImages.array('images', 6),
  validateBody(productUpdateSchema),
  updateProduct
);
router.post('/products/:id/archive', requireApprovedSeller, validateIdParam('id'), archiveProduct);
router.post('/products/:id/unarchive', requireApprovedSeller, validateIdParam('id'), unarchiveProduct);
router.post(
  '/products/:id/appeal',
  requireApprovedSeller,
  validateIdParam('id'),
  validateBody(productAppealSchema),
  appealProduct
);
router.delete('/products/:id', requireApprovedSeller, validateIdParam('id'), deleteProduct);

// Phase 3 — Seller orders (ownership enforced in controller: sellerProfileId)
router.get('/orders', requireApprovedSeller, listSellerOrders);
router.get('/orders/:id', requireApprovedSeller, validateIdParam('id'), getSellerOrder);
router.post('/orders/:id/confirm', requireApprovedSeller, validateIdParam('id'), sellerOrderAction('confirm'));
router.post('/orders/:id/ship', requireApprovedSeller, validateIdParam('id'), sellerOrderAction('ship'));
router.post('/orders/:id/deliver', requireApprovedSeller, validateIdParam('id'), sellerOrderAction('deliver'));
router.post(
  '/orders/:id/refuse',
  requireApprovedSeller,
  validateIdParam('id'),
  validateBody(orderReasonSchema),
  sellerOrderAction('refuse')
);
router.post(
  '/orders/:id/cancel',
  requireApprovedSeller,
  validateIdParam('id'),
  validateBody(orderReasonSchema),
  sellerOrderAction('cancel')
);
router.post('/orders/:id/confirm-return', requireApprovedSeller, validateIdParam('id'), confirmOrderReturn);

// Phase 4 — Seller returns & delivery disputes
router.get('/returns', requireApprovedSeller, listSellerReturns);
router.post('/returns/:id/receive', requireApprovedSeller, validateIdParam('id'), markReturnReceived);
router.post('/returns/:id/refund', requireApprovedSeller, validateIdParam('id'), refundReturn);
router.post(
  '/returns/:id/contest',
  requireApprovedSeller,
  validateIdParam('id'),
  validateBody(contestReturnSchema),
  contestReturn
);
router.get('/disputes', requireApprovedSeller, listSellerDisputes);

// Phase 5 — Seller invoices (commission & subscription, own shop only)
router.get('/invoices', listSellerInvoices);

export default router;
