import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { PaymentStore } from '../../app/lib/payments.js';

const card = (number = '4242424242424242') => ({ name: 'Ada Tester', number, expiry: '12/99', cvc: '123' });
const order = (overrides = {}) => ({ items: [{ id: 'tee', qty: 1 }], currency: 'USD', method: 'card', card: card(), ...overrides });

let store;
beforeEach(() => {
  store = new PaymentStore();
});

describe('PaymentStore.create', () => {
  test('charges the quoted total and stores only the last four card digits', () => {
    const { payment } = store.create(order({ promoCode: 'SAVE10' }));
    assert.equal(payment.status, 'succeeded');
    assert.equal(payment.amount, 1799);
    assert.deepEqual(payment.paymentMethod, { type: 'card', brand: 'visa', last4: '4242' });
    assert.ok(!JSON.stringify(payment).includes('4242424242424242'));
  });

  for (const [number, declineCode] of [
    ['4000000000000002', 'card_declined'],
    ['4000000000009995', 'insufficient_funds'],
    ['4000000000000127', 'incorrect_cvc'],
  ]) {
    test(`declines test card ${number} with ${declineCode}`, () => {
      const { payment } = store.create(order({ card: card(number) }));
      assert.equal(payment.status, 'declined');
      assert.equal(payment.declineCode, declineCode);
    });
  }

  test('rejects Samsung Pay in JPY', () => {
    assert.throws(() => store.create(order({ method: 'wallet', wallet: 'samsungpay', currency: 'JPY', card: undefined })), {
      status: 422,
      code: 'currency_not_supported',
    });
  });
});

describe('idempotency', () => {
  test('replays the original payment for a repeated key', () => {
    const first = store.create(order(), 'key-12345678');
    const second = store.create(order(), 'key-12345678');
    assert.equal(second.replayed, true);
    assert.equal(second.payment.id, first.payment.id);
  });

  test('treats re-ordered JSON keys as the same request', () => {
    const first = store.create(order(), 'key-12345678');
    const { card: c, ...rest } = order();
    const second = store.create({ card: { cvc: c.cvc, expiry: c.expiry, number: c.number, name: c.name }, ...rest }, 'key-12345678');
    assert.equal(second.payment.id, first.payment.id);
  });

  test('refuses to reuse a key for a different request', () => {
    store.create(order(), 'key-12345678');
    assert.throws(() => store.create(order({ items: [{ id: 'tee', qty: 2 }] }), 'key-12345678'), {
      status: 409,
      code: 'idempotency_conflict',
    });
  });

  test('does not burn a key on a request that failed validation', () => {
    assert.throws(() => store.create(order({ card: card('1234') }), 'key-12345678'), { code: 'invalid_card' });
    assert.equal(store.create(order(), 'key-12345678').replayed, false);
  });

  for (const key of ['short', 'has spaces in it', 'x'.repeat(65)]) {
    test(`rejects the malformed key "${key.slice(0, 20)}"`, () => {
      assert.throws(() => store.create(order(), key), { status: 400, code: 'invalid_idempotency_key' });
    });
  }
});

describe('PaymentStore.refund', () => {
  test('supports partial refunds followed by a refund of the remainder', () => {
    const { payment } = store.create(order());
    const partial = store.refund(payment.id, { amount: 999 });
    assert.equal(partial.payment.status, 'partially_refunded');

    const rest = store.refund(payment.id);
    assert.equal(rest.refund.amount, 1000);
    assert.equal(rest.payment.status, 'refunded');
    assert.equal(rest.payment.amountRefunded, 1999);
  });

  test('never refunds more than was paid', () => {
    const { payment } = store.create(order());
    assert.throws(() => store.refund(payment.id, { amount: 2000 }), { status: 422, code: 'amount_exceeds_remaining' });
    store.refund(payment.id);
    assert.throws(() => store.refund(payment.id, { amount: 1 }), { status: 409, code: 'already_refunded' });
  });

  for (const amount of [0, -1, 1.5, '100']) {
    test(`rejects a refund amount of ${JSON.stringify(amount)}`, () => {
      const { payment } = store.create(order());
      assert.throws(() => store.refund(payment.id, { amount }), { status: 400, code: 'invalid_amount' });
    });
  }

  test('refuses to refund a declined payment', () => {
    const { payment } = store.create(order({ card: card('4000000000000002') }));
    assert.throws(() => store.refund(payment.id), { status: 409, code: 'not_refundable' });
  });

  test('returns copies so callers cannot change stored payments', () => {
    const { payment } = store.create(order());
    payment.amount = 1;
    assert.equal(store.get(payment.id).amount, 1999);
  });
});
