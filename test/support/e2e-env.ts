import { existsSync } from 'node:fs';
import { readEnvFiles } from '../../src/common/utils/env.util.js';
import {
  NODE_ENV_KEY,
  TEST,
  TEST_ENV_FILE_PATHS,
} from '../../src/config/app.config.js';

export const E2E_DB_NAME_PATTERN = /^[a-z0-9_]+_test$/;

const fileEnv = readEnvFiles(TEST_ENV_FILE_PATHS);

export const E2E_ENV: Record<string, string> = {
  ...fileEnv,
  ...Object.fromEntries(
    Object.keys(fileEnv).flatMap((key) => {
      const value = process.env[key];
      return value === undefined ? [] : [[key, value]];
    }),
  ),
  [NODE_ENV_KEY]: TEST,
};

export function assertTestEnvFile(): void {
  if (!TEST_ENV_FILE_PATHS.some((path) => existsSync(path))) {
    throw new Error(
      `No ${TEST_ENV_FILE_PATHS.join(' or ')} found: copy .env.test.example to .env.test before running e2e tests`,
    );
  }
}

export function assertTestDatabase(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !E2E_DB_NAME_PATTERN.test(name)) {
    throw new Error(
      `Refusing to touch database "${String(name)}": e2e databases must match ${E2E_DB_NAME_PATTERN}`,
    );
  }
}

export function assertTestRedisDb(db: unknown): void {
  const index = Number(db);
  if (!Number.isInteger(index) || index <= 0) {
    throw new Error(
      `Refusing to use Redis database "${String(db)}": set REDIS_DB to a non-zero index in .env.test`,
    );
  }
}
