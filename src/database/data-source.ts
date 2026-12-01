import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { loadEnvFiles } from '../common/utils/env.util.js';
import { ENV_FILE_PATHS } from '../config/app.config.js';
import { buildDatabaseOptions } from './database.options.js';

loadEnvFiles(ENV_FILE_PATHS);

export default new DataSource({
  ...buildDatabaseOptions((key) => process.env[key]),
  entities: [join(import.meta.dirname, '../**/*.entity.js')],
  migrations: [join(import.meta.dirname, 'migrations/*.js')],
});
