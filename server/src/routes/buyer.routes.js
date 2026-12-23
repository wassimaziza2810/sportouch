import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validateBody, validateIdParam } from '../middleware/validate.js';
import {
  cartAddSchema,
  cartUpdateSchema,
  checkoutSchema,
  orderReasonSchema,
  simulatePaymentSchema,
} from '../validators/order.validators.js';
import { getCart, addToCart, updateCartItem, removeCartItem, clearCart } from '../controllers/cart.controller.js';
import { checkout } from '../controllers/checkout.controller.js';
import {
  listMyOrders,
  getMyOrder,
  cancelMyOrder,
  completeMyOrder,
  simulatePayment,
} from '../controllers/order.controller.js';
import { uploadAfterSalePhoto } from '../middleware/upload.js';
import {
  returnCreateSchema,
  disputeCreateSchema,
  reviewCreateSchema,
} from '../validators/phase4.validators.js';
import {
  requestReturn,
  listMyReturns,
  sendBackReturn,
  cancelReturn,
} from '../controllers/return.controller.js';
import { openDispute } from '../controllers/dispute.controller.js';
import { createReview, listMyReviews } from '../controllers/review.controller.js';

const router = Router();

// Strictly BUYER-only area. Sellers and admins cannot buy using their non-buyer accounts.
router.use(requireAuth, requireRole('BUYER'));

router.get('/access-check', (req, res) => {
  return res.json({
    ok: true,
    message: 'Accès acheteur vérifié.',
    canPurchase: true,
    favouriteSportCount: req.user.favouriteSports?.length || 0,
  });
});

// Phase 3 — Cart
router.get('/cart', getCart);
router.post('/cart', validateBody(cartAddSchema), addToCart);
router.patch('/cart/:id', validateIdParam('id'), validateBody(cartUpdateSchema), updateCartItem);
router.delete('/cart/:id', validateIdParam('id'), removeCartItem);
router.delete('/cart', clearCart);

// Phase 3 — Checkout & orders
router.post('/checkout', validateBody(checkoutSchema), checkout);
router.get('/orders', listMyOrders);
router.get('/orders/:id', validateIdParam('id'), getMyOrder);
router.post('/orders/:id/cancel', validateIdParam('id'), validateBody(orderReasonSchema), cancelMyOrder);
router.post('/orders/:id/complete', validateIdParam('id'), completeMyOrder);
router.post(
  '/orders/:id/payment/simulate',
  validateIdParam('id'),
  validateBody(simulatePaymentSchema),
  simulatePayment
);

// Phase 4 — Returns, delivery disputes & verified-buyer reviews
router.post(
  '/orders/:id/returns',
  validateIdParam('id'),
  uploadAfterSalePhoto.single('photo'),
  validateBody(returnCreateSchema),
  requestReturn
);
router.get('/returns', listMyReturns);
router.post('/returns/:id/send-back', validateIdParam('id'), sendBackReturn);
router.post('/returns/:id/cancel', validateIdParam('id'), cancelReturn);
router.post(
  '/orders/:id/disputes',
  validateIdParam('id'),
  uploadAfterSalePhoto.single('photo'),
  validateBody(disputeCreateSchema),
  openDispute
);
router.post('/reviews', validateBody(reviewCreateSchema), createReview);
router.get('/reviews', listMyReviews);

export default router;
