import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ENV_FILE_PATHS,
  TEST_ENV_FILE_PATHS,
} from '../../config/app.config.js';
import { envFilePathsFor, loadEnvFiles, readEnvFiles } from './env.util.js';

describe('env files', () => {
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

  it('reads values without changing process.env', () => {
    const first = join(dir, '.env.first');
    const second = join(dir, '.env.second');
    writeFileSync(first, 'ENV_UTIL_A=first\n');
    writeFileSync(second, 'ENV_UTIL_A=second\nENV_UTIL_B=second\n');

    const values = readEnvFiles([join(dir, '.env.missing'), first, second]);

    expect(values).toEqual({ ENV_UTIL_A: 'first', ENV_UTIL_B: 'second' });
    expect(process.env.ENV_UTIL_A).toBeUndefined();
  });

  it.each([
    ['test', TEST_ENV_FILE_PATHS],
    ['development', ENV_FILE_PATHS],
    ['production', ENV_FILE_PATHS],
    [undefined, ENV_FILE_PATHS],
  ])('picks the env files for NODE_ENV=%s', (nodeEnv, expected) => {
    expect(envFilePathsFor(nodeEnv)).toBe(expected);
  });
});
