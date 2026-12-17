import { Controller, Get } from '@nestjs/common';
import { Public } from '../common/decorators';
import { PrismaService } from '../prisma/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private prisma: PrismaService) {}

  /** فحص صحة للنشر والمراقبة: السيرفر شغال والداتابيز بترد. */
  @Public()
  @Get()
  async check() {
    const started = Date.now();
    let db = 'down';
    let users = 0;
    try {
      users = await this.prisma.user.count();
      db = 'up';
    } catch {
      db = 'down';
    }
    return {
      ok: db === 'up',
      service: 'hamzza-demo-api',
      db,
      users,
      latencyMs: Date.now() - started,
      time: new Date().toISOString(),
    };
  }
}
