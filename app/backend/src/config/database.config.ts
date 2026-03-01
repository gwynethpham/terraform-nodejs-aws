import { TypeOrmModuleAsyncOptions } from '@nestjs/typeorm';
import { dataSourceOptions } from '../database/data-source';

export const databaseConfig: TypeOrmModuleAsyncOptions = {
  useFactory: () => ({
    ...dataSourceOptions,
    // Entities are registered per module via TypeOrmModule.forFeature().
    entities: undefined,
    autoLoadEntities: true,
    // Apply pending migrations on boot so containers come up with the right schema.
    migrationsRun: true,
  }),
};
