import { resolve } from 'node:path';
import { MatchersV3, PactV3 } from '@pact-foundation/pact';
import { api } from '@web/api';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { demo } from '../api-client.ts';

const { eachLike, fromProviderState, integer, regex, reify, string } = MatchersV3;

const pact = new PactV3({
  consumer: 'qa-lab-web',
  provider: 'qa-lab-api',
  dir: resolve('pacts'),
});

/**
 * Runs the test with the client talking to the Pact mock server. The client calls `/api/...` on
 * its own origin and Vite forwards it without the prefix; this stub does the same.
 */
function withMockServer(run: () => Promise<void>) {
  return pact.executeTest(async (mockServer) => {
    const realFetch = fetch;
    vi.stubGlobal('fetch', (path: string, init: RequestInit) =>
      realFetch(mockServer.url + path.replace(/^\/api/, ''), init),
    );
    await run();
  });
}
afterEach(() => {
  vi.unstubAllGlobals();
});

// The value on the right is used here, with the mock server. When the provider is verified, the
// expression on the left is replaced by what the state handler returns.
const authorization = fromProviderState('Bearer ${token}', 'Bearer example-token');
const cancelPath = fromProviderState('/orders/${orderId}/cancel', '/orders/o-1/cancel');

// Only the fields the page reads (see `Order` and `Product` in the client), matched by type.
const order = {
  orderId: string('o-1'),
  status: regex('PROCESSING|CONFIRMED|REJECTED|CANCELLED', 'CONFIRMED'),
  items: eachLike({
    productId: string('p-1'),
    name: string('Mechanical Keyboard'),
    quantity: integer(1),
  }),
  totalCents: integer(8990),
};
const product = {
  id: string('p-1'),
  name: string('Mechanical Keyboard'),
  priceCents: integer(8990),
};
const newItems = [{ productId: 'p-1', quantity: 1 }];

describe('sign in', () => {
  test('valid credentials return a token', async () => {
    pact.addInteraction({
      states: [{ description: 'the demo user exists' }],
      uponReceiving: 'a login with valid credentials',
      withRequest: { method: 'POST', path: '/auth/login', body: demo },
      willRespondWith: { status: 200, body: { token: string('example-token') } },
    });
    await withMockServer(async () => {
      expect(await api.login(demo.email, demo.password)).toEqual({ token: 'example-token' });
    });
  });

  test('a wrong password becomes an ApiError with the message to show', async () => {
    pact.addInteraction({
      states: [{ description: 'the demo user exists' }],
      uponReceiving: 'a login with a wrong password',
      withRequest: {
        method: 'POST',
        path: '/auth/login',
        body: { email: demo.email, password: 'wrong' },
      },
      willRespondWith: { status: 401, body: { message: string('Invalid email or password') } },
    });
    await withMockServer(async () => {
      await expect(api.login(demo.email, 'wrong')).rejects.toMatchObject({
        status: 401,
        message: 'Invalid email or password',
      });
    });
  });
});

test('list products', async () => {
  pact.addInteraction({
    uponReceiving: 'a request for the products',
    withRequest: { method: 'GET', path: '/products' },
    willRespondWith: { status: 200, body: eachLike(product) },
  });
  await withMockServer(async () => {
    expect(await api.products()).toEqual([reify(product)]);
  });
});

describe('orders', () => {
  test('list orders', async () => {
    pact.addInteraction({
      states: [{ description: 'a signed-in customer with an order' }],
      uponReceiving: 'a request for the orders of the customer',
      withRequest: { method: 'GET', path: '/orders', headers: { Authorization: authorization } },
      willRespondWith: { status: 200, body: eachLike(order) },
    });
    await withMockServer(async () => {
      expect(await api.orders('example-token')).toEqual([reify(order)]);
    });
  });

  test('an invalid token becomes a 401, which signs the user out', async () => {
    pact.addInteraction({
      uponReceiving: 'a request for the orders with an invalid token',
      withRequest: {
        method: 'GET',
        path: '/orders',
        headers: { Authorization: 'Bearer invalid-token' },
      },
      willRespondWith: { status: 401, body: { message: string('Missing or invalid token') } },
    });
    await withMockServer(async () => {
      await expect(api.orders('invalid-token')).rejects.toMatchObject({ status: 401 });
    });
  });

  test('create an order', async () => {
    const created = { ...order, status: 'PROCESSING' };
    pact.addInteraction({
      states: [{ description: 'a signed-in customer' }],
      uponReceiving: 'a new order',
      withRequest: {
        method: 'POST',
        path: '/orders',
        headers: {
          Authorization: authorization,
          'Idempotency-Key': fromProviderState('${idempotencyKey}', 'example-key'),
        },
        body: { items: newItems },
      },
      willRespondWith: { status: 201, body: created },
    });
    await withMockServer(async () => {
      expect(await api.createOrder('example-token', newItems, 'example-key')).toEqual(
        reify(created),
      );
    });
  });

  test('cancel an order that is still PROCESSING', async () => {
    const cancelled = { ...order, status: 'CANCELLED' };
    pact.addInteraction({
      states: [{ description: 'a signed-in customer with a PROCESSING order' }],
      uponReceiving: 'a cancellation of a PROCESSING order',
      withRequest: { method: 'POST', path: cancelPath, headers: { Authorization: authorization } },
      willRespondWith: { status: 200, body: cancelled },
    });
    await withMockServer(async () => {
      expect(await api.cancelOrder('example-token', 'o-1')).toEqual(reify(cancelled));
    });
  });

  test('cancelling a finished order becomes an ApiError with the message to show', async () => {
    const message = 'Only PROCESSING orders can be cancelled';
    pact.addInteraction({
      states: [{ description: 'a signed-in customer with a CANCELLED order' }],
      uponReceiving: 'a cancellation of an order that is not PROCESSING',
      withRequest: { method: 'POST', path: cancelPath, headers: { Authorization: authorization } },
      willRespondWith: { status: 409, body: { message: string(message) } },
    });
    await withMockServer(async () => {
      await expect(api.cancelOrder('example-token', 'o-1')).rejects.toMatchObject({
        status: 409,
        message,
      });
    });
  });
});
