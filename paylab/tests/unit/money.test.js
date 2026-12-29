import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { listProducts, quote } from '../../app/lib/catalog.js';
import { convertMinor, getCurrency, percentOf } from '../../app/lib/money.js';

describe('convertMinor', () => {
  test('keeps USD amounts unchanged', () => {
    assert.equal(convertMinor(1999, getCurrency('USD')), 1999);
  });

  test('converts to zero-decimal currencies without inventing cents', () => {
    // $19.99 × 151.2 = ¥3,022.488
    assert.equal(convertMinor(1999, getCurrency('JPY')), 3022);
  });

  test('rounds exact halves up', () => {
    // $19.99 × 18.5 = R369.815 → R369.82
    assert.equal(convertMinor(1999, getCurrency('ZAR')), 36982);
    assert.equal(convertMinor(5, { decimals: 2, rateMicros: 500_000 }), 3);
  });

  test('stays exact for large amounts where floating point would drift', () => {
    assert.equal(convertMinor(9_007_199_254_740, { decimals: 2, rateMicros: 1_000_000 }), 9_007_199_254_740);
  });
});

describe('percentOf', () => {
  for (const [amount, percent, expected] of [
    [1999, 10, 200],
    [1994, 10, 199],
    [5, 10, 1],
    [0, 10, 0],
  ]) {
    test(`${percent}% of ${amount} is ${expected}`, () => {
      assert.equal(percentOf(amount, percent), expected);
    });
  }
});

describe('getCurrency', () => {
  test('accepts lower-case codes', () => {
    assert.equal(getCurrency('eur').code, 'EUR');
  });

  for (const code of ['XXX', '', null, 42]) {
    test(`rejects ${JSON.stringify(code)}`, () => {
      assert.throws(() => getCurrency(code), { status: 400, code: 'unsupported_currency' });
    });
  }
});

describe('quote', () => {
  test('totals every line in the chosen currency', () => {
    const result = quote({ items: [{ id: 'tee', qty: 2 }, { id: 'mug', qty: 1 }], currency: 'EUR' });
    assert.deepEqual(result.lines.map((l) => l.lineTotal), [1839 * 2, 1150]);
    assert.equal(result.subtotal, 4828);
    assert.equal(result.total, 4828);
  });

  test('applies promo codes case-insensitively and rounds the discount', () => {
    const result = quote({ items: [{ id: 'tee', qty: 1 }], currency: 'USD', promoCode: ' save10 ' });
    assert.deepEqual(result.promo, { code: 'SAVE10', percent: 10 });
    assert.equal(result.discount, 200);
    assert.equal(result.total, 1799);
  });

  test('rejects expired and unknown promo codes', () => {
    const base = { items: [{ id: 'tee', qty: 1 }], currency: 'USD' };
    assert.throws(() => quote({ ...base, promoCode: 'SUMMER24' }), { status: 422, code: 'promo_expired' });
    assert.throws(() => quote({ ...base, promoCode: 'FREE100' }), { status: 422, code: 'promo_invalid' });
  });

  for (const [label, items, code] of [
    ['an empty cart', [], 'invalid_items'],
    ['an unknown product', [{ id: 'yacht', qty: 1 }], 'unknown_product'],
    ['a quantity of 0', [{ id: 'tee', qty: 0 }], 'invalid_quantity'],
    ['a quantity above the limit', [{ id: 'tee', qty: 11 }], 'invalid_quantity'],
    ['a fractional quantity', [{ id: 'tee', qty: 1.5 }], 'invalid_quantity'],
    ['a quantity sent as a string', [{ id: 'tee', qty: '1' }], 'invalid_quantity'],
    ['the same product twice', [{ id: 'tee', qty: 1 }, { id: 'tee', qty: 1 }], 'duplicate_item'],
  ]) {
    test(`rejects ${label}`, () => {
      assert.throws(() => quote({ items, currency: 'USD' }), { status: 400, code });
    });
  }

  test('accepts the maximum quantity', () => {
    assert.equal(quote({ items: [{ id: 'stickers', qty: 10 }], currency: 'USD' }).total, 4990);
  });
});

describe('listProducts', () => {
  test('prices every product in the requested currency', () => {
    const { currency, products } = listProducts('JPY');
    assert.equal(currency, 'JPY');
    assert.equal(products.find((p) => p.id === 'tee').unitPrice, 3022);
    assert.ok(products.every((p) => !('priceUsd' in p)));
  });
});
