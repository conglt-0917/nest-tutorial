import { readEnvFiles } from '../../src/common/utils/env.util.js';
import { ENV_FILE_PATHS } from '../../src/config/app.config.js';

export const E2E_DB_NAME_PATTERN = /^[a-z0-9_]+_test$/;
export const E2E_DB_NAME_KEY = 'E2E_DB_NAME';
export const E2E_REDIS_DB_KEY = 'E2E_REDIS_DB';
export const DEFAULT_E2E_DB_NAME = 'nest_tutorial_test';
export const DEFAULT_E2E_REDIS_DB = '1';

const fileEnv = readEnvFiles(ENV_FILE_PATHS);
const read = (key: string): string | undefined =>
  process.env[key] || fileEnv[key] || undefined;

export const E2E_ENV = {
  NODE_ENV: 'test',
  DB_NAME: read(E2E_DB_NAME_KEY) ?? DEFAULT_E2E_DB_NAME,
  REDIS_DB: read(E2E_REDIS_DB_KEY) ?? DEFAULT_E2E_REDIS_DB,
  AUTH_THROTTLE_LIMIT: '10000',
  UPLOAD_DIR: '.tmp/e2e-uploads',
};

export function assertTestDatabase(name: unknown): asserts name is string {
  if (typeof name !== 'string' || !E2E_DB_NAME_PATTERN.test(name)) {
    throw new Error(
      `Refusing to touch database "${String(name)}": e2e databases must match ${E2E_DB_NAME_PATTERN}`,
    );
  }
}
