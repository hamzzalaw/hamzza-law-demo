import { Controller, Get, Query } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CurrentUser, Permissions } from '../common/decorators';
import { AuthUser } from '../common/types';

@Controller('audit')
export class AuditController {
  constructor(private prisma: PrismaService) {}

  @Get()
  @Permissions('audit:read')
  async list(@CurrentUser() user: AuthUser, @Query() query: any) {
    const where: any = { firmId: user.firmId };
    if (query?.entityType) where.entityType = String(query.entityType);
    if (query?.entityId) where.entityId = String(query.entityId);
    if (query?.action) where.action = { contains: String(query.action) };
    const rows = await this.prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: Math.min(500, Number(query?.limit ?? 100)),
      include: { actor: { select: { fullNameAr: true, email: true } } },
    });
    return rows.map((r) => ({
      id: r.id,
      at: r.createdAt,
      actor: r.actor?.fullNameAr ?? 'النظام',
      action: r.action,
      entityType: r.entityType,
      entityId: r.entityId,
      before: r.before,
      after: r.after,
      ip: r.ip,
    }));
  }
}
