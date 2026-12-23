import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.routes.js';
import catalogMetaRoutes from './routes/catalogMeta.routes.js';
import buyerRoutes from './routes/buyer.routes.js';
import sellerRoutes from './routes/seller.routes.js';
import adminRoutes from './routes/admin.routes.js';
import catalogRoutes from './routes/catalog.routes.js';
import shopsRoutes from './routes/shops.routes.js';

export function createApp() {
  const app = express();

  app.use(
    helmet({
      // Allow frontend on separate dev port to display uploaded logos
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: env.clientOrigin,
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // Safe local static serving for uploaded images
  app.use(
    '/uploads',
    express.static(env.uploadDir, {
      dotfiles: 'ignore',
      index: false,
      maxAge: '1d',
    })
  );

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'sportouch-api',
      phase: 5,
      currency: 'TND',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/meta', catalogMetaRoutes);
  app.use('/api/products', catalogRoutes);
  app.use('/api/shops', shopsRoutes);
  app.use('/api/auth', authRoutes);
  app.use('/api/buyer', buyerRoutes);
  app.use('/api/seller', sellerRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
