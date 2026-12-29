import { createHash, randomBytes } from 'node:crypto';
import { DECLINE_MESSAGES, TEST_CARD_OUTCOMES, validateCard } from './cards.js';
import { quote } from './catalog.js';
import { ApiError } from './errors.js';

export const WALLETS = {
  applepay: { name: 'Apple Pay', unsupportedCurrencies: [] },
  samsungpay: { name: 'Samsung Pay', unsupportedCurrencies: ['JPY'] },
};

const IDEMPOTENCY_KEY = /^[A-Za-z0-9_-]{8,64}$/;

const newId = (prefix) => `${prefix}_${randomBytes(8).toString('hex')}`;

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

const fingerprint = (body) => createHash('sha256').update(stableStringify(body)).digest('hex');

export class PaymentStore {
  #payments = new Map();
  #idempotencyKeys = new Map();

  /** Creates a payment. Repeating a request with the same Idempotency-Key replays the original result. */
  create(body, idempotencyKey) {
    if (idempotencyKey !== undefined) {
      if (!IDEMPOTENCY_KEY.test(idempotencyKey)) {
        throw new ApiError(400, 'invalid_idempotency_key', 'Idempotency-Key must be 8-64 letters, digits, dashes or underscores.');
      }
      const existing = this.#idempotencyKeys.get(idempotencyKey);
      if (existing) {
        if (existing.fingerprint !== fingerprint(body)) {
          throw new ApiError(409, 'idempotency_conflict', 'This Idempotency-Key was already used with a different request.');
        }
        return { payment: this.get(existing.paymentId), replayed: true };
      }
    }

    const order = quote(body);
    const { paymentMethod, declineCode } = this.#authorise(body, order.currency);
    const payment = {
      id: newId('pay'),
      status: declineCode ? 'declined' : 'succeeded',
      declineCode,
      declineMessage: declineCode ? DECLINE_MESSAGES[declineCode] : null,
      amount: order.total,
      amountRefunded: 0,
      currency: order.currency,
      order: { lines: order.lines, subtotal: order.subtotal, discount: order.discount, promo: order.promo },
      paymentMethod,
      refunds: [],
      createdAt: new Date().toISOString(),
    };

    this.#payments.set(payment.id, payment);
    if (idempotencyKey !== undefined) {
      this.#idempotencyKeys.set(idempotencyKey, { fingerprint: fingerprint(body), paymentId: payment.id });
    }
    return { payment: structuredClone(payment), replayed: false };
  }

  get(id) {
    const payment = this.#payments.get(id);
    if (!payment) throw new ApiError(404, 'payment_not_found', `No payment with id ${id}.`);
    return structuredClone(payment);
  }

  /** Refunds `amount` (defaults to everything not yet refunded). */
  refund(id, body = {}) {
    const payment = this.#payments.get(id);
    if (!payment) throw new ApiError(404, 'payment_not_found', `No payment with id ${id}.`);
    if (payment.status === 'declined') throw new ApiError(409, 'not_refundable', 'Declined payments cannot be refunded.');

    const remaining = payment.amount - payment.amountRefunded;
    if (remaining === 0) throw new ApiError(409, 'already_refunded', 'This payment has already been refunded in full.');

    const amount = body.amount ?? remaining;
    if (!Number.isInteger(amount) || amount <= 0) {
      throw new ApiError(400, 'invalid_amount', 'Refund amount must be a positive whole number of minor units.', { amount: 'invalid' });
    }
    if (amount > remaining) {
      throw new ApiError(422, 'amount_exceeds_remaining', `Only ${remaining} can still be refunded.`, { amount: 'exceeds_remaining' });
    }

    const refund = { id: newId('re'), amount, createdAt: new Date().toISOString() };
    payment.refunds.push(refund);
    payment.amountRefunded += amount;
    payment.status = payment.amountRefunded === payment.amount ? 'refunded' : 'partially_refunded';
    return { refund, payment: structuredClone(payment) };
  }

  #authorise(body, currency) {
    if (body.method === 'card') {
      const result = validateCard(body.card);
      if (!result.valid) throw new ApiError(400, 'invalid_card', 'Check the highlighted card details.', result.errors);
      // Only the brand and last four digits are kept; the full card number is never stored or returned.
      return {
        paymentMethod: { type: 'card', brand: result.brand, last4: result.number.slice(-4) },
        declineCode: TEST_CARD_OUTCOMES[result.number] ?? null,
      };
    }
    if (body.method === 'wallet') {
      const wallet = WALLETS[body.wallet];
      if (!wallet) throw new ApiError(400, 'invalid_wallet', 'Choose Apple Pay or Samsung Pay.', { wallet: 'unsupported' });
      if (wallet.unsupportedCurrencies.includes(currency)) {
        throw new ApiError(422, 'currency_not_supported', `${wallet.name} doesn't support ${currency}.`, { currency: 'unsupported' });
      }
      return { paymentMethod: { type: 'wallet', wallet: body.wallet }, declineCode: null };
    }
    throw new ApiError(400, 'invalid_method', 'Payment method must be "card" or "wallet".', { method: 'invalid' });
  }
}
