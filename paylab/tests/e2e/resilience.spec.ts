import { expect, test } from '../support/fixtures';
import { PRODUCTS, validCard } from '../support/test-data';

test.describe('Resilience', () => {
  test('double-clicking Pay sends only one payment request', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.fillCard(validCard());

    let paymentRequests = 0;
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/payments') paymentRequests++;
    });

    await checkout.payButton.dblclick();

    await expect(checkout.result.heading).toHaveText('Payment successful');
    expect(paymentRequests).toBe(1);
  });

  test('a retry after a dropped connection reuses the idempotency key, so nobody is charged twice', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);
    await checkout.fillCard(validCard());

    const keys: string[] = [];
    await page.route('**/api/payments', async (route) => {
      keys.push(route.request().headers()['idempotency-key']);
      if (keys.length === 1) {
        // The server takes the payment, but the response never reaches the browser.
        await route.fetch();
        await route.abort('connectionreset');
        return;
      }
      await route.continue();
    });

    await checkout.pay();
    await expect(checkout.formError).toHaveText("We couldn't reach the server. Check your connection and try again.");

    const retryResponse = page.waitForResponse('**/api/payments');
    await checkout.pay();
    const response = await retryResponse;

    expect(response.status()).toBe(200);
    expect(response.headers()['idempotent-replayed']).toBe('true');
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    await expect(checkout.result.heading).toHaveText('Payment successful');
  });

  test('a slow, out-of-date quote never overwrites a newer total', async ({ checkout, page }) => {
    let releaseFirstQuote!: () => void;
    const firstQuoteHeld = new Promise<void>((resolve) => (releaseFirstQuote = resolve));
    let quoteRequests = 0;
    await page.route('**/api/quote', async (route) => {
      if (++quoteRequests === 1) await firstQuoteHeld;
      await route.continue();
    });

    const addTee = page.getByRole('button', { name: `Add one ${PRODUCTS.tee.name}` });
    await addTee.click();
    await addTee.click();
    await expect(checkout.total).toHaveText('$39.98');

    const staleResponse = page.waitForResponse('**/api/quote');
    releaseFirstQuote();
    await staleResponse;
    await page.evaluate(() => new Promise(requestAnimationFrame));

    await expect(checkout.total).toHaveText('$39.98');
    await expect(checkout.payButton).toHaveText('Pay $39.98');
  });

  test('Pay stays disabled while the total is being recalculated', async ({ checkout, page }) => {
    await checkout.addToCart(PRODUCTS.tee.name);

    let releaseQuote!: () => void;
    const quoteHeld = new Promise<void>((resolve) => (releaseQuote = resolve));
    await page.route('**/api/quote', async (route) => {
      await quoteHeld;
      await route.continue();
    });

    await page.getByRole('button', { name: `Add one ${PRODUCTS.mug.name}` }).click();
    await expect(checkout.payButton).toBeDisabled();

    releaseQuote();
    await expect(checkout.payButton).toHaveText('Pay $32.49');
    await expect(checkout.payButton).toBeEnabled();
  });
});
