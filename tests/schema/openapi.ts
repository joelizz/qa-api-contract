import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Ajv } from 'ajv';
import addFormats from 'ajv-formats';
import { appDir } from '../../scripts/app-dir.mjs';

type Schema = Record<string, unknown>;
interface Operation {
  responses: Record<string, { content: { 'application/json': { schema: Schema } } }>;
}

export const document: { paths: Record<string, Record<string, Operation>> } = JSON.parse(
  readFileSync(resolve(appDir, 'openapi.json'), 'utf8'),
);

// allErrors: report every problem of a response at once, not only the first one.
const ajv = new Ajv({ allErrors: true });
addFormats.default(ajv);

/**
 * JSON Schema accepts unknown properties by default, so an extra field would go unnoticed.
 * This copy of the schema forbids them in every object, at any depth.
 */
function closeObjects(schema: Schema): Schema {
  const closed = { ...schema };
  if (schema.properties) {
    closed.additionalProperties = false;
    closed.properties = Object.fromEntries(
      Object.entries(schema.properties).map(([name, value]) => [name, closeObjects(value)]),
    );
  }
  if (schema.items) closed.items = closeObjects(schema.items as Schema);
  return closed;
}

/** Every documented response, written as `POST /orders 201`. */
export const documentedResponses = Object.entries(document.paths).flatMap(([path, operations]) =>
  Object.entries(operations).flatMap(([method, { responses }]) =>
    Object.keys(responses).map((status) => `${method.toUpperCase()} ${path} ${status}`),
  ),
);

/** Returns the differences between a response and the document; an empty list means it conforms. */
export function contractErrors(operation: string, status: number, body: unknown): string[] {
  const [method = '', path = ''] = operation.split(' ');
  const response = document.paths[path]?.[method.toLowerCase()]?.responses[status];
  if (!response) return [`${operation} ${status} is not documented`];

  const validate = ajv.compile(closeObjects(response.content['application/json'].schema));
  if (validate(body)) return [];
  return validate.errors!.map(({ instancePath, message, params }) => {
    const extra = params.additionalProperty ? `: ${params.additionalProperty}` : '';
    return `${instancePath || '/'} ${message}${extra}`;
  });
}
