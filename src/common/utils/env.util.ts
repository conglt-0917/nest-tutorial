import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import {
  ENV_FILE_PATHS,
  TEST,
  TEST_ENV_FILE_PATHS,
} from '../../config/app.config.js';

/** The .env files to load for a NODE_ENV: the test files for `test`, the regular ones otherwise. */
export function envFilePathsFor(nodeEnv: string | undefined): string[] {
  return nodeEnv === TEST ? TEST_ENV_FILE_PATHS : ENV_FILE_PATHS;
}

export function readEnvFiles(paths: readonly string[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const envFile of paths) {
    if (!existsSync(envFile)) continue;
    const parsed = parseEnv(readFileSync(envFile, 'utf8'));
    for (const [key, value] of Object.entries(parsed)) {
      if (value !== undefined) values[key] ??= value;
    }
  }
  return values;
}

export function loadEnvFiles(paths: readonly string[]): void {
  for (const [key, value] of Object.entries(readEnvFiles(paths))) {
    process.env[key] ??= value;
  }
}
