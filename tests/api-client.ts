// Example values from the README of qa-lab-app, not secrets.
export const API_URL = 'http://localhost:3333';
export const demo = { email: 'demo@qalab.dev', password: 'demo123' };

export interface ApiRequest {
  method: 'GET' | 'POST';
  path: string;
  token?: string;
  body?: unknown;
  headers?: Record<string, string>;
}

/** Sends one request and returns status and body as they came, errors included. */
export async function call({ method, path, token, body, headers }: ApiRequest) {
  const response = await fetch(API_URL + path, {
    method,
    headers: {
      ...(body !== undefined && { 'Content-Type': 'application/json' }),
      ...(token && { Authorization: `Bearer ${token}` }),
      ...headers,
    },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  return { status: response.status, body: await response.json() };
}

export async function login(): Promise<string> {
  return (await call({ method: 'POST', path: '/auth/login', body: demo })).body.token;
}

/** Creates an order that is still PROCESSING and returns its id. */
export async function newOrder(token: string): Promise<string> {
  const body = { items: [{ productId: 'p-1', quantity: 1 }] };
  const response = await call({ method: 'POST', path: '/orders', token, body });
  if (response.status !== 201) throw new Error(`Could not create an order: ${response.status}`);
  return response.body.orderId;
}

export async function cancelledOrder(token: string): Promise<string> {
  const orderId = await newOrder(token);
  const response = await call({ method: 'POST', path: `/orders/${orderId}/cancel`, token });
  if (response.status !== 200) throw new Error(`Could not cancel ${orderId}: ${response.status}`);
  return orderId;
}
