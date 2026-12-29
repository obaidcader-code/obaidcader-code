// Magic card numbers that trigger a decline, in the style of real payment-provider sandboxes.
export const TEST_CARD_OUTCOMES = {
  '4000000000000002': 'card_declined',
  '4000000000009995': 'insufficient_funds',
  '4000000000000127': 'incorrect_cvc',
};

export const DECLINE_MESSAGES = {
  card_declined: 'Your card was declined.',
  insufficient_funds: 'Your card has insufficient funds.',
  incorrect_cvc: "Your card's security code is incorrect.",
};

const VALID_LENGTHS = { visa: [13, 16, 19], mastercard: [16], amex: [15] };

export function normaliseNumber(number) {
  return String(number ?? '').replace(/[\s-]/g, '');
}

export function passesLuhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return digits.length > 0 && sum % 10 === 0;
}

export function detectBrand(digits) {
  if (/^3[47]/.test(digits)) return 'amex';
  if (/^4/.test(digits)) return 'visa';
  if (/^(5[1-5]|222[1-9]|22[3-9]\d|2[3-6]\d{2}|27[01]\d|2720)/.test(digits)) return 'mastercard';
  return null;
}

/** Validates card details. Cards are valid until the end of their expiry month (UTC). */
export function validateCard(card, now = new Date()) {
  const errors = {};
  const number = normaliseNumber(card?.number);
  const brand = detectBrand(number);

  if (!number) errors.number = 'required';
  else if (!/^\d+$/.test(number)) errors.number = 'invalid';
  else if (!brand) errors.number = 'unsupported_brand';
  else if (!VALID_LENGTHS[brand].includes(number.length) || !passesLuhn(number)) errors.number = 'invalid';

  const expiry = String(card?.expiry ?? '').trim();
  const match = /^(\d{2})\s*\/\s*(\d{2})$/.exec(expiry);
  if (!expiry) errors.expiry = 'required';
  else if (!match || Number(match[1]) < 1 || Number(match[1]) > 12) errors.expiry = 'invalid';
  else {
    const month = Number(match[1]);
    const year = 2000 + Number(match[2]);
    const currentYear = now.getUTCFullYear();
    const currentMonth = now.getUTCMonth() + 1;
    if (year < currentYear || (year === currentYear && month < currentMonth)) errors.expiry = 'expired';
  }

  const cvc = String(card?.cvc ?? '').trim();
  const cvcLength = brand === 'amex' ? 4 : 3;
  if (!cvc) errors.cvc = 'required';
  else if (!new RegExp(`^\\d{${cvcLength}}$`).test(cvc)) errors.cvc = 'invalid';

  const name = String(card?.name ?? '').trim();
  if (!name) errors.name = 'required';
  else if (name.length > 60) errors.name = 'too_long';

  return { valid: Object.keys(errors).length === 0, errors, number, brand };
}
