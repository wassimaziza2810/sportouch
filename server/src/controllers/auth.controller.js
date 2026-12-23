import bcrypt from 'bcrypt';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { signAuthToken, setAuthCookie, clearAuthCookie, verifyAuthToken } from '../utils/jwt.js';
import { sanitizeUser, recordActionLog } from '../utils/audit.js';
import { slugify } from '../utils/slugify.js';
import { USER_AUTH_INCLUDE } from '../middleware/auth.js';

const BCRYPT_ROUNDS = 10;

export async function registerBuyer(req, res, next) {
  try {
    const { fullName, email, phone, password, favouriteSportIds } = req.body;

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return res.status(409).json({ message: 'Cette adresse e-mail est déjà utilisée.' });
    }

    let validSportIds = [];
    if (favouriteSportIds.length > 0) {
      const sports = await prisma.sport.findMany({
        where: { id: { in: favouriteSportIds }, isActive: true },
        select: { id: true },
      });
      validSportIds = sports.map((s) => s.id);
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.user.create({
      data: {
        fullName,
        email,
        phone,
        passwordHash,
        // Always enforced server-side
        role: 'BUYER',
        status: 'ACTIVE',
        favouriteSports: {
          create: validSportIds.map((sportId) => ({ sportId })),
        },
      },
      include: USER_AUTH_INCLUDE,
    });

    const token = signAuthToken({ sub: user.id, role: user.role });
    setAuthCookie(res, token);

    return res.status(201).json({
      message: 'Compte acheteur créé avec succès.',
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function registerSeller(req, res, next) {
  try {
    const {
      sellerType,
      fullName,
      email,
      phone,
      password,
      shopName,
      slogan,
      description,
      city,
      rneNumber,
      planCode,
      sportIds,
    } = req.body;

    const existingEmail = await prisma.user.findUnique({ where: { email } });
    if (existingEmail) {
      return res.status(409).json({ message: 'Cette adresse e-mail est déjà utilisée.' });
    }

    const shopSlug = slugify(shopName);
    if (!shopSlug || shopSlug.length < 2) {
      return res.status(400).json({ message: 'Nom de boutique invalide.' });
    }

    const existingShop = await prisma.sellerProfile.findFirst({
      where: {
        OR: [{ shopName }, { shopSlug }],
      },
      select: { id: true },
    });
    if (existingShop) {
      return res.status(409).json({ message: 'Ce nom de boutique est déjà utilisé.' });
    }

    const normalizedRne = sellerType === 'SELLER_BUSINESS' ? rneNumber.trim().toUpperCase() : null;
    if (normalizedRne) {
      const existingRne = await prisma.sellerProfile.findUnique({
        where: { rneNumber: normalizedRne },
        select: { id: true },
      });
      if (existingRne) {
        return res.status(409).json({ message: 'Ce numéro RNE est déjà enregistré.' });
      }
    }

    const plan = await prisma.plan.findUnique({ where: { code: planCode || 'BASIC' } });
    if (!plan) {
      return res.status(400).json({ message: 'Forfait sélectionné introuvable.' });
    }

    const sports = await prisma.sport.findMany({
      where: { id: { in: sportIds }, isActive: true },
      select: { id: true },
    });
    if (sports.length === 0) {
      return res.status(400).json({ message: 'Veuillez sélectionner au moins un sport valide.' });
    }

    const logoUrl = req.file ? `/uploads/${req.file.filename}` : null;
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

    const user = await prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName,
          email,
          phone,
          passwordHash,
          role: sellerType,
          status: 'ACTIVE',
          sellerProfile: {
            create: {
              sellerType,
              planId: plan.id,
              approvalStatus: 'PENDING',
              shopName,
              shopSlug,
              rneNumber: normalizedRne,
              logoUrl,
              slogan: slogan || null,
              description,
              city,
              sports: {
                create: sports.map((s) => ({ sportId: s.id })),
              },
            },
          },
        },
        include: USER_AUTH_INCLUDE,
      });

      await recordActionLog(tx, {
        actorId: created.id,
        targetUserId: created.id,
        entityType: 'SELLER_PROFILE',
        entityId: created.sellerProfile.id,
        action: 'SELLER_APPLICATION_SUBMITTED',
        metadata: { sellerType, planCode: plan.code, shopName },
      });

      return created;
    });

    const token = signAuthToken({ sub: user.id, role: user.role });
    setAuthCookie(res, token);

    return res.status(201).json({
      message: 'Demande vendeur enregistrée. Elle est en attente de validation par un administrateur.',
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    const user = await prisma.user.findUnique({
      where: { email },
      include: USER_AUTH_INCLUDE,
    });

    if (!user) {
      return res.status(401).json({ message: 'Identifiants incorrects.' });
    }

    const passwordOk = await bcrypt.compare(password, user.passwordHash);
    if (!passwordOk) {
      return res.status(401).json({ message: 'Identifiants incorrects.' });
    }

    if (user.status === 'SUSPENDED') {
      return res.status(403).json({
        message: 'Votre compte est suspendu. Contactez le support Sportouch.',
        code: 'ACCOUNT_SUSPENDED',
        reason: user.suspendedReason || null,
      });
    }

    const token = signAuthToken({ sub: user.id, role: user.role });
    setAuthCookie(res, token);

    return res.json({
      message: 'Connexion réussie.',
      user: sanitizeUser(user),
    });
  } catch (err) {
    return next(err);
  }
}

export function logout(_req, res) {
  clearAuthCookie(res);
  return res.json({ message: 'Déconnexion réussie.' });
}

export function getMe(req, res) {
  return res.json({ user: sanitizeUser(req.user) });
}

// Public session probe: always returns HTTP 200 so visitors do not trigger
// console errors on page load. Returns { user: null } when not signed in.
export async function getSession(req, res, next) {
  try {
    const token = req.cookies?.[env.cookieName];
    if (!token) return res.json({ user: null });
    let decoded;
    try {
      decoded = verifyAuthToken(token);
    } catch {
      clearAuthCookie(res);
      return res.json({ user: null });
    }
    const user = await prisma.user.findUnique({
      where: { id: decoded.sub },
      include: USER_AUTH_INCLUDE,
    });
    if (!user || user.status === 'SUSPENDED') {
      clearAuthCookie(res);
      return res.json({ user: null });
    }
    return res.json({ user: sanitizeUser(user) });
  } catch (err) {
    return next(err);
  }
}

export async function updateMe(req, res, next) {
  try {
    const { fullName, phone, favouriteSportIds } = req.body;

    const data = {};
    if (fullName !== undefined) data.fullName = fullName;
    if (phone !== undefined) data.phone = phone;

    const updated = await prisma.$transaction(async (tx) => {
      if (Object.keys(data).length > 0) {
        await tx.user.update({ where: { id: req.user.id }, data });
      }

      if (favouriteSportIds !== undefined && req.user.role === 'BUYER') {
        const validSports = await tx.sport.findMany({
          where: { id: { in: favouriteSportIds }, isActive: true },
          select: { id: true },
        });
        await tx.userFavouriteSport.deleteMany({ where: { userId: req.user.id } });
        if (validSports.length > 0) {
          await tx.userFavouriteSport.createMany({
            data: validSports.map((s) => ({ userId: req.user.id, sportId: s.id })),
          });
        }
      }

      return tx.user.findUnique({
        where: { id: req.user.id },
        include: USER_AUTH_INCLUDE,
      });
    });

    return res.json({
      message: 'Profil mis à jour.',
      user: sanitizeUser(updated),
    });
  } catch (err) {
    return next(err);
  }
}
