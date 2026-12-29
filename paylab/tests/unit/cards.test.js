import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { detectBrand, passesLuhn, TEST_CARD_OUTCOMES, validateCard } from '../../app/lib/cards.js';

const NOW = new Date('2026-06-15T12:00:00Z');
const valid = { name: 'Ada Tester', number: '4242 4242 4242 4242', expiry: '12/30', cvc: '123' };

describe('passesLuhn', () => {
  test('accepts every sandbox test card', () => {
    for (const number of ['4242424242424242', '5555555555554444', '378282246310005', ...Object.keys(TEST_CARD_OUTCOMES)]) {
      assert.ok(passesLuhn(number), number);
    }
  });

  test('rejects a single mistyped digit', () => {
    assert.equal(passesLuhn('4242424242424241'), false);
  });

  test('rejects an empty string', () => {
    assert.equal(passesLuhn(''), false);
  });
});

describe('detectBrand', () => {
  for (const [number, brand] of [
    ['4242424242424242', 'visa'],
    ['5555555555554444', 'mastercard'],
    ['2221000000000009', 'mastercard'],
    ['2720990000000007', 'mastercard'],
    ['2721000000000000', null],
    ['378282246310005', 'amex'],
    ['341111111111111', 'amex'],
    ['6011111111111117', null],
  ]) {
    test(`${number} is ${brand ?? 'unsupported'}`, () => {
      assert.equal(detectBrand(number), brand);
    });
  }
});

describe('validateCard', () => {
  test('accepts a valid card and strips spaces', () => {
    const result = validateCard(valid, NOW);
    assert.equal(result.valid, true);
    assert.equal(result.number, '4242424242424242');
    assert.equal(result.brand, 'visa');
  });

  test('treats a card as valid until the end of its expiry month', () => {
    assert.equal(validateCard({ ...valid, expiry: '06/26' }, NOW).valid, true);
    assert.equal(validateCard({ ...valid, expiry: '05/26' }, NOW).errors.expiry, 'expired');
  });

  test('requires a 4-digit CVC for Amex and 3 digits for everything else', () => {
    const amex = { ...valid, number: '378282246310005' };
    assert.equal(validateCard({ ...amex, cvc: '1234' }, NOW).valid, true);
    assert.equal(validateCard({ ...amex, cvc: '123' }, NOW).errors.cvc, 'invalid');
    assert.equal(validateCard({ ...valid, cvc: '1234' }, NOW).errors.cvc, 'invalid');
  });

  for (const [label, overrides, field, code] of [
    ['a missing number', { number: '' }, 'number', 'required'],
    ['letters in the number', { number: '4242abcd42424242' }, 'number', 'invalid'],
    ['a number that fails Luhn', { number: '4242424242424241' }, 'number', 'invalid'],
    ['a Visa number of the wrong length', { number: '42424242424242' }, 'number', 'invalid'],
    ['an unsupported brand', { number: '6011111111111117' }, 'number', 'unsupported_brand'],
    ['month 13', { expiry: '13/30' }, 'expiry', 'invalid'],
    ['month 00', { expiry: '00/30' }, 'expiry', 'invalid'],
    ['a 4-digit year', { expiry: '12/2030' }, 'expiry', 'invalid'],
    ['a missing expiry', { expiry: '' }, 'expiry', 'required'],
    ['a 2-digit CVC', { cvc: '12' }, 'cvc', 'invalid'],
    ['letters in the CVC', { cvc: '12a' }, 'cvc', 'invalid'],
    ['a blank name', { name: '   ' }, 'name', 'required'],
    ['a 61-character name', { name: 'A'.repeat(61) }, 'name', 'too_long'],
  ]) {
    test(`rejects ${label}`, () => {
      const result = validateCard({ ...valid, ...overrides }, NOW);
      assert.equal(result.valid, false);
      assert.equal(result.errors[field], code);
    });
  }

  test('reports every invalid field at once', () => {
    assert.deepEqual(Object.keys(validateCard({}, NOW).errors).sort(), ['cvc', 'expiry', 'name', 'number']);
  });
});
