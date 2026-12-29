import type { APIRequestContext } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { validCard } from './test-data';

export const cardOrder = (overrides: Record<string, unknown> = {}) => ({
  items: [{ id: 'tee', qty: 1 }],
  currency: 'USD',
  method: 'card',
  card: validCard(),
  ...overrides,
});

export function createPayment(request: APIRequestContext, body: Record<string, unknown> = cardOrder(), key: string = randomUUID()) {
  return request.post('/api/payments', { data: body, headers: { 'Idempotency-Key': key } });
}

export async function createSucceededPayment(request: APIRequestContext) {
  const response = await createPayment(request);
  if (response.status() !== 201) throw new Error(`Payment setup failed with ${response.status()}: ${await response.text()}`);
  return response.json();
}
