import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { envFilePathsFor, loadEnvFiles } from '../common/utils/env.util.js';
import { NODE_ENV_KEY } from '../config/app.config.js';
import { buildDatabaseOptions } from './database.options.js';

loadEnvFiles(envFilePathsFor(process.env[NODE_ENV_KEY]));

export default new DataSource({
  ...buildDatabaseOptions((key) => process.env[key]),
  entities: [join(import.meta.dirname, '../**/*.entity.js')],
  migrations: [join(import.meta.dirname, 'migrations/*.js')],
});
