# How Payment Gateway Works

See [docs/PAYMENT_FLOW.md](docs/PAYMENT_FLOW.md) for how the payment flow works.

# PayPal Payment Gateway (Sandbox)

A TypeScript + Express backend that integrates the **PayPal Orders v2 API**, with two payment modes:

| Mode                  | PayPal intent | Flow                                                                          |
| --------------------- | ------------- | ----------------------------------------------------------------------------- |
| **Automatic capture** | `CAPTURE`     | Buyer approves, server captures, money moves immediately                      |
| **Manual capture**    | `AUTHORIZE`   | Buyer approves, server authorizes (funds held), admin captures or voids later |

Built for learning and testing in the **PayPal sandbox**. It is not production-ready until you complete the go-live notes at the bottom.

## Features

- PayPal Buttons checkout pages for both modes (popup, guest card supported if your account allows it)
- Server-side prices (the browser sends only a `productId`)
- Manual flow: authorize, full or partial capture, void
- Refunds (full or partial)
- Admin page (capture, void, refund) protected by an admin token
- Webhooks with signature verification and duplicate-event protection
- Safety net: orders approved but never finalized by the browser are completed by the webhook or a reconcile job
- PostgreSQL + Prisma, with atomic status transitions (`PROCESSING` lock)
- Optional authorization-expiry job (reauthorize or void before the 29-day limit)

## Tech stack

Node.js, TypeScript, Express, Axios, PostgreSQL 16, Prisma 6, Docker Compose, plain HTML/JS frontend.

## Project structure

```
.
├── docker-compose.yml          # PostgreSQL container
├── prisma/
│   └── schema.prisma           # Payment, WebhookEvent tables
├── public/
│   ├── checkout-auto.html      # buyer page, automatic capture
│   ├── checkout-manual.html    # buyer page, manual capture
│   ├── admin.html              # admin panel
│   └── js/
│       ├── checkout.js
│       └── admin.js
├── src/
│   ├── server.ts / app.ts
│   ├── config/env.ts           # env validation
│   ├── paypal/                 # PayPal API services (token, orders, capture, authorize, refund, webhook verify)
│   ├── controllers/            # payment + webhook controllers
│   ├── routes/                 # /api/payments, /api/admin, /api/webhooks
│   ├── middleware/             # error handler, admin auth
│   ├── db/                     # Prisma client and repository
│   ├── jobs/                   # reconcile + authorization expiry jobs
│   └── types/
└── package.json
```

## Prerequisites

- **Node.js 20+** and npm
- **Docker Desktop** (for PostgreSQL), or your own PostgreSQL 14+
- A **PayPal developer account**: https://developer.paypal.com
- **ngrok** (or another tunnel) to receive webhooks locally

## 1. Clone and install

```bash
git clone <your-repo-url>
cd <repo-folder>
npm install
```

## 2. Get PayPal sandbox credentials

1. Open https://developer.paypal.com, go to **Apps & Credentials**, switch to **Sandbox**.
2. Click **Create App** (type: Merchant) and copy the **Client ID** and **Secret**.
3. Go to **Testing Tools, then Sandbox Accounts**. You get a **Business** account (receives money) and a **Personal** account (the test buyer). Open the Personal account with **View/Edit** to see its email and password. You will log in with it on the checkout popup.

## 3. Configure environment variables

Copy the template and fill in your values:

```bash
cp .env.example .env        # Windows PowerShell: Copy-Item .env.example .env
```

`.env.example`:

```env
# Server
PORT=5000
APP_URL=http://localhost:5000

# PayPal (SANDBOX)
PAYPAL_MODE=sandbox
PAYPAL_BASE_URL=https://api-m.sandbox.paypal.com
PAYPAL_CLIENT_ID=your_sandbox_client_id
PAYPAL_CLIENT_SECRET=your_sandbox_secret
PAYPAL_WEBHOOK_ID=your_webhook_id

# Admin panel
ADMIN_TOKEN=generate_a_long_random_string

# Database (matches docker-compose.yml)
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/paypal_demo?schema=public

# Optional: auto-void authorizations that are about to expire (default false = only warn)
# AUTO_VOID_EXPIRING=false
```

Generate an admin token:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

`.env` rules: no quotes, no spaces around `=`, no stray lines. Docker Compose also reads this file and fails on malformed lines. Never commit `.env`.

## 4. Start PostgreSQL

```bash
docker compose up -d
docker compose ps          # wait until the db is "healthy"
```

The container maps host port **5433** to Postgres 5432, so it won't clash with a local Postgres. If you change the port, update `DATABASE_URL` too.

Create the tables:

```bash
npx prisma migrate dev
```

## 5. Set up the webhook

PayPal must be able to reach your machine, so open a tunnel:

```bash
npx ngrok http 5000
```

Copy the `https://xxxx.ngrok-free.app` address, then in the PayPal dashboard open your app, go to **Webhooks**, then **Add Webhook**:

- **URL:** `https://xxxx.ngrok-free.app/api/webhooks/paypal` (the full path is required)
- **Events:** `CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED`, `PAYMENT.CAPTURE.DENIED`, `PAYMENT.CAPTURE.REFUNDED`, `PAYMENT.AUTHORIZATION.CREATED`, `PAYMENT.AUTHORIZATION.VOIDED` (or tick **All Events**)

Copy the **Webhook ID** into `PAYPAL_WEBHOOK_ID` in `.env`.

