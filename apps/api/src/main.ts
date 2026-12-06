import 'dotenv/config';
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');

  app.use(helmet());
  const defaultOrigins = process.env.VERCEL_URL
    ? [`https://${process.env.VERCEL_URL}`]
    : ['http://localhost:3000'];
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(',') || defaultOrigins,
    credentials: true,
  });
  app.setGlobalPrefix('api');

  const port = Number(process.env.PORT || 4000);
  await app.listen(port);
  logger.log(`Jobin API listening on http://localhost:${port}/api`);
}

bootstrap();
