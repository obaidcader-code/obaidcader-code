import { expect, test } from '@playwright/test';
import { cardOrder, createPayment } from '../support/api';
import { CARDS } from '../support/test-data';

test.describe('Security', () => {
  test('the full card number never appears in any response', async ({ request }) => {
    const created = await createPayment(request);
    const createdText = await created.text();
    const { id } = JSON.parse(createdText);
    const fetchedText = await (await request.get(`/api/payments/${id}`)).text();

    for (const text of [createdText, fetchedText]) {
      expect(text).not.toContain(CARDS.visa);
      expect(text).not.toContain('"cvc"');
    }
  });

  test('pages are served with protective security headers', async ({ request }) => {
    const response = await request.get('/');
    const headers = response.headers();
    expect(headers['content-security-policy']).toContain("default-src 'self'");
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('no-referrer');
  });

  for (const path of ['/..%2fserver.js', '/..%2f..%2fpackage.json', '/%2e%2e/lib/payments.js']) {
    test(`path traversal is blocked: ${path}`, async ({ request }) => {
      const response = await request.get(path);
      expect(response.status()).toBe(404);
      expect(await response.text()).not.toContain('import');
    });
  }

  test('malformed JSON is rejected cleanly', async ({ request }) => {
    const response = await request.post('/api/payments', {
      headers: { 'Content-Type': 'application/json' },
      data: Buffer.from('{"items": ['),
    });
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe('invalid_json');
  });

  test('non-JSON content types are rejected', async ({ request }) => {
    const response = await request.post('/api/quote', { headers: { 'Content-Type': 'text/plain' }, data: Buffer.from('hello') });
    expect(response.status()).toBe(415);
  });

  test('oversized request bodies are rejected', async ({ request }) => {
    const response = await createPayment(request, cardOrder({ padding: 'x'.repeat(20_000) }));
    expect(response.status()).toBe(413);
    expect((await response.json()).error.code).toBe('payload_too_large');
  });

  test('wrong HTTP methods get 405 with an Allow header', async ({ request }) => {
    const response = await request.delete('/api/payments');
    expect(response.status()).toBe(405);
    expect(response.headers()['allow']).toBe('POST');
  });

  test('errors never leak stack traces', async ({ request }) => {
    const response = await request.post('/api/quote', { data: { items: 'not-an-array', currency: 'USD' } });
    const text = await response.text();
    expect(text).not.toMatch(/at .+\.js:\d+/);
    expect(text).not.toContain('Error:');
  });
});
