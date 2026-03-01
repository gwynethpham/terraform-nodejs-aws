// Must run before AppModule loads: builds DATABASE_URL / REDIS_URL from DB_* / REDIS_* on ECS.
import './config/derive-env';
import { ClassSerializerInterceptor, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import compression from 'compression';
import helmet from 'helmet';

import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/http-exception.filter';
import { LoggingInterceptor } from './common/interceptors/logging.interceptor';
import { TransformInterceptor } from './common/interceptors/transform.interceptor';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const config = app.get(ConfigService);
  const logger = new Logger('Bootstrap');

  const port = Number(config.get('PORT', 3001));
  const isProd = config.get('NODE_ENV') === 'production';
  const corsOrigins = config
    .get<string>('FRONTEND_URL', 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.use(helmet());
  app.use(compression());
  app.enableCors({ origin: corsOrigins, credentials: true });
  app.setGlobalPrefix('api');
  app.enableShutdownHooks();

  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.useGlobalFilters(new AllExceptionsFilter());
  // Interceptors wrap outermost-first, so responses pass through them in reverse:
  // ClassSerializer strips @Exclude() fields, then Transform adds the envelope, then Logging.
  app.useGlobalInterceptors(
    new LoggingInterceptor(),
    new TransformInterceptor(),
    new ClassSerializerInterceptor(app.get(Reflector)),
  );

  const swaggerEnabled = config.get('SWAGGER_ENABLED', isProd ? 'false' : 'true') === 'true';
  if (swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('terraform-nodejs-aws API')
        .setDescription('Backend API for terraform-nodejs-aws')
        .setVersion('1.0.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/docs-json' });
  }

  await app.listen(port, '0.0.0.0');
  logger.log(`API running on http://localhost:${port}/api`);
  if (swaggerEnabled) logger.log(`Swagger docs: http://localhost:${port}/api/docs`);
}

void bootstrap();
