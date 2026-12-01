export const E2E_DB_NAME_PATTERN = /^[a-z0-9_]+_test$/;

export const E2E_ENV = {
  NODE_ENV: 'test',
  DB_NAME: process.env.E2E_DB_NAME ?? 'nest_tutorial_test',
  REDIS_DB: process.env.E2E_REDIS_DB ?? '1',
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
