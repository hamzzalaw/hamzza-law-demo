import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { json } from 'express';
import { AppModule } from './app.module';
import { NotificationsService } from './notifications/notifications.service';
import { PrismaService } from './prisma/prisma.service';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { logger: ['error', 'warn', 'log'] });
  app.setGlobalPrefix('api');
  app.use(json({ limit: '2mb' }));
  // CORS: في التطوير مفتوح، وفي التشغيل بيتحدد من CORS_ORIGINS (قائمة مفصولة بفواصل).
  // التطبيق الأندرويد (TWA) بيفتح نفس الدومين، فمش محتاج أصل تاني — بس لو اتغيّر الشكل ده يبقى المفتاح موجود.
  const corsOrigins = (process.env.CORS_ORIGINS ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  app.enableCors({ origin: corsOrigins.length > 0 ? corsOrigins : true, credentials: true });
  const port = Number(process.env.PORT ?? 4000);
  await app.listen(port);
  // eslint-disable-next-line no-console
  console.log(`HAMZZA LAW API ready on http://localhost:${port}/api`);

  // Reminder worker (in-process for now; moves to BullMQ + Redis when the queue lands).
  if (process.env.REMINDER_WORKER !== 'off') {
    const notifications = app.get(NotificationsService);
    const prisma = app.get(PrismaService);
    const every = Number(process.env.REMINDER_INTERVAL_MS ?? 5 * 60 * 1000);
    setInterval(async () => {
      try {
        const firms = await prisma.firm.findMany({ select: { id: true } });
        for (const f of firms) await notifications.runReminders(f.id);
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('reminder worker failed', e);
      }
    }, every).unref?.();
  }
}

bootstrap();
