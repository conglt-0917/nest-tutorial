import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Redis } from 'ioredis';
import { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../../src/app.module.js';
import { REDIS_CLIENT } from '../../src/redis/redis.constants.js';
import { assertTestDatabase, E2E_ENV } from './e2e-env.js';

export interface TestContext {
  app: INestApplication<App>;
  dataSource: DataSource;
  redis: Redis;
}

export async function createTestApp(): Promise<TestContext> {
  const moduleRef = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();
  const app = moduleRef.createNestApplication<INestApplication<App>>();
  await app.init();
  const dataSource = app.get(DataSource);
  assertTestDatabase(dataSource.options.database);
  return { app, dataSource, redis: app.get<Redis>(REDIS_CLIENT) };
}

export async function truncateAll(dataSource: DataSource): Promise<void> {
  assertTestDatabase(dataSource.options.database);
  const tables = dataSource.entityMetadatas
    .map((metadata) => `"${metadata.tableName}"`)
    .join(', ');
  await dataSource.query(`TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE`);
}

export async function flushRedis(redis: Redis): Promise<void> {
  const db = redis.options.db ?? 0;
  if (db === 0 || db !== Number(E2E_ENV.REDIS_DB)) {
    throw new Error(`Refusing to flush Redis database ${db}`);
  }
  await redis.flushdb();
}

export async function resetState(context: TestContext): Promise<void> {
  await Promise.all([
    truncateAll(context.dataSource),
    flushRedis(context.redis),
  ]);
}
