# ◆ PayLab

**A sandbox payment checkout and the QA suite that tests it.** I built the app and its test suite to show how I approach testing a payment flow: thinking about risk first, testing at the right level, and catching the bugs that cost real money.

<p align="center">
  <img src="../assets/paylab-results.svg" alt="PayLab test results" width="100%" />
</p>

<p align="center">
  <img src="tests/visual/visual.spec.ts-snapshots/checkout-desktop-chrome-darwin.png" alt="PayLab checkout with a discounted order" width="80%" />
</p>

## What's in the box

- **The app:** a dependency-free Node checkout. It has four products, five currencies (including zero-decimal JPY), promo codes, card and wallet payments, test cards that decline, idempotent payments, and full or partial refunds.
- **192 automated tests** across five levels, running on desktop and mobile
- **QA documentation:** a [test plan](docs/test-plan.md) and a [risk matrix](docs/risk-matrix.md) that maps every risk to the tests that cover it
- **CI on GitHub Actions:** type check, all suites, a job summary, the HTML report with traces, and an auto-updating results card

## Test strategy

| Level | Tests | Tooling | Highlights |
|---|---:|---|---|
| Unit | 73 | Node test runner | Table-driven boundary tests for rounding, Luhn, expiry months, quantities and refunds |
| API | 46 | Playwright `request` | Contracts per currency, idempotency under 5 concurrent requests, refunds, security |
| UI end to end | 32 × 2 | Playwright, page objects, custom fixtures | Every journey on desktop Chrome **and** an emulated Pixel 7 |
| Accessibility | 6 | axe-core | WCAG 2.2 AA on four screen states, plus a keyboard-only purchase |
| Visual | 3 | Playwright screenshots | Checkout, validation errors and receipt (payment ID masked) |

### Tests I'm most proud of

| Test | Why it matters |
|---|---|
| **A retry after a dropped connection doesn't charge twice** | Lets the payment reach the server, cuts the response, then checks that the retry reuses the same `Idempotency-Key` and gets the original payment back |
| **A slow, out-of-date quote never overwrites a newer total** | Holds the first network response, lets a newer one through, then releases the old one. The screen must keep the newer total. I confirmed this test catches the bug by removing the fix and watching it fail. |
| **Pay stays disabled while the total is recalculating** | The customer can never pay an amount different from the one shown |
| **5 concurrent requests with one key create one payment** | Proves idempotency holds under concurrency, not just for sequential retries |
| **The full card number never appears in any response** | Checks the API only ever returns the brand and last four digits |
| **A whole purchase with the keyboard alone** | Tab order, Enter to submit, and focus moved to the result for screen-reader users |

## Run it

Requires Node 22 or later.

```bash
cd paylab
npm install
npx playwright install chromium

npm start             # app at http://127.0.0.1:3000
npm test              # unit tests, then every Playwright suite
npm run test:api      # API suite only
npm run test:ui       # Playwright UI mode
npm run report        # open the last HTML report
```

Visual baselines are stored per operating system. To regenerate the Linux ones, run the **PayLab QA** workflow manually with **Regenerate the Linux visual baselines** ticked.

### Test cards

| Card number | Result |
|---|---|
| `4242 4242 4242 4242` | Visa, succeeds |
| `5555 5555 5555 4444` | Mastercard, succeeds |
| `3782 822463 10005` | Amex, succeeds (4-digit CVC) |
| `4000 0000 0000 0002` | Declined |
| `4000 0000 0000 9995` | Insufficient funds |
| `4000 0000 0000 0127` | Incorrect CVC |

Use any future expiry date. Promo codes: `SAVE10` (10% off) and `SUMMER24` (expired).

## API

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/health` | Health check |
| `GET` | `/api/currencies` | Supported currencies and their decimals |
| `GET` | `/api/products?currency=EUR` | Products priced in a currency |
| `POST` | `/api/quote` | Price a cart, with an optional promo code |
| `POST` | `/api/payments` | Take a payment (send an `Idempotency-Key` header to make retries safe) |
| `GET` | `/api/payments/:id` | Fetch a payment |
| `POST` | `/api/payments/:id/refunds` | Refund all or part of a payment |

Amounts are integers in the currency's minor unit (cents, or yen for JPY). Errors share one shape: `{ "error": { "code", "message", "fields"? } }`.

## Project structure

```
paylab/
├── app/
│   ├── server.js            # HTTP server, routing, security headers
│   ├── lib/                 # money, catalog, cards, payments (pure, unit-tested)
│   └── public/              # checkout UI (HTML, CSS, vanilla JS)
├── tests/
│   ├── unit/                # Node test runner
│   ├── api/                 # API contract, payments, security
│   ├── e2e/                 # checkout, payment errors, resilience
│   ├── a11y/                # axe scans and keyboard-only journey
│   ├── visual/              # screenshot tests and baselines
│   ├── pages/               # page objects
│   └── support/             # fixtures, test data, API helpers
├── docs/                    # test plan and risk matrix
├── scripts/ci-report.mjs    # job summary and results card
└── playwright.config.ts     # api, desktop-chrome and mobile-chrome projects
```

```mermaid
flowchart LR
  UI[Checkout UI] -->|fetch| API[Node HTTP server]
  API --> Catalog[catalog.js: products, quotes, promos]
  API --> Payments[payments.js: idempotency, refunds]
  Catalog --> Money[money.js: BigInt conversion, rounding]
  Payments --> Cards[cards.js: Luhn, brands, test cards]
```
