import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { validateBody, validateIdParam } from '../middleware/validate.js';
import { productFlagSchema } from '../validators/product.validators.js';
import { listProducts, getProduct, flagProduct } from '../controllers/catalog.controller.js';
import { listProductReviews } from '../controllers/review.controller.js';

const router = Router();

router.get('/', listProducts);
router.get('/:id', validateIdParam('id'), getProduct);
router.get('/:id/reviews', validateIdParam('id'), listProductReviews);
router.post('/:id/flag', validateIdParam('id'), requireAuth, validateBody(productFlagSchema), flagProduct);

export default router;
