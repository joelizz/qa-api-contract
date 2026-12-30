import { randomUUID } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import { Verifier } from '@pact-foundation/pact';
import { test } from 'vitest';
import { API_URL, cancelledOrder, login, newOrder } from '../api-client.ts';

// Replays every request of the contract against the running API and compares the answers.
test('the API honours the contract of the web page', async () => {
  await new Verifier({
    provider: 'qa-lab-api',
    providerBaseUrl: API_URL,
    pactUrls: [resolve('pacts/qa-lab-web-qa-lab-api.json')],
    logLevel: 'warn',
    // The verifier's proxy sends a POST without body as `Transfer-Encoding: chunked`, and Fastify
    // refuses a body of unknown type. A browser sends `Content-Length: 0`; this does the same.
    requestFilter: (request: IncomingMessage, _response: unknown, next: () => void) => {
      if (request.method === 'POST' && !request.headers['content-type']) {
        delete request.headers['transfer-encoding'];
        request.headers['content-length'] = '0';
      }
      next();
    },
    // Each handler prepares the data of a state through the API itself. What it returns fills the
    // `fromProviderState` expressions of the contract: a real token, a real order id.
    stateHandlers: {
      'the demo user exists': async () => {}, // Fixed user of the app, nothing to prepare.
      'a signed-in customer': async () => ({
        token: await login(),
        idempotencyKey: randomUUID(), // A repeated key would answer 200 instead of 201.
      }),
      'a signed-in customer with an order': async () => {
        const token = await login();
        await newOrder(token);
        return { token };
      },
      'a signed-in customer with a PROCESSING order': async () => {
        const token = await login();
        return { token, orderId: await newOrder(token) };
      },
      'a signed-in customer with a CANCELLED order': async () => {
        const token = await login();
        return { token, orderId: await cancelledOrder(token) };
      },
    },
  }).verifyProvider();
});
