import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

/** Copies keys from the given .env files into process.env; earlier files and existing variables win. */
export function loadEnvFiles(paths: readonly string[]): void {
  for (const envFile of paths) {
    if (!existsSync(envFile)) continue;
    const parsed = parseEnv(readFileSync(envFile, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      process.env[key] ??= value;
    }
  }
}
