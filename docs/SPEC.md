# Sportouch — Project Specification

> **Language rule**: User interface in **French** (`fr-TN`). Code, database identifiers, comments, and technical documentation in **English**.
> **Currency rule**: Tunisian Dinar (**TND**), always formatted and stored with **3 decimal places** (millimes, `Decimal(12, 3)` / `Intl.NumberFormat('fr-TN', { minimumFractionDigits: 3, maximumFractionDigits: 3 })`).
> **Data rule**: Portfolio project behaving like a real product. **Fake/synthetic data only.**
> **Workflow rule**: Work strictly by phases. Reread `docs/SPEC.md` before each phase. Do not start the next phase until the user explicitly approves.

---

## 1. Overview

**Sportouch** is a mobile-first, responsive web marketplace for sports equipment, apparel, and accessories in Tunisia. Buyers can purchase new items from approved business shops and used items from approved individual sellers. Each seller fulfills their own orders (one order per seller at checkout).

## 2. Technology Stack

- **Language**: JavaScript only (ES Modules; no TypeScript).
- **Frontend**:
  - React + Vite
  - React Router
  - Tailwind CSS
  - Motion (Framer Motion) for UI transitions
  - React Three Fiber + `@react-three/drei` for the 3D hero scene (later phase)
- **Backend**:
  - Node.js + Express REST API
  - MySQL with Prisma ORM
  - JWT stored in `httpOnly` cookies (`SameSite=Lax`, `Secure` in production)
  - `bcrypt` for password hashing
  - `zod` for request validation
  - Local image uploads (validated MIME type, size limit, safe filenames)

## 3. Roles & Permissions

Every route checks authentication, role, account status (not suspended), and resource ownership **on the server**.

| Role | Capabilities |
| :--- | :--- |
| **Visitor** | Browse, search, filter, view products, shops, about, contact, legal pages (terms, privacy, returns policy). |
| **Buyer** | All visitor pages + cart, checkout, orders, returns, reviews, profile. Signup fields: name, email, phone, password, optional favourite sports (used as a removable default filter). Address is collected at checkout. |
| **Individual seller** (`SELLER_INDIVIDUAL`) | Browse visitor pages; **cannot buy** (must use a buyer account). Can sell **used items only** with active listing limits per plan. Requires **admin approval** before selling. |
| **Business seller** (`SELLER_BUSINESS`) | Browse visitor pages; **cannot buy** (must use a buyer account). Provides RNE number, logo, unique shop name, slogan, description, sports, and sells **new products** (plan-limited). Requires **admin approval** before selling. |
| **Admin** (`ADMIN`) | Approve/reject sellers and products, flag items/accounts with reason and appeal workflow, suspend/unsuspend accounts (**never delete accounts with orders**), review contested returns/disputes, manage plans, invoices, contact messages, statistics, and audit action logs. |

### Seller Application & Approval Lifecycle
- `PENDING` -> `APPROVED` (admin approves; seller can now list products according to role/plan rules)
- `PENDING` -> `REJECTED` (admin rejects with reason; seller can appeal or resubmit updated info)
- `APPROVED` -> `SUSPENDED` (admin suspends with reason; login/selling restricted; account and order history preserved)
- `SUSPENDED` -> `APPROVED` (admin lifts suspension)
- Admin decisions and appeals are recorded in the `ActionLog` table.

## 4. Subscription Plans (Test Values, Editable by Admin)

| Code | Name (FR) | Monthly Price (TND) | Max Active Products | Commission Rate |
| :--- | :--- | ---: | ---: | ---: |
| `BASIC` | Basique | `0.000` | `15` | `5.00%` |
| `SILVER` | Argent | `29.000` | `100` | `3.00%` |
| `GOLD` | Or | `79.000` | Unlimited (`null`) | `1.50%` |

## 5. Orders (One Order per Seller)

Checkout splits a multi-seller cart into **one order per seller**. Each order snapshots:
- unit price (3 decimals TND)
- commission/fee rate from the seller's active plan at order time
- shipping address

### Statuses & Transitions
`PLACED`, `CONFIRMED`, `SHIPPED`, `DELIVERED`, `COMPLETED`, `CANCELLED`, `REFUSED`

