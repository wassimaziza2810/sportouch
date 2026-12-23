import { env } from './config/env.js';
import { prisma } from './config/prisma.js';
import { createApp } from './app.js';
import { runOrderAutomations } from './services/orderService.js';

const app = createApp();

// Phase 3, 4 & 5 — auto-cancel after 48h, auto-complete after 10 working days,
// auto-refund returns after 10 working days, charge platform fee and issue its invoice
// after the return window closes with no open return.
const automationTimer = setInterval(() => {
  runOrderAutomations().catch((err) => console.error('[ORDER AUTOMATION]', err.message));
}, 5 * 60 * 1000);
automationTimer.unref?.();

const server = app.listen(env.port, () => {
  console.log(`Sportouch API listening on http://localhost:${env.port}`);
  console.log(`Allowed frontend origin: ${env.clientOrigin}`);
});

async function shutdown(signal) {
  console.log(`Received ${signal}. Closing server...`);
  clearInterval(automationTimer);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
