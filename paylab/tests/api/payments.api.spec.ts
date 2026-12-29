import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cardOrder, createPayment, createSucceededPayment } from '../support/api';
import { CARDS, validCard } from '../support/test-data';

test.describe('Payments API', () => {
  const cardOutcomes = [
    { name: 'Visa', card: validCard({ number: CARDS.visa }), status: 'succeeded', declineCode: null, brand: 'visa' },
    { name: 'Mastercard', card: validCard({ number: CARDS.mastercard }), status: 'succeeded', declineCode: null, brand: 'mastercard' },
    { name: 'Amex', card: validCard({ number: CARDS.amex, cvc: '1234' }), status: 'succeeded', declineCode: null, brand: 'amex' },
    { name: 'generic decline', card: validCard({ number: CARDS.declined }), status: 'declined', declineCode: 'card_declined', brand: 'visa' },
    { name: 'insufficient funds', card: validCard({ number: CARDS.insufficientFunds }), status: 'declined', declineCode: 'insufficient_funds', brand: 'visa' },
    { name: 'incorrect CVC', card: validCard({ number: CARDS.incorrectCvc }), status: 'declined', declineCode: 'incorrect_cvc', brand: 'visa' },
  ];
  for (const { name, card, status, declineCode, brand } of cardOutcomes) {
    test(`${name} card is ${status}`, async ({ request }) => {
      const response = await createPayment(request, cardOrder({ card }));
      expect(response.status()).toBe(201);
      const payment = await response.json();
      expect(payment).toMatchObject({ status, declineCode, amount: 1999, currency: 'USD' });
      expect(payment.id).toMatch(/^pay_[0-9a-f]{16}$/);
      expect(payment.paymentMethod).toEqual({ type: 'card', brand, last4: card.number.slice(-4) });
    });
  }

  test('a created payment can be fetched by id', async ({ request }) => {
    const payment = await createSucceededPayment(request);
    const response = await request.get(`/api/payments/${payment.id}`);
    expect(response.status()).toBe(200);
    expect(await response.json()).toEqual(payment);
  });

  test('an unknown payment id returns 404', async ({ request }) => {
    const response = await request.get('/api/payments/pay_doesnotexist');
    expect(response.status()).toBe(404);
    expect((await response.json()).error.code).toBe('payment_not_found');
  });

  test('invalid card details return every field error at once', async ({ request }) => {
    const response = await createPayment(request, cardOrder({ card: { name: '', number: '4242424242424241', expiry: '01/20', cvc: '1' } }));
    expect(response.status()).toBe(400);
    expect((await response.json()).error).toMatchObject({
      code: 'invalid_card',
      fields: { name: 'required', number: 'invalid', expiry: 'expired', cvc: 'invalid' },
    });
  });

  test('wallet payments succeed in a supported currency', async ({ request }) => {
    const response = await createPayment(request, cardOrder({ method: 'wallet', wallet: 'applepay', card: undefined, currency: 'JPY' }));
    expect(response.status()).toBe(201);
    expect(await response.json()).toMatchObject({ status: 'succeeded', amount: 3022, currency: 'JPY', paymentMethod: { type: 'wallet', wallet: 'applepay' } });
  });

  test('Samsung Pay rejects JPY', async ({ request }) => {
    const response = await createPayment(request, cardOrder({ method: 'wallet', wallet: 'samsungpay', card: undefined, currency: 'JPY' }));
    expect(response.status()).toBe(422);
    expect((await response.json()).error.code).toBe('currency_not_supported');
  });

  test('an unknown payment method is rejected', async ({ request }) => {
    const response = await createPayment(request, cardOrder({ method: 'crypto' }));
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe('invalid_method');
  });
});

test.describe('Idempotency', () => {
  test('retrying with the same key replays the payment instead of charging twice', async ({ request }) => {
    const key = randomUUID();
    const first = await createPayment(request, cardOrder(), key);
    const retry = await createPayment(request, cardOrder(), key);

    expect(first.status()).toBe(201);
    expect(retry.status()).toBe(200);
    expect(retry.headers()['idempotent-replayed']).toBe('true');
    expect((await retry.json()).id).toBe((await first.json()).id);
  });

  test('concurrent requests with the same key create exactly one payment', async ({ request }) => {
    const key = randomUUID();
    const responses = await Promise.all(Array.from({ length: 5 }, () => createPayment(request, cardOrder(), key)));
    const ids = new Set(await Promise.all(responses.map(async (r) => (await r.json()).id)));
    expect(ids.size).toBe(1);
    expect(responses.filter((r) => r.status() === 201)).toHaveLength(1);
  });

  test('reusing a key with a different body is a conflict', async ({ request }) => {
    const key = randomUUID();
    await createPayment(request, cardOrder(), key);
    const response = await createPayment(request, cardOrder({ items: [{ id: 'mug', qty: 1 }] }), key);
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe('idempotency_conflict');
  });

  test('a malformed key is rejected', async ({ request }) => {
    const response = await createPayment(request, cardOrder(), 'bad key!');
    expect(response.status()).toBe(400);
    expect((await response.json()).error.code).toBe('invalid_idempotency_key');
  });
});

test.describe('Refunds', () => {
  test('partial refunds then a full refund of the remainder', async ({ request }) => {
    const payment = await createSucceededPayment(request);

    const partial = await request.post(`/api/payments/${payment.id}/refunds`, { data: { amount: 500 } });
    expect(partial.status()).toBe(201);
    expect((await partial.json()).payment).toMatchObject({ status: 'partially_refunded', amountRefunded: 500 });

    const rest = await request.post(`/api/payments/${payment.id}/refunds`, { data: {} });
    expect(rest.status()).toBe(201);
    const body = await rest.json();
    expect(body.refund.amount).toBe(1499);
    expect(body.payment).toMatchObject({ status: 'refunded', amountRefunded: 1999 });
    expect(body.payment.refunds).toHaveLength(2);
  });

  test('cannot refund more than the remaining amount', async ({ request }) => {
    const payment = await createSucceededPayment(request);
    const response = await request.post(`/api/payments/${payment.id}/refunds`, { data: { amount: 2000 } });
    expect(response.status()).toBe(422);
    expect((await response.json()).error.code).toBe('amount_exceeds_remaining');
  });

  test('cannot refund a fully refunded payment again', async ({ request }) => {
    const payment = await createSucceededPayment(request);
    await request.post(`/api/payments/${payment.id}/refunds`, { data: {} });
    const response = await request.post(`/api/payments/${payment.id}/refunds`, { data: {} });
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe('already_refunded');
  });

  test('cannot refund a declined payment', async ({ request }) => {
    const declined = await (await createPayment(request, cardOrder({ card: validCard({ number: CARDS.declined }) }))).json();
    const response = await request.post(`/api/payments/${declined.id}/refunds`, { data: {} });
    expect(response.status()).toBe(409);
    expect((await response.json()).error.code).toBe('not_refundable');
  });
});
