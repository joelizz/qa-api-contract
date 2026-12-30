// Pact merges into an existing file, so an interaction removed from the tests would stay in it.
import { rmSync } from 'node:fs';

rmSync(new URL('../pacts', import.meta.url), { recursive: true, force: true });
