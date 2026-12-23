import { prisma } from '../config/prisma.js';

export async function recordActionLog(client, { actorId = null, targetUserId = null, entityType, entityId, action, reason = null, metadata = null }) {
  const db = client || prisma;
  return db.actionLog.create({
    data: {
      actorId,
      targetUserId,
      entityType,
      entityId: String(entityId),
      action,
      reason,
      metadata: metadata ?? undefined,
    },
  });
}

// Convert Prisma user record into a safe API payload (never exposes passwordHash)
export function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  if (safe.favouriteSports) {
    safe.favouriteSports = safe.favouriteSports.map((fs) => fs.sport || fs);
  }
  if (safe.sellerProfile) {
    const sp = { ...safe.sellerProfile };
    if (sp.sports) {
      sp.sports = sp.sports.map((ss) => ss.sport || ss);
    }
    if (sp.plan) {
      sp.plan = {
        ...sp.plan,
        monthlyPriceTnd: Number(sp.plan.monthlyPriceTnd).toFixed(3),
        commissionRatePct: Number(sp.plan.commissionRatePct).toFixed(2),
      };
    }
    safe.sellerProfile = sp;
  }
  return safe;
}
