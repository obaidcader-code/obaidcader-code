# PayLab risk matrix

Each risk is scored as **likelihood × impact** (1 = low, 3 = high): 🔴 High (6–9), 🟠 Medium (3–4), 🟢 Low (1–2). High risks must have automated coverage before release.

| ID | Risk | L | I | Score | Mitigation in the app | Tests that cover it |
|---|---|:-:|:-:|:-:|---|---|
| R1 | Customer is charged twice after a double click or a retried request | 2 | 3 | 🔴 6 | Idempotency keys; Pay disabled while a payment is in flight | [resilience.spec.ts](../tests/e2e/resilience.spec.ts) (double click, dropped connection), [payments.api.spec.ts](../tests/api/payments.api.spec.ts) (5 concurrent requests), [payments.test.js](../tests/unit/payments.test.js) |
| R2 | Wrong amount charged because of rounding or currency decimals | 2 | 3 | 🔴 6 | Integer minor units and BigInt maths, half-up rounding, per-currency decimals | [money.test.js](../tests/unit/money.test.js), [catalog.api.spec.ts](../tests/api/catalog.api.spec.ts), [checkout.spec.ts](../tests/e2e/checkout.spec.ts) (JPY) |
| R3 | The total on screen differs from the amount charged | 2 | 3 | 🔴 6 | Out-of-order quote responses are ignored; Pay disabled while the total recalculates | [resilience.spec.ts](../tests/e2e/resilience.spec.ts) (stale quote, Pay disabled) |
| R4 | Full card number stored or returned | 1 | 3 | 🟠 3 | Only brand and last four digits are kept | [security.api.spec.ts](../tests/api/security.api.spec.ts), [payments.test.js](../tests/unit/payments.test.js) |
| R5 | Refund exceeds the payment, or a declined payment is refunded | 1 | 3 | 🟠 3 | Remaining-balance check; state rules | [payments.api.spec.ts](../tests/api/payments.api.spec.ts), [payments.test.js](../tests/unit/payments.test.js) |
| R6 | Invalid card accepted, or a valid card rejected | 2 | 2 | 🟠 4 | Luhn, brand, length, expiry and CVC rules | [cards.test.js](../tests/unit/cards.test.js), [payment-errors.spec.ts](../tests/e2e/payment-errors.spec.ts) |
| R7 | Expired promo accepted, or the discount is mis-rounded | 2 | 2 | 🟠 4 | Server-side promo rules | [money.test.js](../tests/unit/money.test.js), [checkout.spec.ts](../tests/e2e/checkout.spec.ts) |
| R8 | Checkout unusable with a keyboard or screen reader | 2 | 2 | 🟠 4 | Labels, linked error messages, focus management | [a11y.spec.ts](../tests/a11y/a11y.spec.ts) (axe on 4 states, keyboard-only purchase) |
| R9 | Mobile layout breaks | 2 | 2 | 🟠 4 | Responsive single-column layout | Every UI test runs on an emulated Pixel 7 |
| R10 | Malicious input reads files or crashes the server | 1 | 2 | 🟢 2 | Path checks, body size limit, JSON validation, security headers | [security.api.spec.ts](../tests/api/security.api.spec.ts) |
| R11 | Unintended visual change ships | 2 | 1 | 🟢 2 | n/a | [visual.spec.ts](../tests/visual/visual.spec.ts) |
| R12 | Unclear error when a wallet doesn't support the currency | 1 | 1 | 🟢 1 | Specific error message | [payment-errors.spec.ts](../tests/e2e/payment-errors.spec.ts) |

## Proving the tests work

A test that never fails proves nothing. For **R3**, the stale-response guard in [app.js](../app/public/app.js) was deliberately removed and the suite re-run. The test *"a slow, out-of-date quote never overwrites a newer total"* failed, showing **$19.99** instead of **$39.98**. With the guard restored, it passes.
