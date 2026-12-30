import { beforeAll, describe, expect, test } from 'vitest';
import { call, login, newOrder } from '../api-client.ts';
import { contractErrors } from './openapi.ts';

// Proof that the validator catches a break: a real response, changed by hand, must be refused.
describe('a tampered response is refused', () => {
  let order: Record<string, any>;
  const errors = (body: unknown, status = 200) =>
    contractErrors('GET /orders/{orderId}', status, body);

  beforeAll(async () => {
    const token = await login();
    const path = `/orders/${await newOrder(token)}`;
    order = (await call({ method: 'GET', path, token })).body;
  });

  test('the original is accepted', () => {
    expect(errors(order)).toEqual([]);
  });

  test('extra field', () => {
    expect(errors({ ...order, internalNote: 'x' })).toEqual([
      '/ must NOT have additional properties: internalNote',
    ]);
  });

  test('extra field inside an item', () => {
    const items = [{ ...order.items[0], costCents: 1 }];
    expect(errors({ ...order, items })).toEqual([
      '/items/0 must NOT have additional properties: costCents',
    ]);
  });

  test('wrong type', () => {
    expect(errors({ ...order, totalCents: '8990' })).toEqual(['/totalCents must be integer']);
  });

  test('missing field', () => {
    const { updatedAt: _, ...incomplete } = order;
    expect(errors(incomplete)).toEqual(["/ must have required property 'updatedAt'"]);
  });

  test('status outside the enum', () => {
    expect(errors({ ...order, status: 'SHIPPED' })).toEqual([
      '/status must be equal to one of the allowed values',
    ]);
  });

  test('date in another format', () => {
    expect(errors({ ...order, createdAt: '30/12/2026' })).toEqual([
      '/createdAt must match format "date-time"',
    ]);
  });

  test('status code that is not documented', () => {
    expect(errors(order, 418)).toEqual(['GET /orders/{orderId} 418 is not documented']);
  });
});
