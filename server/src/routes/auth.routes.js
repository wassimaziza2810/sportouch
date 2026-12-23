import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { registerBuyer, registerSeller, login, logout, getMe, getSession, updateMe } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { uploadLogo } from '../middleware/upload.js';
import { registerBuyerSchema, registerSellerSchema, loginSchema, updateMeSchema } from '../validators/auth.validators.js';

const router = Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Trop de tentatives. Veuillez réessayer dans quelques minutes.' },
});

router.post('/register/buyer', authLimiter, validateBody(registerBuyerSchema), registerBuyer);
router.post('/register/seller', authLimiter, uploadLogo.single('logo'), validateBody(registerSellerSchema), registerSeller);
router.post('/login', authLimiter, validateBody(loginSchema), login);
router.post('/logout', logout);
router.get('/session', getSession);
router.get('/me', requireAuth, getMe);
router.patch('/me', requireAuth, validateBody(updateMeSchema), updateMe);

export default router;
