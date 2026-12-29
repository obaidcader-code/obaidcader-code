# PayLab test plan

## 1. Purpose and scope

PayLab is a sandbox checkout: customers add products to a cart, choose a currency, apply a promo code and pay by card or wallet. Successful payments can be refunded.

This plan describes how PayLab is tested, what "done" means, and where each type of test lives.

| In scope | Out of scope |
|---|---|
| Cart, quantity limits and currency conversion | Real payment-provider integration (PayLab simulates authorisation) |
| Promo codes and discount rounding | Load and performance testing |
| Card validation, test-card outcomes and wallet payments | Browsers other than Chromium (Firefox and WebKit can be added as Playwright projects) |
| Idempotent payments and refunds | Persistence across restarts (payments are held in memory) |
| API contract, error handling and basic security | |
| Accessibility (WCAG 2.2 AA) and keyboard use | |
| Desktop and mobile layouts, visual regression | |

## 2. Approach

Most checks run at the cheapest level that can catch the bug, with fewer, broader tests higher up.

| Level | Tool | What it covers | Where |
|---|---|---|---|
| Unit | Node test runner | Money maths, rounding, Luhn, card rules, idempotency, refund rules | [`tests/unit`](../tests/unit) |
| API | Playwright `request` | Endpoint contracts, status codes, error shapes, idempotency under concurrency, security | [`tests/api`](../tests/api) |
| UI end to end | Playwright with page objects | Real user journeys on desktop Chrome and an emulated Pixel 7 | [`tests/e2e`](../tests/e2e) |
| Accessibility | axe-core + Playwright | WCAG 2.2 AA scans of every screen state, keyboard-only checkout | [`tests/a11y`](../tests/a11y) |
| Visual | Playwright screenshots | Checkout, validation errors and receipt layouts | [`tests/visual`](../tests/visual) |

Exploratory testing covers what scripted tests miss (see section 8).

## 3. Test design techniques

| Technique | Applied to | Example |
|---|---|---|
| Equivalence partitioning | Card numbers, currencies, payment methods | One test per card brand and per decline reason |
| Boundary value analysis | Quantity (0, 1, 10, 11), expiry month, name length (60/61), refund amount | `validateCard` treats the current month as valid and last month as expired |
| Decision table | Test card → outcome | Visa/Mastercard/Amex succeed; three magic numbers decline with different codes |
| State transition | Payment status | See diagram below; every valid transition and the blocked ones are tested |
| Error guessing | Double clicks, dropped connections, slow responses, malformed input | `tests/e2e/resilience.spec.ts`, `tests/api/security.api.spec.ts` |

```mermaid
stateDiagram-v2
    [*] --> succeeded: card or wallet authorised
    [*] --> declined: test card declines
    succeeded --> partially_refunded: partial refund
    succeeded --> refunded: full refund
    partially_refunded --> partially_refunded: another partial refund
    partially_refunded --> refunded: refund the rest
    declined --> [*]: refunds rejected (409)
    refunded --> [*]: further refunds rejected (409)
```

## 4. Environments

| Environment | Details |
|---|---|
| Local | macOS, Node 22, `npm test`. Playwright starts the app automatically. |
| CI | GitHub Actions on Ubuntu, on every push and pull request touching `paylab/`, plus a weekly scheduled run |
| Browsers | Desktop Chrome (1280×720) and Pixel 7 emulation (mobile viewport, touch) |

## 5. Test data

| Data | Values |
|---|---|
| Successful cards | `4242 4242 4242 4242` (Visa), `5555 5555 5555 4444` (Mastercard), `3782 822463 10005` (Amex) |
| Declining cards | `4000 0000 0000 0002` (declined), `…9995` (insufficient funds), `…0127` (incorrect CVC) |
| Promo codes | `SAVE10` (valid, 10%), `SUMMER24` (expired), anything else (unknown) |
| Expiry dates | Generated three years ahead so tests never expire |

Every test creates its own payments, so tests are independent and run in parallel.

## 6. Entry and exit criteria

**Entry:** the app starts and `/api/health` returns `ok`; type checking passes.

**Exit (ready to release):**

- All unit, API, UI, accessibility and visual tests pass in CI
- No open Critical or High defects
- No WCAG 2.2 AA violations reported by axe
- Every High risk in the [risk matrix](risk-matrix.md) has at least one passing test

## 7. Defects

| Severity | Meaning | Example |
|---|---|---|
| Critical | Money or card data is wrong or exposed | Customer charged twice; full card number in a response |
| High | A core journey is blocked | Valid cards rejected; refunds fail |
| Medium | A journey works but is wrong or confusing | Wrong error message; discount off by one cent |
| Low | Cosmetic | Misaligned badge |

Failed CI runs keep a Playwright trace, screenshot and video for every failed test, attached to the run as the `playwright-report` artifact.

## 8. Exploratory charters

1. **Explore currency switching** mid-checkout, with promos applied, to discover rounding or display mismatches between the cart and the receipt.
2. **Explore interrupted payments** (offline mode, slow 3G throttling, refreshing during payment) to discover double charges or lost receipts.
3. **Explore the checkout with a screen reader** (VoiceOver) to discover unclear announcements for errors, totals and the receipt.

## 9. Reporting

- **Job summary:** each CI run writes a pass/fail table per suite to the run summary.
- **HTML report:** the full Playwright report is uploaded as a build artifact.
- **Results card:** runs on `main` update [`assets/paylab-results.svg`](../../assets/paylab-results.svg), shown on the profile README.
