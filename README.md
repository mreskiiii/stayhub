# StayHub

StayHub is a full-stack hotel booking application for exploring Indonesian boutique stays, reserving a room and managing hotel operations. It includes six fictional properties, twelve individually bookable rooms, a complete mock payment flow and a Midtrans Sandbox integration.

![StayHub hotel collection and destination search](docs/explore.jpg)

## Run with Docker

Install Docker with Compose v2 and Node.js 22.12 or newer. From the repository root:

```sh
node scripts/setup-env.js
docker compose up --build -d
```

Open [StayHub](http://localhost:3000), [Swagger UI](http://localhost:3000/api/docs) or the [OpenAPI specification](http://localhost:3000/api/openapi.json). Compose starts PostgreSQL, applies the migrations, seeds the catalogue, and starts Express and Next.js. Only the web service is exposed on the host. Use `docker compose logs -f migrate api web` for startup diagnostics and `docker compose down` to stop the stack while retaining its database volume.

### Demo accounts

| Role          | Email                | Password                                       |
| ------------- | -------------------- | ---------------------------------------------- |
| Customer      | `guest@stayhub.test` | Generated `DEMO_PASSWORD` in your local `.env` |
| Administrator | `admin@stayhub.test` | Same locally generated value                   |

The setup script generates random session, database and demo credentials on first use. Reruns retain existing values. Seed operations preserve existing passwords, catalogue edits, bookings and reviews. The sample reviews belong to fictional, disabled fixture accounts. The customer demo starts with an empty trip history.

## Run without Docker

Use Node.js 22.12+ and a PostgreSQL database owned by the application role. Prisma needs permission to create tables, types, constraints and indexes in the target schema.

```sh
npm ci
npm run setup:env
# Set DATABASE_URL in .env to the connection string for your database.
npm run db:migrate
npm run db:seed
npm run dev
```

The web app listens on port 3000 and proxies `/api/*` to Express on port 4000. Set `API_ORIGIN` before building when the API runs on a different host. For an optimized build, run `npm run build`, then run `npm run start:api` and `npm run start:web` in separate terminals.

### Restart a local Windows build

After the native setup and `npm run build`, double-click `Start-StayHub.cmd` in the repository root. It starts missing services in the background, checks the Express API and the Next.js proxy, and writes logs under `.local/`. Start your PostgreSQL service first unless you already have the optional local Windows cluster in `.local/pgdata` on port 55439 with its embedded tools. The launcher reuses that cluster and does not initialize, migrate or seed a database. Rebuild after code changes. For Docker installations use `docker compose up -d`.

### Configuration

| Variable              | Purpose                                                                                     |
| --------------------- | ------------------------------------------------------------------------------------------- |
| `DATABASE_URL`        | Native Prisma PostgreSQL connection string. Compose supplies an internal connection string. |
| `POSTGRES_PASSWORD`   | Generated PostgreSQL password for Compose                                                   |
| `JWT_SECRET`          | Random signing key of at least 32 characters                                                |
| `DEMO_PASSWORD`       | Initial password for both seeded demo accounts                                              |
| `APP_ORIGIN`          | Exact public web origin, used for origin checks and payment returns                         |
| `API_ORIGIN`, `PORT`  | Express proxy destination and API listener port                                             |
| `PAYMENT_MODE`        | `mock` by default, or `midtrans` for Sandbox                                                |
| `MIDTRANS_SERVER_KEY` | Sandbox server key, held only by Express                                                    |
| `COOKIE_SECURE`       | Set to `true` behind public HTTPS                                                           |

## Customer walkthrough

### Hotel directory

**Hotel directory** searches a bundled Indonesia-wide snapshot of named OpenStreetMap objects tagged `tourism=hotel`. Search by hotel, address or nearby town, then open the source map. When the address lacks a city, the importer labels the nearest mapped city or town within approximately 50 km as nearby. Map entries can be incomplete or duplicated. Use the date form to check offers for the visible listings.

Run `npm run directory:refresh` from the repository root with network access and restart Express to update the snapshot. Two Overpass queries fetch properties and named towns. An incomplete response leaves the previous snapshot intact. The compressed directory is available at `/api/directory/download`. Data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), distributed under [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).

### Nuitée Connect hotel inventory

Destination searches include the national directory even when the curated collection has no matches. Dates and adult count carry over. Category and budget apply to curated stays. Both lists default to **Lowest price**. Curated stays use the lowest eligible nightly price. Directory listings use the cheapest room total for the selected dates. Partner prices are sorted within the current page, grouped by currency with IDR first and unpriced hotels last. Demo prices are sorted across all matching pages. Choose **Name (A–Z)** to restore directory order. Map listings alone provide no prices. Choose one partner at a time.