- `PLACED` -> `CONFIRMED` (seller); auto-cancel after **48 hours** without seller confirmation.
- `PLACED` / `CONFIRMED` -> `CANCELLED` (buyer or seller; **reason required**).
- `CONFIRMED` -> `SHIPPED` -> `DELIVERED` or `REFUSED` (seller).
- `DELIVERED` -> `COMPLETED`: buyer confirms receipt, or automatically after **10 working days** from delivery.
- **Disputes**: Buyer can dispute a delivery; an active dispute **blocks auto/manual completion** until an admin decides.
- **Stock reservation**: Reserve stock atomically at order placement without overselling; release stock on cancel or when a refused parcel is confirmed back.

## 6. Returns & Working Days

- Allowed within **10 working days** from delivery, **even after the buyer confirmed receipt**.
- Status flow: `REQUESTED` -> `SENT_BACK` -> `RECEIVED` -> `REFUNDED` (refund within **10 working days** of receipt).
- Admin reviews **contested** returns.
- Reason and photo are **optional** for a simple cancellation of purchase.
- **Working days** exclude weekends (Saturday/Sunday) and a configurable holiday list stored in the database (`Holiday`).
- **Platform fee** is charged only **after** the return window closes with **no open return**.

## 7. Payment

- Methods: **Cash on delivery** (`Paiement à la livraison`) or **Online payment (DEMO)** (`Paiement en ligne (DÉMO)`).
- Demo payment screen has **only** two actions: **"Simuler un succès"** and **"Simuler un échec"**. **NO card input fields.**
- Payment statuses: `PENDING`, `PAID`, `FAILED`, `REFUNDED`.
- A failed payment **does not confirm** an order.
- Money goes directly to the seller; the platform only records amounts, fees, and invoices.

## 8. Pages

- **Public**: Home (3D hero, favourite sports, new items, offers, best sellers, monthly top 5), Product List (price, type, sport, seller, sport-specific filters), Product Detail, Shop Page, About + Contact, Terms (CGU), Privacy Policy, Returns Policy.
- **Auth**: Buyer signup, Seller application (individual / business), Login, Unauthorized / Account status screens.
- **Buyer area**: Profile & favourite sports, Cart, Checkout (address + payment demo), Orders & disputes, Returns, Reviews.
- **Seller area**: Application status, Dashboard, Listings management (new vs used enforcement, plan limits), Orders, Returns, Invoices/Plan, Shop profile.
- **Admin area**: Seller approvals & suspension, Product moderation & flags/appeals, Disputes & contested returns, Plans editor, Invoices, Contact messages, Statistics, Action log.

## 9. Security Requirements

- `httpOnly` cookie JWT authentication (never expose JWT in `localStorage`).
- Password hashing with `bcrypt` (cost >= 10).
- Server-side `zod` validation on every write endpoint.
- Explicit role, status, and ownership checks on every protected route.
- Never return password hashes or sensitive tokens in API responses.
- Never hard-delete accounts that have orders (use suspension status).
- Helmet security headers, CORS restricted to configured frontend origin with `credentials: true`, rate limiting on auth endpoints.
- Safe local file uploads (MIME allowlist, size limit, UUID filenames, static serving without execution).
- Audit trail (`ActionLog`) for admin actions and sensitive transitions.

## 10. Proposed Folder Structure

