import 'reflect-metadata';
import 'dotenv/config';
import '../config/derive-env';
import { join } from 'node:path';
import { DataSource, DataSourceOptions } from 'typeorm';

/**
 * Single source of truth for the database connection.
 * Used by the Nest app (TypeOrmModule), the TypeORM CLI (migrations) and the seed script.
 * Globs resolve to .ts under ts-node and to .js in the compiled dist/ build.
 */
export const dataSourceOptions: DataSourceOptions = {
  type: 'postgres',
  url: process.env.DATABASE_URL,
  // RDS PostgreSQL enforces TLS (rds.force_ssl). The server certificate is not verified
  // because the RDS CA bundle is not shipped in the image.
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
  entities: [join(__dirname, '..', '**', '*.entity.{ts,js}')],
  migrations: [join(__dirname, 'migrations', '*.{ts,js}')],
  synchronize: process.env.DB_SYNCHRONIZE === 'true',
  logging: process.env.NODE_ENV === 'development' ? ['error', 'warn', 'migration'] : ['error'],
};

export default new DataSource(dataSourceOptions);
