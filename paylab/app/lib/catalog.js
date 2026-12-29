import { ApiError } from './errors.js';
import { convertMinor, getCurrency, percentOf } from './money.js';

export const MAX_QTY = 10;

export const PRODUCTS = [
  { id: 'tee', emoji: '👕', name: 'QA Crew T-shirt', description: '"Works on my machine" printed on the back.', priceUsd: 1999 },
  { id: 'mug', emoji: '☕', name: 'Flaky Test Mug', description: 'Passes on the third retry. Dishwasher safe.', priceUsd: 1250 },
  { id: 'stickers', emoji: '🐞', name: 'Bug Hunter Stickers', description: 'Ten stickers for every bug you squash.', priceUsd: 499 },
  { id: 'hoodie', emoji: '🧥', name: 'Edge Case Hoodie', description: 'Fits every size from 0 to MAX_INT.', priceUsd: 4599 },
];

const PROMOS = {
  SAVE10: { percent: 10 },
  SUMMER24: { percent: 20, expired: true },
};

export function listProducts(currencyCode = 'USD') {
  const currency = getCurrency(currencyCode);
  return {
    currency: currency.code,
    products: PRODUCTS.map(({ priceUsd, ...product }) => ({ ...product, unitPrice: convertMinor(priceUsd, currency) })),
  };
}

export function quote({ items, currency: currencyCode, promoCode } = {}) {
  const currency = getCurrency(currencyCode);
  if (!Array.isArray(items) || items.length === 0) {
    throw new ApiError(400, 'invalid_items', 'Add at least one item to the cart.', { items: 'required' });
  }

  const seen = new Set();
  const lines = items.map((item) => {
    const product = PRODUCTS.find((p) => p.id === item?.id);
    if (!product) throw new ApiError(400, 'unknown_product', `Unknown product: ${item?.id}`, { items: 'unknown_product' });
    if (seen.has(product.id)) throw new ApiError(400, 'duplicate_item', `${product.name} appears more than once.`, { items: 'duplicate_item' });
    seen.add(product.id);
    if (!Number.isInteger(item.qty) || item.qty < 1 || item.qty > MAX_QTY) {
      throw new ApiError(400, 'invalid_quantity', `Quantity must be a whole number from 1 to ${MAX_QTY}.`, { items: 'invalid_quantity' });
    }
    const unitPrice = convertMinor(product.priceUsd, currency);
    return { id: product.id, name: product.name, qty: item.qty, unitPrice, lineTotal: unitPrice * item.qty };
  });

  const subtotal = lines.reduce((sum, line) => sum + line.lineTotal, 0);
  let promo = null;
  let discount = 0;
  if (promoCode !== undefined && promoCode !== null && String(promoCode).trim() !== '') {
    const code = String(promoCode).trim().toUpperCase();
    const found = PROMOS[code];
    if (!found) throw new ApiError(422, 'promo_invalid', "That promo code doesn't exist.", { promoCode: 'invalid' });
    if (found.expired) throw new ApiError(422, 'promo_expired', 'This promo code has expired.', { promoCode: 'expired' });
    promo = { code, percent: found.percent };
    discount = percentOf(subtotal, found.percent);
  }

  return { currency: currency.code, lines, subtotal, promo, discount, total: subtotal - discount };
}
