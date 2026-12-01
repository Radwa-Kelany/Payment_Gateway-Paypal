# How the Payment Gateway Works

This document explains what happens when a buyer pays through this project, from the click on the PayPal button to the money arriving, and how the project handles the problems in between.

## Overview

Three parties take part in every payment:

- **Buyer's browser**: shows the PayPal button and popup. It never handles money or secrets.
- **Our server**: creates orders, captures or authorizes, and stores the result.
- **PayPal**: authenticates the buyer, holds or moves the money, and confirms by webhook.

![Card payment overview](../images/card_payment_overview.png)

## Sequence diagram

![Payment sequence diagram](../images/payment_sequence_diagram.png)

## Step by step

### 1. Authentication (server to PayPal)

Every server call to PayPal needs an access token. The server trades its Client ID and Secret for a token at `/v1/oauth2/token`, caches it, and attaches it as `Authorization: Bearer ...` on later calls. The Secret never leaves the server.

### 2. Create the order

The buyer clicks the PayPal button. The SDK calls our `createOrder` callback, which sends only a `productId` to the server. The server looks up the price in its own catalog, creates the order at PayPal, and saves a `Payment` row with status `CREATED`.

The order's `intent` decides the flow:

| Mode      | Intent      | After approval                                                |
| --------- | ----------- | ------------------------------------------------------------- |
| Automatic | `CAPTURE`   | Server captures, money moves immediately                      |
| Manual    | `AUTHORIZE` | Server authorizes (funds held), admin captures or voids later |

### 3. Buyer approves

The PayPal popup opens. The buyer logs in with a PayPal account, or pays by card as a guest if the account supports it, and approves. Approval is only consent. No money has moved and no hold exists yet.

### 4. Finalize (server to PayPal)

The SDK calls our `onApprove` callback with the order id. The browser sends it to the server, and the server finalizes the order:

- **Automatic:** `POST /v2/checkout/orders/{id}/capture` returns a capture id and the payment is `CAPTURED`.
- **Manual:** `POST /v2/checkout/orders/{id}/authorize` returns an authorization id and the payment is `AUTHORIZED`.

### 5. Manual flow: capture, void or expiry

Later, an admin uses the admin page:

- **Capture** takes the money (full or partial) from the authorization.
- **Void** releases the hold, and the buyer is never charged.
- An authorization lasts 29 days. The expiry job can reauthorize or void it before then.

### 6. Refunds

An admin can refund a capture fully or partially. Refunds use the capture id, so they work the same in both modes. A hold that was never captured is voided, not refunded.

### 7. Webhooks confirm the result

PayPal also calls `POST /api/webhooks/paypal` with events such as `CHECKOUT.ORDER.APPROVED`, `PAYMENT.CAPTURE.COMPLETED` and `PAYMENT.AUTHORIZATION.CREATED`. The server:

1. Verifies the signature with PayPal's verify API and rejects fake requests.
2. Records the event id in the database so duplicates are ignored.
3. Updates the payment status.

## Safety mechanisms

| Problem                                       | How it is handled                                                                                                    |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Buyer approves, then closes the tab           | The `CHECKOUT.ORDER.APPROVED` webhook finalizes the order. A reconcile job catches missed webhooks.                  |
| Browser and webhook finalize at the same time | A `PROCESSING` status acts as an atomic lock, so only one caller talks to PayPal.                                    |
| Retried requests                              | Capture and authorize use a deterministic `PayPal-Request-Id`, so PayPal recognizes repeats.                         |
| Duplicate webhook events                      | The event id is a unique key in the `WebhookEvent` table.                                                            |
| Buyer changes the price                       | Impossible. The browser sends only a `productId`.                                                                    |
| Card or funding source declined               | The server returns `INSTRUMENT_DECLINED`, and the page reopens the popup on the same order with `actions.restart()`. |
| Authorization about to expire                 | The expiry job reauthorizes once, then voids or warns.                                                               |

## Payment state diagram (UML)

```mermaid
stateDiagram-v2
    [*] --> CREATED
    CREATED --> PROCESSING: approved / lock
    PROCESSING --> CREATED: failed / unlock
    PROCESSING --> AUTHORIZED: manual
    PROCESSING --> CAPTURED: auto
    PROCESSING --> DENIED: capture denied
    AUTHORIZED --> CAPTURED: admin capture
    AUTHORIZED --> VOIDED: admin void
    AUTHORIZED --> EXPIRED: after 29 days
    CAPTURED --> CAPTURED: partial refund
    CAPTURED --> REFUNDED: full refund
    DENIED --> [*]
    VOIDED --> [*]
    EXPIRED --> [*]
    REFUNDED --> [*]
```

## Where this lives in the code

| Part                           | File                                                    |
| ------------------------------ | ------------------------------------------------------- |
| Token and PayPal requests      | `src/paypal/client.ts`                                  |
| Create order                   | `src/paypal/orders.service.ts`                          |
| Capture / authorize            | `src/paypal/capture.service.ts`, `authorize.service.ts` |
| Shared finalize logic and lock | `src/paypal/finalize.service.ts`                        |
| Manual capture, void           | `src/paypal/manualCapture.service.ts`                   |
| Refunds                        | `src/paypal/refunds.service.ts`                         |
| Webhook verification           | `src/paypal/webhook.service.ts`                         |
| Routes and controllers         | `src/routes/`, `src/controllers/`                       |
| Buyer pages                    | `public/checkout-auto.html`, `checkout-manual.html`     |
| Admin page                     | `public/admin.html`                                     |

## Entity relationship diagram (ERD)

```mermaid
erDiagram
  Order ||--o{ Payment : "has attempts"
  Order {
    uuid id PK
    string productId
    string amount
    string currency
    OrderStatus status
    datetime createdAt
    datetime updatedAt
  }
  Payment {
    uuid id PK
    uuid orderId FK
    string paypalOrderId UK
    PaymentMode mode
    string amount
    string currency
    PaymentStatus status
    string authorizationId UK "nullable"
    string captureId UK "nullable"
    string refundId "nullable"
    datetime authorizationExpiresAt "nullable"
    int reauthorizedCount
    datetime createdAt
    datetime updatedAt
  }
  WebhookEvent {
    string eventId PK
    string type
    datetime processedAt
  }
```

## Sandbox only

Everything here runs against the PayPal sandbox with fake accounts and fake money. See the README for setup, and its "Going live" note for what is still missing before real payments.
