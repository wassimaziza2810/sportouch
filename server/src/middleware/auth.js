import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { verifyAuthToken, clearAuthCookie } from '../utils/jwt.js';

const USER_AUTH_INCLUDE = {
  favouriteSports: {
    include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } },
  },
  sellerProfile: {
    include: {
      plan: true,
      sports: { include: { sport: { select: { id: true, slug: true, nameFr: true, icon: true } } } },
    },
  },
};

export function createAuthMiddleware(dbClient = prisma) {
  async function requireAuth(req, res, next) {
    const token = req.cookies?.[env.cookieName];
    if (!token) {
      return res.status(401).json({ message: 'Authentification requise.' });
    }

    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      clearAuthCookie(res);
      return res.status(401).json({ message: 'Session expirée ou invalide. Veuillez vous reconnecter.' });
    }

    try {
      const user = await dbClient.user.findUnique({
        where: { id: decoded.sub },
        include: USER_AUTH_INCLUDE,
      });

      if (!user) {
        clearAuthCookie(res);
        return res.status(401).json({ message: 'Compte introuvable.' });
      }

      if (user.status === 'SUSPENDED') {
        clearAuthCookie(res);
        return res.status(403).json({
          message: 'Votre compte est suspendu.',
          code: 'ACCOUNT_SUSPENDED',
          reason: user.suspendedReason || null,
        });
      }

      req.user = user;
      return next();
    } catch (err) {
      return next(err);
    }
  }

  function requireRole(...allowedRoles) {
    return (req, res, next) => {
      if (!req.user) {
        return res.status(401).json({ message: 'Authentification requise.' });
      }
      if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({
          message: 'Vous n’avez pas les droits nécessaires pour accéder à cette ressource.',
          code: 'FORBIDDEN_ROLE',
        });
      }
      return next();
    };
  }

  function requireApprovedSeller(req, res, next) {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentification requise.' });
    }
    if (!['SELLER_INDIVIDUAL', 'SELLER_BUSINESS'].includes(req.user.role)) {
      return res.status(403).json({
        message: 'Espace réservé aux vendeurs.',
        code: 'FORBIDDEN_ROLE',
      });
    }
    const profile = req.user.sellerProfile;
    if (!profile) {
      return res.status(403).json({
        message: 'Aucun profil vendeur associé à ce compte.',
        code: 'SELLER_PROFILE_MISSING',
      });
    }
    if (profile.approvalStatus !== 'APPROVED') {
      const messages = {
        PENDING: 'Votre demande vendeur est en attente de validation par un administrateur.',
        REJECTED: 'Votre demande vendeur a été refusée. Vous pouvez soumettre un recours depuis votre espace.',
        SUSPENDED: 'Votre boutique est suspendue.',
      };
      return res.status(403).json({
        message: messages[profile.approvalStatus] || 'Boutique non approuvée.',
        code: `SELLER_${profile.approvalStatus}`,
        approvalStatus: profile.approvalStatus,
      });
    }
    return next();
  }

  return { requireAuth, requireRole, requireApprovedSeller };
}

export { USER_AUTH_INCLUDE };
export const { requireAuth, requireRole, requireApprovedSeller } = createAuthMiddleware(prisma);
