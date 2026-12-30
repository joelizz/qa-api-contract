# qa-api-contract

[![CI](https://github.com/joelizz/qa-api-contract/actions/workflows/ci.yml/badge.svg)](https://github.com/joelizz/qa-api-contract/actions/workflows/ci.yml)

A study project: three ways to test the same HTTP API, each catching what the others miss. A **Postman** collection run by Newman, **schema** checks of real responses against the OpenAPI document, and a consumer-driven contract with **Pact**. The API under test is [qa-lab-app](https://github.com/joelizz/qa-lab-app), a small fictional order shop.

## Run it

Needs Node 24. Clone both repositories side by side, then install and test:

```sh
git clone https://github.com/joelizz/qa-lab-app && git clone https://github.com/joelizz/qa-api-contract && cd qa-api-contract
npm run setup   # dependencies of both repositories
npm test        # starts the API, runs the three parts and stops it
```

Ports 3333 and 8000 must be free. If the app lives elsewhere, set `APP_DIR`.

## What is covered

| Part | Where | Checks |
|---|---|---|
| Postman and Newman | `postman/` | Behaviour of every route: happy path, 400, 401, 404, 409, 422, idempotency, asynchronous status, isolation between customers |
| Schema | `tests/schema/` | One real response for each of the 20 responses documented in `openapi.json`. Extra field, missing field or wrong type fails; tampered responses prove it |
| Pact | `tests/pact/`, `pacts/` | What the web page needs from the API. The consumer is the page's own HTTP client, imported from the app |

## Scripts

| Script | Does |
|---|---|
| `npm test` | everything, against an API it starts by itself |
| `npm run app` | only starts the database and the API, for the scripts below |
| `npm run test:postman` | runs the collection |
| `npm run test:schema` | runs the schema checks |
| `npm run test:pact` | generates the contract and verifies the API against it |
| `npm run typecheck` | `tsc --noEmit` |

Reports are written to `reports/`; open `reports/newman.html` for the Newman one.

To use the collection in Postman, import both files of `postman/`, select the environment and run the **whole** collection: requests depend on the previous ones.

## Notes

- No blind sleeps: the collection queries the order again until it is processed, up to a limit.
- The tests start the API with `PROCESSING_DELAY_MS=3000`, so an order can still be cancelled on a slow machine.
- Demo users are example values, not secrets.
- `npm audit` reports issues in Newman's dependency tree. It only runs this repository's collection against localhost.

Design notes, in Portuguese: [`docs/EXPLICA.md`](docs/EXPLICA.md) and [how I investigate an API contract](docs/como-investigo-um-contrato.md).
