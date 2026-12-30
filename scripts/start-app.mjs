// Starts the database and the API. The web page is not needed here, so it is not built.
import { spawn } from 'node:child_process';
import { appDir } from './app-dir.mjs';

const app = spawn('npx concurrently --kill-others -n db,api "npm:db" "npm:api"', {
  cwd: appDir,
  // A longer delay than the default: an order must still be PROCESSING when a test cancels it.
  env: { ...process.env, PROCESSING_DELAY_MS: process.env.PROCESSING_DELAY_MS ?? '3000' },
  stdio: 'inherit',
  shell: true,
});
app.on('exit', (code) => process.exit(code ?? 1));