```text
sportouch/
├── docs/
│   └── SPEC.md                  # Master specification (reread before each phase)
├── package.json                 # Root workspace helper scripts
├── server/
│   ├── package.json
│   ├── .env.example
│   ├── .env                     # Local dev environment (gitignored)
│   ├── prisma/
│   │   ├── schema.prisma        # MySQL schema (full core + Phase 1 ready)
│   │   └── seed.js              # Fake Tunisian seed data (plans, sports, holidays, users)
│   ├── uploads/                 # Local uploaded images (logos, avatars, proofs)
│   ├── src/
│   │   ├── index.js             # Entry point
│   │   ├── app.js               # Express app factory (testable)
│   │   ├── config/
│   │   │   ├── env.js           # Validated environment config
│   │   │   └── prisma.js        # Prisma client singleton
│   │   ├── middleware/
│   │   │   ├── auth.js          # JWT cookie parser, requireAuth, requireRole, requireApprovedSeller
│   │   │   ├── validate.js      # Zod validation middleware
│   │   │   ├── upload.js        # Multer image upload middleware
│   │   │   └── errorHandler.js  # Centralized JSON error handler
│   │   ├── utils/
│   │   │   ├── jwt.js           # Sign/verify JWT & cookie helpers
│   │   │   ├── currency.js      # TND 3-decimal formatting helpers
│   │   │   ├── slugify.js       # Safe unique shop/sport slug helper
│   │   │   └── audit.js         # ActionLog helper
│   │   ├── validators/
│   │   │   ├── auth.validators.js
│   │   │   ├── seller.validators.js
│   │   │   └── admin.validators.js
│   │   ├── routes/
│   │   │   ├── auth.routes.js
│   │   │   ├── catalogMeta.routes.js  # Public sports & plans lookup
│   │   │   ├── seller.routes.js       # Seller profile, application status, resubmit
│   │   │   └── admin.routes.js        # Approvals, suspension, plans, logs, overview
│   │   └── controllers/
│   │       ├── auth.controller.js
│   │       ├── seller.controller.js
│   │       └── admin.controller.js
│   └── tests/
│       └── access-control.test.js     # Automated RBAC & ownership tests
└── client/
    ├── package.json
    ├── index.html
    ├── vite.config.js
    ├── postcss.config.js
    ├── tailwind.config.js
    └── src/
        ├── main.jsx
        ├── index.css
        ├── App.jsx
        ├── lib/
        │   ├── api.js           # Fetch wrapper with credentials: 'include'
        │   └── format.js        # TND 3-decimal & French date formatters
        ├── context/
        │   └── AuthContext.jsx  # Current user session & role helpers
        ├── components/
        │   ├── Navbar.jsx       # Mobile-first French navigation
        │   ├── Footer.jsx
        │   ├── ProtectedRoute.jsx
        │   ├── StatusBadge.jsx
        │   └── LoadingScreen.jsx
        └── pages/
            ├── HomePage.jsx
            ├── LoginPage.jsx
            ├── RegisterBuyerPage.jsx
            ├── ApplySellerPage.jsx
            ├── BuyerDashboardPage.jsx
            ├── SellerDashboardPage.jsx
            ├── AdminDashboardPage.jsx
            └── UnauthorizedPage.jsx
```

## 11. Database Schema Overview (MySQL / Prisma)

Core tables introduced in Phase 1 (and ready for later phases):
- `Plan` — Subscription tiers (`BASIC`, `SILVER`, `GOLD`), editable by admin.
- `Sport` — Sports taxonomy (French name, slug, icon, sport-specific filter definitions JSON).
- `User` — Accounts for buyers, individual sellers, business sellers, and admins (`role`, `status`, `passwordHash`, `phone`, `suspendedReason`, `hasOrders`).
- `UserFavouriteSport` — Join table linking buyers to optional favourite sports.
- `SellerProfile` — Business/individual seller details, RNE number, unique shop name/slug, logo URL, slogan, description, plan FK, `approvalStatus`, rejection/suspension reason, appeal text & status, approved timestamps.
- `SellerSport` — Join table linking sellers to sports offered.
- `Holiday` — Configurable Tunisian public holidays for working-day calculations.
- `ActionLog` — Immutable audit trail of admin decisions, status changes, and appeals.

Planned tables for later phases (documented here for architectural coherence; added in their respective phases):
- `Product`, `ProductImage`, `ProductFlag` (Phase 2)
- `CartItem`, `Order`, `OrderItem`, `Payment`, `Invoice` (Phase 3)
- `ReturnRequest`, `Dispute`, `Review`, `ContactMessage` (Phase 4/5)

## 12. Phase Roadmap

1. **Phase 1 (Current)**: Setup, database, authentication, roles, seller application & admin approval, seed data, access control tests.
2. **Phase 2**: Catalog, product management (individual used vs business new, plan limits), shop pages, sport-specific filters, search, product flags/appeals, admin product approval.
3. **Phase 3**: Cart, checkout (one order per seller, stock reservation, snapshots), COD & Online payment (DEMO), order lifecycle & auto-cancel/auto-complete rules.
4. **Phase 4**: Returns (10 working days + holidays), disputes, fee eligibility & invoices, reviews.
5. **Phase 5**: Public Home with 3D hero (React Three Fiber + drei), Motion polish, offers/best sellers/monthly top 5, About/Contact/Legal pages, full admin statistics & messages.
