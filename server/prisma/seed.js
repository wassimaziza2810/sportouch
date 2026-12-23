import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcrypt';

const seedDir = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(seedDir, '..', '.env') });

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const BCRYPT_ROUNDS = 10;

async function main() {
  console.log('Seeding Sportouch database (fake Tunisian portfolio data)...');

  // 1. Plans (test values, editable by admin)
  const plansData = [
    {
      code: 'BASIC',
      nameFr: 'Basique',
      descriptionFr: 'Idéal pour démarrer avec jusqu’à 15 annonces actives.',
      monthlyPriceTnd: '0.000',
      maxActiveProducts: 15,
      commissionRatePct: '5.00',
      sortOrder: 1,
    },
    {
      code: 'SILVER',
      nameFr: 'Argent',
      descriptionFr: 'Pour les boutiques actives jusqu’à 100 annonces et frais réduits.',
      monthlyPriceTnd: '29.000',
      maxActiveProducts: 100,
      commissionRatePct: '3.00',
      sortOrder: 2,
    },
    {
      code: 'GOLD',
      nameFr: 'Or',
      descriptionFr: 'Annonces illimitées et commission minimale de 1,5 %.',
      monthlyPriceTnd: '79.000',
      maxActiveProducts: null,
      commissionRatePct: '1.50',
      sortOrder: 3,
    },
  ];

  const plans = {};
  for (const plan of plansData) {
    plans[plan.code] = await prisma.plan.upsert({
      where: { code: plan.code },
      update: {
        nameFr: plan.nameFr,
        descriptionFr: plan.descriptionFr,
        monthlyPriceTnd: plan.monthlyPriceTnd,
        maxActiveProducts: plan.maxActiveProducts,
        commissionRatePct: plan.commissionRatePct,
        sortOrder: plan.sortOrder,
      },
      create: plan,
    });
  }

  // 2. Sports taxonomy with future sport-specific filter definitions
  const sportsData = [
    {
      slug: 'football',
      nameFr: 'Football',
      icon: 'goal',
      descriptionFr: 'Crampons, maillots, ballons et équipements de terrain.',
      sortOrder: 1,
      filterSchema: {
        fields: [
          { key: 'surface', labelFr: 'Surface', options: ['Gazon', 'Synthétique', 'Salle'] },
          { key: 'size', labelFr: 'Pointure / Taille', options: ['XS', 'S', 'M', 'L', 'XL', '39', '40', '41', '42', '43', '44'] },
        ],
      },
    },
    {
      slug: 'running',
      nameFr: 'Course à pied',
      icon: 'footprints',
      descriptionFr: 'Chaussures running, montres GPS et accessoires de trail.',
      sortOrder: 2,
      filterSchema: {
        fields: [
          { key: 'drop', labelFr: 'Type de foulée', options: ['Neutre', 'Pronatrice', 'Trail'] },
          { key: 'size', labelFr: 'Pointure', options: ['37', '38', '39', '40', '41', '42', '43', '44', '45'] },
        ],
      },
    },
    {
      slug: 'padel-tennis',
      nameFr: 'Padel & Tennis',
      icon: 'target',
      descriptionFr: 'Raquettes, balles, sacs et grips pour court dur et padel.',
      sortOrder: 3,
      filterSchema: {
        fields: [
          { key: 'weight', labelFr: 'Poids (g)', options: ['< 355g', '355-370g', '> 370g'] },
          { key: 'shape', labelFr: 'Forme', options: ['Ronde', 'Goutte d’eau', 'Diamant'] },
        ],
      },
    },
    {
      slug: 'fitness',
      nameFr: 'Fitness & Musculation',
      icon: 'dumbbell',
      descriptionFr: 'Haltères, bancs, tapis, bandes élastiques et nutrition.',
      sortOrder: 4,
      filterSchema: {
        fields: [
          { key: 'weightKg', labelFr: 'Charge', options: ['1-5 kg', '5-15 kg', '15-30 kg', '> 30 kg'] },
        ],
      },
    },
    {
      slug: 'cyclisme',
      nameFr: 'Cyclisme',
      icon: 'bike',
      descriptionFr: 'VTT, vélos de route, casques, phares et home-trainers.',
      sortOrder: 5,
      filterSchema: {
        fields: [
          { key: 'wheelSize', labelFr: 'Roues', options: ['26"', '27.5"', '29"', '700c'] },
          { key: 'frameMaterial', labelFr: 'Cadre', options: ['Aluminium', 'Carbone', 'Acier'] },
        ],
      },
    },
    {
      slug: 'natation',
      nameFr: 'Natation',
      icon: 'waves',
      descriptionFr: 'Lunettes, combinaisons, palmes et équipements de piscine.',
      sortOrder: 6,
      filterSchema: {
        fields: [
          { key: 'level', labelFr: 'Niveau', options: ['Débutant', 'Intermédiaire', 'Compétition'] },
        ],
      },
    },
    {
      slug: 'sports-combat',
      nameFr: 'Sports de combat',
      icon: 'shield',
      descriptionFr: 'Gants de boxe, kimonos, protège-tibias et sacs de frappe.',
      sortOrder: 7,
      filterSchema: {
        fields: [
          { key: 'gloveOz', labelFr: 'Poids gants', options: ['8 oz', '10 oz', '12 oz', '14 oz', '16 oz'] },
        ],
      },
    },
    {
      slug: 'basketball',
      nameFr: 'Basketball',
      icon: 'circle-dot',
      descriptionFr: 'Ballons taille 6/7, chaussures montantes et paniers.',
      sortOrder: 8,
      filterSchema: {
        fields: [
          { key: 'ballSize', labelFr: 'Taille ballon', options: ['5', '6', '7'] },
        ],
      },
    },
  ];

  const sports = {};
  for (const sport of sportsData) {
    sports[sport.slug] = await prisma.sport.upsert({
      where: { slug: sport.slug },
      update: {
        nameFr: sport.nameFr,
        icon: sport.icon,
        descriptionFr: sport.descriptionFr,
        filterSchema: sport.filterSchema,
        sortOrder: sport.sortOrder,
      },
      create: sport,
    });
  }

  // 3. Configurable Tunisian public holidays (sample 2026-2027)
  const holidaysData = [
    { date: '2026-01-01', labelFr: 'Nouvel An', isRecurringYearly: true },
    { date: '2026-03-20', labelFr: 'Fête de l’Indépendance', isRecurringYearly: true },
    { date: '2026-04-09', labelFr: 'Journée des Martyrs', isRecurringYearly: true },
    { date: '2026-05-01', labelFr: 'Fête du Travail', isRecurringYearly: true },
    { date: '2026-07-25', labelFr: 'Fête de la République', isRecurringYearly: true },
    { date: '2026-08-13', labelFr: 'Fête de la Femme', isRecurringYearly: true },
    { date: '2026-10-15', labelFr: 'Fête de l’Évacuation', isRecurringYearly: true },
    { date: '2026-12-17', labelFr: 'Fête de la Révolution', isRecurringYearly: true },
  ];

  for (const holiday of holidaysData) {
    const parsedDate = new Date(`${holiday.date}T00:00:00.000Z`);
    await prisma.holiday.upsert({
      where: { date: parsedDate },
      update: { labelFr: holiday.labelFr, isRecurringYearly: holiday.isRecurringYearly },
      create: { date: parsedDate, labelFr: holiday.labelFr, isRecurringYearly: holiday.isRecurringYearly },
    });
  }

  // 4. Demo password hashes (all fake portfolio accounts)
  const adminPasswordHash = await bcrypt.hash('Admin123!', BCRYPT_ROUNDS);
  const demoPasswordHash = await bcrypt.hash('Sportouch123!', BCRYPT_ROUNDS);

  // Admin
  const admin = await prisma.user.upsert({
    where: { email: 'admin@sportouch.tn' },
    update: {},
    create: {
      email: 'admin@sportouch.tn',
      passwordHash: adminPasswordHash,
      fullName: 'Amira Ben Salem',
      phone: '+216 71 000 001',
      role: 'ADMIN',
      status: 'ACTIVE',
    },
  });

  // Buyers
  const buyer1 = await prisma.user.upsert({
    where: { email: 'acheteur@sportouch.tn' },
    update: {},
    create: {
      email: 'acheteur@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Youssef Trabelsi',
      phone: '+216 22 345 678',
      role: 'BUYER',
      status: 'ACTIVE',
      hasOrders: false,
    },
  });

  await prisma.userFavouriteSport.deleteMany({ where: { userId: buyer1.id } });
  await prisma.userFavouriteSport.createMany({
    data: [
      { userId: buyer1.id, sportId: sports.football.id },
      { userId: buyer1.id, sportId: sports['padel-tennis'].id },
    ],
  });

  const buyer2 = await prisma.user.upsert({
    where: { email: 'salma.khelifi@sportouch.tn' },
    update: {},
    create: {
      email: 'salma.khelifi@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Salma Khelifi',
      phone: '+216 55 881 204',
      role: 'BUYER',
      status: 'ACTIVE',
      hasOrders: true, // Example account with past orders (cannot be hard-deleted)
    },
  });

  await prisma.userFavouriteSport.deleteMany({ where: { userId: buyer2.id } });
  await prisma.userFavouriteSport.createMany({
    data: [{ userId: buyer2.id, sportId: sports.running.id }],
  });

  // Approved Business Seller
  const proApproved = await prisma.user.upsert({
    where: { email: 'pro.approuve@sportouch.tn' },
    update: {},
    create: {
      email: 'pro.approuve@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Karim Mansouri',
      phone: '+216 71 450 900',
      role: 'SELLER_BUSINESS',
      status: 'ACTIVE',
    },
  });

  const proApprovedProfile = await prisma.sellerProfile.upsert({
    where: { userId: proApproved.id },
    update: {},
    create: {
      userId: proApproved.id,
      sellerType: 'SELLER_BUSINESS',
      planId: plans.SILVER.id,
      approvalStatus: 'APPROVED',
      shopName: 'Carthage Sport Pro',
      shopSlug: 'carthage-sport-pro',
      rneNumber: '1234567A/M/000',
      slogan: 'L’équipement neuf pour la performance tunisienne',
      description: 'Boutique spécialisée basée à Lac 2 proposant des articles neufs de football, running et padel.',
      city: 'Tunis',
      approvedAt: new Date(),
      approvedById: admin.id,
    },
  });

  await prisma.sellerSport.deleteMany({ where: { sellerProfileId: proApprovedProfile.id } });
  await prisma.sellerSport.createMany({
    data: [
      { sellerProfileId: proApprovedProfile.id, sportId: sports.football.id },
      { sellerProfileId: proApprovedProfile.id, sportId: sports.running.id },
      { sellerProfileId: proApprovedProfile.id, sportId: sports['padel-tennis'].id },
    ],
  });

  // Pending Business Seller (for admin approval testing)
  const proPending = await prisma.user.upsert({
    where: { email: 'pro.attente@sportouch.tn' },
    update: {},
    create: {
      email: 'pro.attente@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Nadia Jaziri',
      phone: '+216 73 210 440',
      role: 'SELLER_BUSINESS',
      status: 'ACTIVE',
    },
  });

  const proPendingProfile = await prisma.sellerProfile.upsert({
    where: { userId: proPending.id },
    update: {},
    create: {
      userId: proPending.id,
      sellerType: 'SELLER_BUSINESS',
      planId: plans.GOLD.id,
      approvalStatus: 'PENDING',
      shopName: 'Sahel Fitness Hub',
      shopSlug: 'sahel-fitness-hub',
      rneNumber: '9876543B/N/000',
      slogan: 'Votre salle de sport à domicile',
      description: 'Distributeur officiel d’équipements de musculation et de boxe à Sousse.',
      city: 'Sousse',
    },
  });

  await prisma.sellerSport.deleteMany({ where: { sellerProfileId: proPendingProfile.id } });
  await prisma.sellerSport.createMany({
    data: [
      { sellerProfileId: proPendingProfile.id, sportId: sports.fitness.id },
      { sellerProfileId: proPendingProfile.id, sportId: sports['sports-combat'].id },
    ],
  });

  // Approved Individual Seller (used items only)
  const indApproved = await prisma.user.upsert({
    where: { email: 'particulier.approuve@sportouch.tn' },
    update: {},
    create: {
      email: 'particulier.approuve@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Mehdi Bouazizi',
      phone: '+216 24 612 300',
      role: 'SELLER_INDIVIDUAL',
      status: 'ACTIVE',
    },
  });

  const indApprovedProfile = await prisma.sellerProfile.upsert({
    where: { userId: indApproved.id },
    update: {},
    create: {
      userId: indApproved.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: plans.BASIC.id,
      approvalStatus: 'APPROVED',
      shopName: 'Le Coin Vélo de Mehdi',
      shopSlug: 'le-coin-velo-de-mehdi',
      slogan: 'Matériel de cyclisme d’occasion entretenu',
      description: 'Passionné de cyclisme à Sfax. Vente exclusive de vélos et accessoires d’occasion.',
      city: 'Sfax',
      approvedAt: new Date(),
      approvedById: admin.id,
    },
  });

  await prisma.sellerSport.deleteMany({ where: { sellerProfileId: indApprovedProfile.id } });
  await prisma.sellerSport.createMany({
    data: [{ sellerProfileId: indApprovedProfile.id, sportId: sports.cyclisme.id }],
  });

  // Rejected Individual Seller with pending appeal
  const indRejected = await prisma.user.upsert({
    where: { email: 'particulier.rejete@sportouch.tn' },
    update: {},
    create: {
      email: 'particulier.rejete@sportouch.tn',
      passwordHash: demoPasswordHash,
      fullName: 'Houssem Gharbi',
      phone: '+216 29 777 112',
      role: 'SELLER_INDIVIDUAL',
      status: 'ACTIVE',
    },
  });

  const indRejectedProfile = await prisma.sellerProfile.upsert({
    where: { userId: indRejected.id },
    update: {},
    create: {
      userId: indRejected.id,
      sellerType: 'SELLER_INDIVIDUAL',
      planId: plans.BASIC.id,
      approvalStatus: 'REJECTED',
      shopName: 'Houssem Occas Sport',
      shopSlug: 'houssem-occas-sport',
      description: 'Revente d’articles de natation et basketball d’occasion.',
      city: 'Nabeul',
      rejectionReason: 'Description trop courte et absence de ville de remise en main propre confirmée.',
      appealMessage: 'J’ai mis à jour mon profil et confirmé que je ne vends que mes propres articles d’occasion.',
      appealStatus: 'PENDING',
      appealSubmittedAt: new Date(),
    },
  });

  await prisma.sellerSport.deleteMany({ where: { sellerProfileId: indRejectedProfile.id } });
  await prisma.sellerSport.createMany({
    data: [
      { sellerProfileId: indRejectedProfile.id, sportId: sports.natation.id },
      { sellerProfileId: indRejectedProfile.id, sportId: sports.basketball.id },
    ],
  });

  // 5. Phase 2 — Demo products (fake data) with variants, attributes and moderation states
  async function ensureProduct(data) {
    const found = await prisma.product.findFirst({
      where: { sellerProfileId: data.sellerProfileId, name: data.name },
    });
    if (found) return found;
    const { variants = [], ...fields } = data;
    return prisma.product.create({
      data: {
        ...fields,
        variants: { create: variants.map((v, index) => ({ ...v, sortOrder: index })) },
      },
    });
  }

  const now = new Date();

  const footballBall = await ensureProduct({
    sellerProfileId: proApprovedProfile.id,
    sportId: sports.football.id,
    name: 'Ballon de football taille 5',
    description: 'Ballon cousu main pour gazon et synthétique. Excellente tenue de gonflage et toucher souple.',
    condition: 'NEW',
    priceTnd: '89.000',
    stock: 0,
    attributes: { surface: 'Gazon', size: 'M' },
    status: 'APPROVED',
    approvedAt: now,
    approvedById: admin.id,
    variants: [
      { name: 'Taille 4', priceTnd: '79.000', stock: 8 },
      { name: 'Taille 5', priceTnd: '89.000', stock: 16 },
    ],
  });

  await ensureProduct({
    sellerProfileId: proApprovedProfile.id,
    sportId: sports.running.id,
    name: 'Chaussures de running Air Run',
    description: 'Modèle léger pour entraînement sur route, amorti souple et mesh respirant pour le climat tunisien.',
    condition: 'NEW',
    priceTnd: '329.000',
    stock: 0,
    attributes: { drop: 'Neutre', size: '42' },
    status: 'APPROVED',
    approvedAt: now,
    approvedById: admin.id,
    variants: [
      { name: 'Pointure 41', priceTnd: '329.000', stock: 4 },
      { name: 'Pointure 42', priceTnd: '329.000', stock: 6 },
      { name: 'Pointure 43', priceTnd: '339.000', stock: 0 },
    ],
  });

  await ensureProduct({
    sellerProfileId: proApprovedProfile.id,
    sportId: sports['padel-tennis'].id,
    name: 'Raquette de padel Carbone Pro',
    description: 'Raquette de padel en carbone, équilibre polyvalent pour joueurs intermédiaires et confirmés.',
    condition: 'NEW',
    priceTnd: '459.000',
    stock: 6,
    attributes: { weight: '355-370g', shape: 'Goutte d’eau' },
    status: 'APPROVED',
    approvedAt: now,
    approvedById: admin.id,
  });

  await ensureProduct({
    sellerProfileId: proApprovedProfile.id,
    sportId: sports.running.id,
    name: 'Montre GPS Trail X',
    description: 'Montre GPS de trail avec altimètre, autonomie 20 heures et cartographie hors-ligne simplifiée.',
    condition: 'NEW',
    priceTnd: '599.000',
    stock: 5,
    attributes: { drop: 'Trail', size: '42' },
    status: 'PENDING',
  });

  await ensureProduct({
    sellerProfileId: proApprovedProfile.id,
    sportId: sports.running.id,
    name: 'Tapis de course pliable',
    description: 'Tapis de course pliable pour usage domestique, moteur silencieux et vitesse maximale 12 km/h.',
    condition: 'NEW',
    priceTnd: '1290.000',
    stock: 2,
    attributes: { drop: 'Neutre', size: '42' },
    status: 'REJECTED',
    rejectionReason: 'Photos manquantes et description insuffisante pour un équipement électrique.',
    appealMessage: 'J’ai complété la description et ajouté les photos demandées.',
    appealStatus: 'PENDING',
    appealSubmittedAt: now,
  });

  await ensureProduct({
    sellerProfileId: indApprovedProfile.id,
    sportId: sports.cyclisme.id,
    name: 'VTT 27,5 pouces d’occasion',
    description: 'VTT semi-rigide aluminium, révisé récemment (freins, transmission, pneus neufs). Idéal sentiers et ville.',
    condition: 'USED',
    priceTnd: '850.000',
    stock: 1,
    attributes: { wheelSize: '27.5"', frameMaterial: 'Aluminium' },
    status: 'APPROVED',
    approvedAt: now,
    approvedById: admin.id,
  });

  await ensureProduct({
    sellerProfileId: indApprovedProfile.id,
    sportId: sports.cyclisme.id,
    name: 'Home-trainer magnétique d’occasion',
    description: 'Home-trainer magnétique à résistance réglable, très bon état, compatible roues 700c et VTT.',
    condition: 'USED',
    priceTnd: '240.000',
    stock: 1,
    attributes: { wheelSize: '700c', frameMaterial: 'Acier' },
    status: 'PENDING',
  });

  // Demo open flag for admin moderation (buyer reports the football)
  const existingFlag = await prisma.productFlag.findFirst({
    where: { productId: footballBall.id, status: 'OPEN' },
  });
  if (!existingFlag) {
    await prisma.productFlag.create({
      data: {
        productId: footballBall.id,
        reporterId: buyer1.id,
        reason: 'La taille indiquée sur la photo ne correspond pas toujours à la description.',
      },
    });
  }

  // Initial audit log entry (idempotent check)
  const existingLogs = await prisma.actionLog.count();
  if (existingLogs === 0) {
    await prisma.actionLog.createMany({
      data: [
        {
          actorId: admin.id,
          targetUserId: proApproved.id,
          entityType: 'SELLER_PROFILE',
          entityId: String(proApprovedProfile.id),
          action: 'SELLER_APPROVED',
          reason: 'Numéro RNE et informations de boutique vérifiés (données de démonstration).',
        },
        {
          actorId: admin.id,
          targetUserId: indApproved.id,
          entityType: 'SELLER_PROFILE',
          entityId: String(indApprovedProfile.id),
          action: 'SELLER_APPROVED',
          reason: 'Profil particulier vérifié pour la vente d’occasion uniquement.',
        },
        {
          actorId: admin.id,
          targetUserId: indRejected.id,
          entityType: 'SELLER_PROFILE',
          entityId: String(indRejectedProfile.id),
          action: 'SELLER_REJECTED',
          reason: 'Description trop courte et absence de ville de remise en main propre confirmée.',
        },
      ],
    });
  }

  console.log('Seed completed successfully.');
  console.log('Demo accounts:');
  console.log('  Admin:              admin@sportouch.tn / Admin123!');
  console.log('  Buyer:              acheteur@sportouch.tn / Sportouch123!');
  console.log('  Buyer (hasOrders):  salma.khelifi@sportouch.tn / Sportouch123!');
  console.log('  Business (approved):pro.approuve@sportouch.tn / Sportouch123!');
  console.log('  Business (pending): pro.attente@sportouch.tn / Sportouch123!');
  console.log('  Indiv (approved):   particulier.approuve@sportouch.tn / Sportouch123!');
  console.log('  Indiv (rejected):   particulier.rejete@sportouch.tn / Sportouch123!');
  console.log('Demo products seeded (approved, pending, rejected + variants + open flag).');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
