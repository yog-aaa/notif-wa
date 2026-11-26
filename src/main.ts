import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'node:path';
import { AppModule } from './app.module';

const config = require('./config');
const { db } = require('./db');
const whatsapp = require('./whatsapp');
const { startWorker } = require('./worker');

/** The API starts only when MySQL is reachable and the single worker lock is held. */
async function bootstrap() {
  await db.query('SELECT 1');
  await startWorker();
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { cors: false });
  app.useBodyParser('json', { limit: '256kb' });
  app.useStaticAssets(join(process.cwd(), 'public'));
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.use((req: any, res: any, next: () => void) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; base-uri 'none'; frame-ancestors 'none'");
    const origin = req.get('origin');
    if (!['GET', 'HEAD'].includes(req.method) && origin && origin !== config.publicOrigin) return res.status(403).json({ success: false, message: 'Origin tidak diizinkan' });
    next();
  });
  whatsapp.start();
  await app.listen(config.port, config.host);
  console.log(`Panel WhatsApp berjalan di ${config.host}:${config.port}`);
}

if (require.main === module) bootstrap().catch((error: Error) => { console.error(error); process.exit(1); });
export { bootstrap };
