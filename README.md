# LocalPlate

Zero-commission hyperlocal food ordering for India. Customers pay **offline dine-in menu prices**; third-party bike couriers (Porter / Rapido / Shiprocket Quick) handle delivery with a transparent fare.

## Stack

- **Next.js 16** (App Router) + TypeScript + Tailwind CSS 4
- **Supabase** (PostgreSQL, RLS, Realtime) — required for production
- **Razorpay** UPI/Card checkout + signature verification
- Modular logistics adapters with a working **MockCourierAdapter** sandbox

## Quick start (local development)

```bash
npm install
npm run dev:customer
```

Open [http://localhost:3000](http://localhost:3000).
The vendor and admin surfaces run separately with `npm run dev:vendor` (port 3002) and
`npm run dev:admin` (port 3003). In-memory and browser-local sandbox modes are for development
only; production requires the configured Supabase project and live integrations.

Copy the variables from `.env.example` into each app's `.env.local` and configure the needed
values. The root storefront reads partner restaurants from Supabase; without a connected and
seeded database, it loads but has no restaurant catalog.

| Surface | Local URL |
|--------|------------|
| Customer storefront | `http://localhost:3000/` |
| Restaurant menu | `http://localhost:3000/restaurant/[id]` |
| Cart + checkout | `http://localhost:3000/cart` |
| Live order tracking | `http://localhost:3000/orders/[id]` |
| Vendor dashboard | `http://localhost:3002/partner/dashboard` |
| Admin / ops | `http://localhost:3003/admin` |

The storefront does not contain hard-coded partner restaurants. Connect and seed Supabase to
populate it with restaurant-owned catalog data.

### Local demo data

`npm run seed` populates the Supabase demo catalog after valid credentials and migrations are
configured. The customer storefront does not contain hard-coded partner restaurants.

## Supabase setup

1. Create a Supabase project and apply every file in `supabase/migrations/` in numeric order
   (`001` through `004`). Do not use the legacy `supabase/schema.sql` as a substitute; it describes
   an older, incompatible schema.
2. Configure the Supabase URL, public key, and service-role key for each deployed app and set
   `DEMO_MODE=false`.
3. Configure `ORDER_ACCESS_SECRET`, `ADMIN_SESSION_SECRET`, admin access, SMS OTP, live Razorpay
   keys, `LOGISTICS_WEBHOOK_SECRET`, and credentials for a supported live courier adapter. Never
   use mock courier or test payment keys in production.
4. Verify the migration against staging before production. To load the sample catalog locally:

```bash
npm run seed
```

## API routes

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/api/delivery/estimate` | Live fare + ETA from lat/lng |
| `POST` | `/api/delivery/dispatch` | Request a configured courier for a ready, payable order |
| `POST` | `/api/webhooks/logistics` | Provider status → orders/deliveries |
| `POST` | `/api/payments/razorpay` | Create order / verify signature |
| `GET/POST` | `/api/orders` | List / create orders |
| `GET/PATCH` | `/api/orders/[id]` | Fetch / update status |
| `GET/POST` | `/api/restaurants` | Discover / onboard |
| `GET/POST` | `/api/menu` | Menu CRUD |

## Pricing model

- Food: exact offline dine-in price (restaurant owns the menu)
- GST: 5% on food
- Delivery: provider-estimated fare (current estimate starts at ₹25 for up to 2 km)
- Platform fee: flat ₹15
- Commission to restaurants: **0%**
- Savings badge: compares vs ~35% aggregator food markup

## Logistics adapters

```
src/lib/logistics/
  mock.ts           # working sandbox (5s rider assignment)
  porter.ts         # REST stub — wire PORTER_API_KEY
  shiprocket.ts     # REST stub — wire SHIPROCKET_API_KEY
  index.ts          # getCourierAdapter()
```

Use `LOGISTICS_PROVIDER=borzo|porter|shiprocket_quick` and configure the corresponding live
credentials. `mock` is disabled in production. Rapido and Pidge adapters are not implemented and
fail rather than silently falling back to the mock courier.

## Scripts

```bash
npm run dev      # Next.js dev server
npm run build    # production build
npm run seed     # push demo data to Supabase
```

`npm run dev` starts the customer app; use `npm run dev:vendor` and `npm run dev:admin` for the
other surfaces.

## Notes

- Mobile-first layout (max-width phone column).
- Emerald `#10B981` for savings; slate `#0F172A` for type.
- The older NetBite storefront supports cash/UPI-at-delivery orders. These remain marked pending
  until the vendor marks collection after delivery. Razorpay checkout is used by the LocalPlate
  cart flow.
