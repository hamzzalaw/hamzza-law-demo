import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, RequestMeta } from './types';

export interface AuditEntry {
  action: string;
  entityType: string;
  entityId: string;
  before?: unknown;
  after?: unknown;
}

type Tx = Prisma.TransactionClient | PrismaService;

/**
 * Every critical write goes through here, inside the same transaction as the
 * change itself, so an audit row can never be lost while the change lands.
 */
@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  async log(tx: Tx, user: AuthUser, meta: RequestMeta | undefined, entry: AuditEntry) {
    const toJson = (v: unknown) => (v === undefined ? Prisma.JsonNull : (JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue));
    await tx.auditLog.create({
      data: {
        firmId: user.firmId,
        actorId: user.id,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        before: toJson(entry.before),
        after: toJson(entry.after),
        ip: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
      },
    });
  }
}
