import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, test } from 'vitest';
import { call, cancelledOrder, demo, login, newOrder, type ApiRequest } from '../api-client.ts';
import { contractErrors, document, documentedResponses } from './openapi.ts';

let token: string;
beforeAll(async () => {
  token = await login();
});

const items = [{ productId: 'p-2', quantity: 2 }];
type Request = Omit<ApiRequest, 'method'>;

/** One real request for each documented response. The key names the response it must get. */
const cases: Record<string, () => Request | Promise<Request>> = {
  'GET /health 200': () => ({ path: '/health' }),

  'POST /auth/login 200': () => ({ path: '/auth/login', body: demo }),
  'POST /auth/login 400': () => ({ path: '/auth/login', body: { email: demo.email } }),
  'POST /auth/login 401': () => ({ path: '/auth/login', body: { ...demo, password: 'wrong' } }),

  'GET /products 200': () => ({ path: '/products' }),

  'POST /orders 201': () => ({ path: '/orders', token, body: { items } }),
  'POST /orders 200': async () => {
    const headers = { 'Idempotency-Key': randomUUID() };
    const repeated = { path: '/orders', token, body: { items }, headers };
    await call({ method: 'POST', ...repeated });
    return repeated;
  },
  'POST /orders 400': () => ({ path: '/orders', token, body: { items: [] } }),
  'POST /orders 401': () => ({ path: '/orders', body: { items } }),
  'POST /orders 422': () => ({
    path: '/orders',
    token,
    body: { items: [{ productId: 'p-999', quantity: 1 }] },
  }),

  'GET /orders 200': async () => {
    await newOrder(token); // An empty list would match any item schema.
    return { path: '/orders', token };
  },
  'GET /orders 400': () => ({ path: '/orders?status=UNKNOWN', token }),
  'GET /orders 401': () => ({ path: '/orders' }),

  'GET /orders/{orderId} 200': async () => ({ path: `/orders/${await newOrder(token)}`, token }),
  'GET /orders/{orderId} 401': () => ({ path: '/orders/o-1' }),
  'GET /orders/{orderId} 404': () => ({ path: '/orders/o-1', token }),

  'POST /orders/{orderId}/cancel 200': async () => ({
    path: `/orders/${await newOrder(token)}/cancel`,
    token,
  }),
  'POST /orders/{orderId}/cancel 401': () => ({ path: '/orders/o-1/cancel' }),
  'POST /orders/{orderId}/cancel 404': () => ({ path: '/orders/o-1/cancel', token }),
  'POST /orders/{orderId}/cancel 409': async () => ({
    path: `/orders/${await cancelledOrder(token)}/cancel`,
    token,
  }),
};

describe('real responses match openapi.json', () => {
  test.each(Object.entries(cases))('%s', async (name, request) => {
    const [method, path, status] = name.split(' ') as ['GET' | 'POST', string, string];
    const response = await call({ method, ...(await request()) });

    expect(response.status).toBe(Number(status));
    expect(contractErrors(`${method} ${path}`, response.status, response.body)).toEqual([]);
  });

  test('POST /orders 422 when the key is reused with another body', async () => {
    const headers = { 'Idempotency-Key': randomUUID() };
    const send = (quantity: number) =>
      call({
        method: 'POST',
        path: '/orders',
        token,
        headers,
        body: { items: [{ productId: 'p-2', quantity }] },
      });
    await send(1);
    const response = await send(2);

    expect(response.status).toBe(422);
    expect(response.body.error).toBe('IDEMPOTENCY_KEY_REUSED');
    expect(contractErrors('POST /orders', response.status, response.body)).toEqual([]);
  });

  test('every documented response has a case above', () => {
    expect(Object.keys(cases).sort()).toEqual([...documentedResponses].sort());
  });

  test('the API serves the same document that is committed', async () => {
    const served = await call({ method: 'GET', path: '/docs/json' });
    expect(served.body).toEqual(document);
  });
});
