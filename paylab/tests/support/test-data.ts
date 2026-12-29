export const CARDS = {
  visa: '4242424242424242',
  mastercard: '5555555555554444',
  amex: '378282246310005',
  declined: '4000000000000002',
  insufficientFunds: '4000000000009995',
  incorrectCvc: '4000000000000127',
} as const;

const futureYear = String((new Date().getUTCFullYear() + 3) % 100).padStart(2, '0');
export const FUTURE_EXPIRY = `12/${futureYear}`;

export interface CardDetails {
  name: string;
  number: string;
  expiry: string;
  cvc: string;
}

export const validCard = (overrides: Partial<CardDetails> = {}): CardDetails => ({
  name: 'Ada Tester',
  number: CARDS.visa,
  expiry: FUTURE_EXPIRY,
  cvc: '123',
  ...overrides,
});

export const PRODUCTS = {
  tee: { id: 'tee', name: 'QA Crew T-shirt' },
  mug: { id: 'mug', name: 'Flaky Test Mug' },
  stickers: { id: 'stickers', name: 'Bug Hunter Stickers' },
  hoodie: { id: 'hoodie', name: 'Edge Case Hoodie' },
} as const;
