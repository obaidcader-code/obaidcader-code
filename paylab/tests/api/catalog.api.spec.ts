import { expect, test } from '@playwright/test';

test.describe('Catalog and quotes API', () => {
  test('health check reports ok', async ({ request }) => {
    const response = await request.get('/api/health');
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual({ status: 'ok' });
  });

  test('lists supported currencies with their minor-unit decimals', async ({ request }) => {
    const { currencies } = await (await request.get('/api/currencies')).json();
    expect(currencies).toEqual(
      expect.arrayContaining([
        { code: 'USD', decimals: 2 },
        { code: 'JPY', decimals: 0 },
      ]),
    );
  });

  const expectedTeePrices = [
    { currency: 'USD', unitPrice: 1999 },
    { currency: 'EUR', unitPrice: 1839 },
    { currency: 'GBP', unitPrice: 1579 },
    { currency: 'ZAR', unitPrice: 36982 },
    { currency: 'JPY', unitPrice: 3022 },
  ];
  for (const { currency, unitPrice } of expectedTeePrices) {
    test(`prices products in ${currency}`, async ({ request }) => {
      const response = await request.get(`/api/products?currency=${currency}`);
      expect(response.status()).toBe(200);
      const body = await response.json();
      expect(body.currency).toBe(currency);
      expect(body.products).toHaveLength(4);
      expect(body.products.find((p: { id: string }) => p.id === 'tee').unitPrice).toBe(unitPrice);
    });
  }

  test('rejects an unsupported currency', async ({ request }) => {
    const response = await request.get('/api/products?currency=BTC');
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toMatchObject({ code: 'unsupported_currency', fields: { currency: 'unsupported' } });
  });

  test('quotes a multi-line order with a promo code', async ({ request }) => {
    const response = await request.post('/api/quote', {
      data: { items: [{ id: 'tee', qty: 2 }, { id: 'hoodie', qty: 1 }], currency: 'USD', promoCode: 'save10' },
    });
    expect(response.status()).toBe(200);
    expect(await response.json()).toMatchObject({
      currency: 'USD',
      subtotal: 8597,
      promo: { code: 'SAVE10', percent: 10 },
      discount: 860,
      total: 7737,
    });
  });

  const invalidQuotes = [
    { name: 'missing items', body: { currency: 'USD' }, status: 400, code: 'invalid_items' },
    { name: 'unknown product', body: { items: [{ id: 'yacht', qty: 1 }], currency: 'USD' }, status: 400, code: 'unknown_product' },
    { name: 'negative quantity', body: { items: [{ id: 'tee', qty: -1 }], currency: 'USD' }, status: 400, code: 'invalid_quantity' },
    { name: 'quantity over 10', body: { items: [{ id: 'tee', qty: 11 }], currency: 'USD' }, status: 400, code: 'invalid_quantity' },
    { name: 'missing currency', body: { items: [{ id: 'tee', qty: 1 }] }, status: 400, code: 'unsupported_currency' },
    { name: 'expired promo', body: { items: [{ id: 'tee', qty: 1 }], currency: 'USD', promoCode: 'SUMMER24' }, status: 422, code: 'promo_expired' },
    { name: 'unknown promo', body: { items: [{ id: 'tee', qty: 1 }], currency: 'USD', promoCode: 'NOPE' }, status: 422, code: 'promo_invalid' },
  ];
  for (const { name, body, status, code } of invalidQuotes) {
    test(`rejects a quote with ${name}`, async ({ request }) => {
      const response = await request.post('/api/quote', { data: body });
      expect(response.status()).toBe(status);
      expect((await response.json()).error.code).toBe(code);
    });
  }
});