1. Run `npm run db:migrate` and `npx prisma generate` with Express stopped. Create a [Nuitée Connect account](https://docs.nuitee.com/docs/faq). Keep your key in the API environment only. Leave both Amadeus credentials empty.
2. Set `NUITEE_API_KEY` to your sandbox key and restart Express. The `sand_` and `sandbox_` prefixes select test mode. Use **Semarang**, dates within a 30-night stay and 1–9 adults. Availability is requested for one room, with Indonesian nationality and IDR pricing. Confirm that nationality at checkout.
3. Set `NUITEE_BOOKING_ENABLED=true` and restart Express to enable eligible offers. Test with sandbox data and the [Nuitée Payment SDK](https://docs.nuitee.com/docs/user-payment). After authorization choose **Finish booking** in **My trips**. A redirect alone never confirms a room. Close an unpaid checkout only before authorization. Closing it cannot reverse a payment.
4. Before going live verify the full workflow with your own account. A `prod_` key selects live inventory and requires provider activation with a valid card. Live checkout also requires an HTTPS `APP_ORIGIN`. Enabling live checkout can charge real payments and reserve real rooms. Review [current API pricing and usage limits](https://docs.nuitee.com/reference/api-pricing-usage-costs). Free core access is conditional on fair use and a 5,000 to 1 search-to-book ratio. Monitor usage in the provider dashboard.

**How it works** — The server matches one normalized name within 250 metres using `/data/hotels`, caches identity lookups for an hour and requests fresh offers for the visible page with `/hotels/rates`. It skips the paid Places and price index APIs. An unmatched, ambiguous or unavailable property has no bookable rate. The app shows up to three rates per property. Offers with excluded fees or insufficient cancellation details are view-only.

**Payment and recovery** — The API checks the signed offer and revalidates dates, room, price and cancellation terms through `/rates/prebook`. Only the initiating browser receives the payment SDK session. The hosted form handles card entry. The server uses its saved transaction reference for `/rates/book` and atomically claims the order once. Reconcile unresolved, pending or abandoned payments, changes and cancellations with Nuitée before retrying. Partner orders are separate from Midtrans, local occupancy and local invoices. Configure your reverse proxy to omit payment return query strings from logs. Automated tests use simulated provider responses and a simulated payment form. An account-backed end-to-end test is still required.

### Amadeus Enterprise hotel inventory

Run `npm run db:migrate` and `npx prisma generate` after upgrading an existing installation. Configure the Express environment and restart the API. The integration targets the Enterprise travel host and requires access to Hotel List, Hotel Search and Hotel Booking. [Amadeus search APIs](https://developers.amadeus.com/enterprise/category/hotel/api/search-and-shopping) · [Booking APIs](https://developers.amadeus.com/enterprise/category/hotel/api/booking)

| Variable                                        | Purpose                                                                                                         |
| ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `AMADEUS_ENV`                                   | `test` uses the Enterprise sandbox. `production` selects live inventory.                                        |
| `AMADEUS_CLIENT_ID` and `AMADEUS_CLIENT_SECRET` | Server-side Enterprise OAuth credentials issued for the selected environment                                    |
| `AMADEUS_AGENT_EMAIL`                           | Travel agency contact for the order                                                                             |
| `AMADEUS_BOOKING_ENABLED`                       | Defaults to `false`. Enable when the office is authorized to book using its IATA profile and `TRAVEL_AGENT_ID`. |

1. Search by destination, set the dates and adult count, and select **Check availability**. Each page looks up at most 24 listings. Cached geocode searches match a single normalized hotel name within 250 metres. Ambiguous matches, provider errors and missing offers have distinct labels.
2. Totals are for one room for the entire stay, in the returned currency. Only offers with an explicit `NONE` payment policy and no deposit, card or guarantee requirement can be submitted. Other rates remain view-only. The agency booking source comes from the connected office. Confirm that this payment method and request schema are supported by your Enterprise contract before enabling production.
3. Sign in, review the terms, and enter lead guest details. The server verifies the signed ten-minute quote and retrieves the offer again before submitting a Hotel Order. A changed offer requires a fresh search. Production submission can create a real reservation payable at the property.
4. **My trips** lists provider orders separately from locally managed inventory. The server records a unique request key and locks duplicate stays before submission. It never automatically retries an uncertain order. The agency must reconcile pending or uncertain orders, changes and cancellations with the provider. Partner reservations are excluded from local room occupancy, Midtrans charges and paid invoices.

With all inventory credentials empty, `AMADEUS_ENV=test` and `PAYMENT_MODE=mock`, **Preview demo rates** explicitly opts into synthetic examples for the current directory page. These simulations have no relationship to hotel inventory and never contact a supplier. A provider outage never switches an actual search to synthetic rates. The integration suite substitutes deterministic HTTP responses. Live Amadeus inventory requires a provisioned Enterprise account.

### Password recovery

Choose **Forgot password?** at sign-in. Each new link replaces the previous one, expires after 15 minutes and can be used once. A successful change ends previous sessions. Set `SMTP_URL` and `MAIL_FROM` in the API environment for email delivery, and set `APP_ORIGIN` to your public HTTPS origin. With a localhost origin and no SMTP configuration, open the latest matching message in `.local/mail/` on the API host. With Compose, the equivalent path inside the API container is `/app/.local/mail/`. Demo password resets apply to the database account independently of the seed configuration.

### Book and print a stay

1. Search by property, city or region. Set dates and party size to filter against actual room-night availability. Refine by hotel category, nightly budget, price or guest rating.
2. Open a hotel for its image gallery, amenities, verified guest reviews and room-specific availability calendar. Save it to your wishlist using the heart control.
3. Pick a room and dates to see the total in Indonesian rupiah. **Reserve room** creates a 15-minute hold and opens checkout in **My trips**.
4. Choose **Confirm demo payment** in mock mode. Open **Print e-booking** for a print-ready A4 confirmation or download the PDF invoice. Both options are also available under **Admin → Bookings**. Cancelled reservations retain their paid invoice with the current refund status.
5. Cancel an eligible booking from **My trips**. A paid cancellation creates a refund obligation in the admin ledger. After checkout, the guest can leave one review per completed booking.

## Admin workspace

Open **Admin** after signing in as the seeded administrator.

| Area       | Actions                                                                                                                                          |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Reports    | Select an inclusive date range and inspect booking count, net retained paid receipts and occupied room nights by property                        |
| Properties | Create and edit hotels, galleries, amenities, physical rooms, capacities and nightly rates. Uncheck **Listed for booking** to archive inventory. |
| Bookings   | Inspect guest, property, dates and payment state. Cancel eligible reservations.                                                                  |
| Customers  | Inspect reservation counts and enable or disable account access                                                                                  |
| Payments   | Inspect provider, amount and payment state. Record an externally completed refund with its reference.                                            |

Revenue counts currently paid reservations by payment date. Cancelled payments awaiting refund and refunded payments are excluded. Occupancy divides confirmed room nights in the selected date range by the number of configured physical rooms multiplied by calendar days. Archived rooms stay in the denominator. This demo does not maintain historical room commissioning or maintenance intervals.

## Architecture

| Layer    | Implementation                                                                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web      | Next.js App Router, TypeScript, Tailwind CSS, local shadcn/ui-style Button using Radix Slot and CVA, Sonner, Lucide, locally hosted Inter and Playfair Display |
| API      | Node.js, Express, Zod validation, JWT in an HTTP-only SameSite cookie, bcrypt password hashes                                                                  |
| Storage  | PostgreSQL and Prisma with versioned SQL migrations                                                                                                            |
| Delivery | Docker Compose, npm lockfile, GitHub Actions, Playwright browser tests                                                                                         |

```text
web/app/           Customer and administrator routes
web/components/    Search, hotel cards, booking form, calendar and session UI
web/lib/           Typed API client, formatting and domain types
api/               Express routes, reservation/payment services, OpenAPI definition
prisma/            Schema, migrations and repeatable Indonesian seed
scripts/           Local secret initialization
tests/             Unit, PostgreSQL integration and browser suites
.github/workflows/ Verification and Compose smoke tests
```

### Entity relationship diagram

```mermaid
erDiagram
    USER ||--o{ BOOKING : makes
    USER ||--o{ DIRECTORY_ORDER : requests
    USER ||--o{ FAVORITE : saves
    HOTEL ||--o{ FAVORITE : appears_in
    HOTEL ||--o{ ROOM : contains
    ROOM ||--o{ BOOKING : reserved_as
    BOOKING ||--o{ RESERVED_NIGHT : claims
    ROOM ||--o{ RESERVED_NIGHT : occupies
    BOOKING ||--o| PAYMENT : bills
    PAYMENT ||--o{ PAYMENT_EVENT : records
    BOOKING ||--o| REVIEW : receives
```

### Reservation integrity

Stay dates are Jakarta calendar dates. Checkout is exclusive. The amount is the server-side nightly rate multiplied by 1–30 nights, stored in integer IDR. A room row represents one physical unit. Prices and totals are captured at booking time.

A transaction inserts the reservation, payment record and one row per occupied night. The composite primary key on `ReservedNight(roomId, day)` makes overlap impossible, including across application instances. PostgreSQL also checks date order, price arithmetic, room capacity bounds and rating bounds. A unique customer/request key makes retries return the same reservation. Cancellation and expiry lock the booking row before releasing its nights. Expiry runs on a timer and during availability and reservation operations.

### Authentication and API documentation

The browser uses same-origin requests. Express validates JSON inputs, rate-limits authentication attempts, verifies JWT signatures and checks the current account status on each protected request. Administrative routes enforce role checks. Booking, payment and invoice routes enforce ownership. Public registration always creates a customer.

Swagger describes methods, request fields, query parameters, response formats and cookie authentication. Sign in through the application or the login operation to try authenticated routes from the same origin. [Interactive documentation](http://localhost:3000/api/docs) · [OpenAPI JSON](http://localhost:3000/api/openapi.json)

| Endpoint                                               | Purpose                                                                                              |
| ------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| `GET /api/hotels`                                      | Search and filter available inventory                                                                |
| `GET /api/rooms/{id}/availability?from=YYYY-MM-DD`     | Read a 42-day calendar window                                                                        |
| `POST /api/bookings`                                   | Hold a room. Send a UUID in `Idempotency-Key` and `roomId`, `checkIn`, `checkOut`, `guests` in JSON. |
| `POST /api/bookings/{id}/checkout`                     | Start or reuse the payment session                                                                   |
| `GET /api/bookings/{id}/invoice`                       | Download the paid invoice                                                                            |
| `POST /api/payments/webhook`                           | Receive verified Sandbox state changes                                                               |
| `GET /api/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD` | Revenue and occupancy report                                                                         |

### Midtrans Sandbox

Set `PAYMENT_MODE=midtrans`, add a Sandbox `MIDTRANS_SERVER_KEY`, and set `APP_ORIGIN` to the web app’s HTTPS origin. Configure that origin plus `/api/payments/webhook` as the payment notification URL in the Midtrans Sandbox dashboard. Restart the API. Hosted Snap checkout uses the booking ID as its order ID and stores the returned redirect URL for reuse. Use a public HTTPS endpoint for provider callbacks. [Midtrans notification documentation](https://docs.midtrans.com/docs/https-notification-webhooks)

The webhook verifies the SHA-512 signature with a timing-safe comparison, reads the authoritative transaction status from Midtrans, checks the order, currency and amount, then updates the ledger inside a transaction. Duplicate notifications reuse a unique payment event. A late settlement after cancellation or timeout enters `REFUND_DUE` and leaves the released room available. Returning from the payment page does not authorize settlement.

## Verification

Use a disposable **seeded** PostgreSQL database for the integration and browser suites. The browser walkthrough creates a customer and a cancelled trip. The Midtrans integration test substitutes a deterministic Sandbox transport and exercises signatures, duplicate delivery, settlement after cancellation and full refunds.

```sh
npm test
npm run test:integration
npm run build
npm run typecheck
npx playwright install chromium
npm run test:e2e
```

GitHub Actions runs the suites against PostgreSQL and separately builds the Compose stack and checks the proxied health and catalogue endpoints.

Local verification used a native PostgreSQL instance, the production Next.js build and Chromium. Both migrations applied, repeat seeding succeeded, and the unit, integration and browser checks covered booking conflicts, payment replay, account permissions, invoices, the admin workspace and Swagger UI. The Compose configuration passed validation with Docker Compose v2.39.4. Container startup requires a Docker engine and is covered by the separate CI job.

### Operating limits

- Mock checkout is the default. Real Sandbox verification requires a merchant account, key and publicly reachable webhook. Refund operations record a completed provider refund reference. The UI does not initiate money movement or support partial refunds.
- Holds expire after 15 minutes. Cancellation is available through the arrival date in Jakarta. Each booking covers one room for one party, at one nightly rate.
- Hotel galleries accept local paths and HTTPS image URLs. The bundled photographs illustrate fictional properties. [Unsplash image sources](docs/photography.md)
- The application is designed for a portfolio deployment. The Compose stack binds the web port to loopback. Supply an HTTPS reverse proxy and deployment-specific secret management for public hosting.
