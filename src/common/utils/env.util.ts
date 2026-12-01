import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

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
