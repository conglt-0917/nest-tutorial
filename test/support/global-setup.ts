import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DataSource, type MigrationInterface } from 'typeorm';
import { loadEnvFiles } from '../../src/common/utils/env.util.js';
import { ENV_FILE_PATHS } from '../../src/config/app.config.js';
import { buildDatabaseOptions } from '../../src/database/database.options.js';
import { assertTestDatabase, E2E_ENV } from './e2e-env.js';

const MAINTENANCE_DATABASE = 'postgres';
const MIGRATIONS_DIR = join(
  import.meta.dirname,
  '../../src/database/migrations',
);

type MigrationClass = new () => MigrationInterface;

async function loadMigrations(): Promise<MigrationClass[]> {
  const files = readdirSync(MIGRATIONS_DIR)
    .filter((file) => file.endsWith('.ts'))
    .sort();
  const modules = await Promise.all(
    files.map(
      (file) =>
        import(pathToFileURL(join(MIGRATIONS_DIR, file)).href) as Promise<
          Record<string, unknown>
        >,
    ),
  );
  return modules.flatMap((module) =>
    Object.values(module).filter(
      (value): value is MigrationClass => typeof value === 'function',
    ),
  );
}

async function ensureDatabase(name: string): Promise<void> {
  const admin = new DataSource({
    ...buildDatabaseOptions((key) => process.env[key]),
    database: MAINTENANCE_DATABASE,
  });
  await admin.initialize();
  try {
    const rows: unknown[] = await admin.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      [name],
    );
    if (rows.length === 0) await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.destroy();
  }
}

async function migrate(): Promise<void> {
  const dataSource = new DataSource({
    ...buildDatabaseOptions((key) => process.env[key]),
    migrations: await loadMigrations(),
  });
  await dataSource.initialize();
  try {
    await dataSource.runMigrations({ transaction: 'each' });
  } finally {
    await dataSource.destroy();
  }
}

export default async function setup(): Promise<void> {
  Object.assign(process.env, E2E_ENV);
  loadEnvFiles(ENV_FILE_PATHS);
  assertTestDatabase(process.env.DB_NAME);
  await ensureDatabase(process.env.DB_NAME);
  await migrate();
}
