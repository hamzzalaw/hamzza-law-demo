import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

/**
 * بوابة الموكل: رابط بتوكن، قراءة فقط، وبيشوف بس قضاياه والجلسات
 * والمستندات اللي المكتب علّمها «ظاهرة للموكل».
 */
@Injectable()
export class PortalService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  /** إنشاء/تجديد دعوة لموكل (من شاشة الموكل). */
  async invite(user: AuthUser, clientId: string, meta: RequestMeta) {
    const client = await this.prisma.client.findFirst({ where: { id: clientId, firmId: user.firmId, deletedAt: null } });
    if (!client) throw new NotFoundException('الموكل مش موجود');

    const token = randomBytes(24).toString('base64url');
    const expiresAt = new Date(Date.now() + 30 * 86400000);
    const invite = await this.prisma.portalInvite.create({
      data: { firmId: user.firmId, clientId, token, expiresAt, createdById: user.id },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'portal.invite_created',
      entityType: 'PortalInvite',
      entityId: invite.id,
      after: { clientId, expiresAt },
    });
    return { id: invite.id, token, expiresAt, path: `/portal/${token}` };
  }

  async invites(user: AuthUser, clientId: string) {
    return this.prisma.portalInvite.findMany({
      where: { firmId: user.firmId, clientId },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { id: true, token: true, expiresAt: true, revokedAt: true, useCount: true, lastUsedAt: true, createdAt: true },
    });
  }

  async revoke(user: AuthUser, inviteId: string, meta: RequestMeta) {
    const invite = await this.prisma.portalInvite.findFirst({ where: { id: inviteId, firmId: user.firmId } });
    if (!invite) throw new NotFoundException('الدعوة مش موجودة');
    await this.prisma.portalInvite.update({ where: { id: inviteId }, data: { revokedAt: new Date() } });
    await this.audit.log(this.prisma, user, meta, { action: 'portal.invite_revoked', entityType: 'PortalInvite', entityId: inviteId });
    return { ok: true };
  }

  private async resolve(token: string) {
    const invite = await this.prisma.portalInvite.findUnique({ where: { token }, include: { client: true, firm: true } });
    if (!invite) throw new NotFoundException('الرابط غير صحيح');
    if (invite.revokedAt) throw new BadRequestException('الرابط ده اتقفل');
    if (invite.expiresAt.getTime() < Date.now()) throw new BadRequestException('انتهت صلاحية الرابط');
    await this.prisma.portalInvite.update({
      where: { id: invite.id },
      data: { lastUsedAt: new Date(), useCount: { increment: 1 } },
    });
    return invite;
  }

  /** بيانات البوابة: الموكل وقضاياه وجلساته ومستنداته المسموح بها. */
  async view(token: string) {
    const invite = await this.resolve(token);
    const cases = await this.prisma.case.findMany({
      where: {
        firmId: invite.firmId,
        deletedAt: null,
        parties: { some: { clientId: invite.clientId } },
      },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      include: {
        category: { select: { nameAr: true } },
        sessions: {
          orderBy: { calendarEvent: { startsAt: 'desc' } },
          take: 5,
          include: { calendarEvent: { select: { startsAt: true, location: true } } },
        },
        documents: {
          where: { visibleToClient: true, deletedAt: null },
          orderBy: { uploadedAt: 'desc' },
          select: { id: true, title: true, fileName: true, uploadedAt: true, mimeType: true, byteSize: true },
        },
      },
    });

    return {
      client: { fullName: invite.client.fullName },
      firm: { nameAr: invite.firm.nameAr, phone: (invite.firm as any).phone ?? null },
      expiresAt: invite.expiresAt,
      cases: cases.map((c) => ({
        id: c.id,
        number: `${c.caseNumber}/${c.caseYear}`,
        subject: c.subject,
        status: c.status,
        category: c.category?.nameAr ?? null,
        nextSession: c.sessions[0]?.calendarEvent
          ? { startsAt: c.sessions[0].calendarEvent.startsAt, location: c.sessions[0].calendarEvent.location }
          : null,
        documents: c.documents,
      })),
    };
  }

  /** تحميل مستند من البوابة: لازم يكون ظاهر للموكل وتابع لقضية من قضاياه. */
  async document(token: string, documentId: string) {
    const invite = await this.resolve(token);
    const doc = await this.prisma.document.findFirst({
      where: {
        id: documentId,
        firmId: invite.firmId,
        visibleToClient: true,
        deletedAt: null,
        case: { parties: { some: { clientId: invite.clientId } } },
      },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!doc) throw new NotFoundException('المستند غير متاح');
    const version = doc.versions[0];
    return {
      id: doc.id,
      title: doc.title,
      fileName: version?.fileName ?? doc.fileName,
      mimeType: version?.mimeType ?? doc.mimeType,
      storageKey: version?.storageKey ?? doc.storageKey,
    };
  }
}