On ngrok's free plan the address changes each time you restart it, so update the webhook URL in the dashboard when that happens. The server requires `PAYPAL_WEBHOOK_ID` to start, so put a placeholder there if you want to try the pages before webhooks are set up (webhook verification will fail until the real ID is set).

## 6. Run the app

```bash
npm run dev
```

Expected output:

```
Server running on http://localhost:5000 (PayPal sandbox)
```

Check `http://localhost:5000/health` returns `{"ok":true}`.

## 7. Try it

Use a **private/incognito window** so no old PayPal session interferes.

| Page                       | URL                                        |
| -------------------------- | ------------------------------------------ |
| Automatic capture checkout | http://localhost:5000/checkout-auto.html   |
| Manual capture checkout    | http://localhost:5000/checkout-manual.html |
| Admin panel                | http://localhost:5000/admin.html           |

**Automatic flow:** click the PayPal button, log in with the sandbox **Personal** account, approve. The page shows `Paid. Capture id: ...`.

**Manual flow:** pay on the manual page. It shows `Authorized (funds held)`. Open the admin panel, enter your `ADMIN_TOKEN`, then **Capture** (full or partial) or **Void**. A captured order can be **refunded**.

Check the money on https://www.sandbox.paypal.com by logging in with the sandbox **Business** account.

Test cards (guest checkout) should come from the PayPal sandbox **Credit Card Generator** under Testing Tools. Random card numbers are often declined at capture time.

## API overview

**Buyer (public)**

| Method | Endpoint                                  | Purpose                                                      |
| ------ | ----------------------------------------- | ------------------------------------------------------------ |
| POST   | `/api/payments/auto/create`               | Create a `CAPTURE` order (body: `{ "productId": "book-1" }`) |
| POST   | `/api/payments/auto/:orderId/capture`     | Capture after approval                                       |
| POST   | `/api/payments/manual/create`             | Create an `AUTHORIZE` order                                  |
| POST   | `/api/payments/manual/:orderId/authorize` | Authorize after approval                                     |
| GET    | `/api/config`                             | Returns the Client ID for the PayPal SDK                     |

**Admin (header `x-admin-token`)**

| Method | Endpoint                               | Purpose                                                    |
| ------ | -------------------------------------- | ---------------------------------------------------------- |
| GET    | `/api/admin/payments`                  | List payments                                              |
| POST   | `/api/admin/payments/:orderId/capture` | Capture an authorization (optional `{ "amount": "6.00" }`) |
| POST   | `/api/admin/payments/:orderId/void`    | Void an authorization                                      |
| POST   | `/api/admin/payments/:orderId/refund`  | Refund (optional partial `amount`)                         |

**Webhook:** `POST /api/webhooks/paypal`

Products and prices live in `src/store/catalog.ts`. Keep the labels in the HTML dropdowns in sync with it.

## Payment statuses

`CREATED` then `PROCESSING` (short lock) then `AUTHORIZED` and/or `CAPTURED`, plus `VOIDED`, `REFUNDED`, `DENIED`, `EXPIRED`.

## Scripts

| Command              | Purpose                               |
| -------------------- | ------------------------------------- |
| `npm run dev`        | Start with auto-reload (tsx watch)    |
| `npm run build`      | Compile TypeScript to `dist/`         |
| `npm start`          | Run the compiled build                |
| `npm run typecheck`  | Type-check without emitting           |
| `npm run db:migrate` | Create/apply migrations (development) |
| `npm run db:studio`  | Browse the database in the browser    |
| `npm run test:token` | Verify PayPal credentials             |

## Troubleshooting

| Problem                              | Fix                                                                                                                              |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `Missing env var: NAME` at startup   | Add that variable to `.env`                                                                                                      |
| `invalid_client`                     | Wrong or mixed Client ID and Secret, or Live credentials used in sandbox                                                         |
| `P1000` authentication failed        | Wrong `DATABASE_URL`, or another Postgres is on that port. Check the port and run `docker compose down -v` then `up -d` to reset |
| `P1001` can't reach database         | Container not running. Check `docker compose ps`                                                                                 |
| Docker: `key cannot contain a space` | A malformed line in `.env`. Fix it, since Compose is stricter than Node                                                          |
| PayPal button missing                | Open the browser console (F12). Check `/api/config` and that `/js/checkout.js` loads                                             |
| `INSTRUMENT_DECLINED`                | The sandbox card or buyer account funding was refused. Use the Personal account login or a generated card                        |
| Webhook returns 404                  | The dashboard URL is missing `/api/webhooks/paypal`, or ngrok's address changed                                                  |
| Webhook returns 400                  | `PAYPAL_WEBHOOK_ID` doesn't match that webhook, or the webhook belongs to a different app                                        |
| `prisma generate` EPERM on Windows   | Stop the dev server, then run it again                                                                                           |

## Security notes

- Never commit `.env`. It holds your PayPal Secret and admin token.
- Only the Client ID is ever sent to the browser.
- The shared `ADMIN_TOKEN` is a learning-level protection. A real deployment needs named admin accounts, sessions, HTTPS and an audit log.
- Mark orders as paid only from server-verified captures or webhooks, never from the browser callback alone.

## Going live (not done yet)

Before real payments you would need: a Live PayPal app with live credentials and a separate live webhook, HTTPS with a valid certificate, `NODE_ENV=production` with `npx prisma migrate deploy`, a proper admin login, a Content-Security-Policy that allows PayPal's domains, and a real test payment that you then refund.

## License

## License

This project is licensed under the [MIT License](LICENSE).

See [UI Screenshots](UI-Screenshots/UI_screenshots.md) for screenshots of the checkout and admin pages.