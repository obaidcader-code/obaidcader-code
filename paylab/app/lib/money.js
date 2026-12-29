import { ApiError } from './errors.js';

// Rates are stored as integer micro-units so conversions never touch floating point.
export const CURRENCIES = {
  USD: { code: 'USD', decimals: 2, rateMicros: 1_000_000 },
  EUR: { code: 'EUR', decimals: 2, rateMicros: 920_000 },
  GBP: { code: 'GBP', decimals: 2, rateMicros: 790_000 },
  ZAR: { code: 'ZAR', decimals: 2, rateMicros: 18_500_000 },
  JPY: { code: 'JPY', decimals: 0, rateMicros: 151_200_000 },
};

export function getCurrency(code) {
  const currency = typeof code === 'string' ? CURRENCIES[code.trim().toUpperCase()] : undefined;
  if (!currency) {
    throw new ApiError(400, 'unsupported_currency', `Unsupported currency: ${code}`, { currency: 'unsupported' });
  }
  return currency;
}

/** Converts US cents to the minor unit of `currency`, rounding half up. */
export function convertMinor(usdCents, { decimals, rateMicros }) {
  const numerator = BigInt(usdCents) * BigInt(rateMicros) * 10n ** BigInt(decimals);
  const denominator = 100n * 1_000_000n;
  return Number((numerator * 2n + denominator) / (2n * denominator));
}

/** Returns `percent`% of a minor-unit amount, rounding half up. */
export function percentOf(amount, percent) {
  return Number((BigInt(amount) * BigInt(percent) * 2n + 100n) / 200n);
}
