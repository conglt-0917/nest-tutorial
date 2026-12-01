import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadEnvFiles } from './env.util.js';

describe('loadEnvFiles', () => {
  let dir: string;
  const keys = ['ENV_UTIL_A', 'ENV_UTIL_B', 'ENV_UTIL_C'];

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'env-util-'));
    for (const key of keys) delete process.env[key];
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    for (const key of keys) delete process.env[key];
  });

  it('lets earlier files and existing variables win, skipping missing files', () => {
    const first = join(dir, '.env.first');
    const second = join(dir, '.env.second');
    writeFileSync(first, 'ENV_UTIL_A=first\n');
    writeFileSync(
      second,
      'ENV_UTIL_A=second\nENV_UTIL_B=second\nENV_UTIL_C=file\n',
    );
    process.env.ENV_UTIL_C = 'process';

    loadEnvFiles([join(dir, '.env.missing'), first, second]);

    expect(process.env.ENV_UTIL_A).toBe('first');
    expect(process.env.ENV_UTIL_B).toBe('second');
    expect(process.env.ENV_UTIL_C).toBe('process');
  });
});
