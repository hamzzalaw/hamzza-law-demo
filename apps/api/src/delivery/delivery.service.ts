import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

/**
 * طبقة إرسال قابلة للتوصيل:
 * - EMAIL: SMTP (nodemailer) بإعدادات المكتب.
 * - SMS / WHATSAPP: أي مزود HTTP عبر قالب رابط (مفيش مزود مثبّت في الكود).
 * القناة لو مش مضبوطة أو متوقفة، الرسالة بتتسجل SKIPPED وبيفضل الإشعار داخل النظام.
 */
const CHANNELS = ['EMAIL', 'SMS', 'WHATSAPP'] as const;

@Injectable()
export class DeliveryService {
  private logger = new Logger('Delivery');
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async channels(user: AuthUser) {
    const rows = await this.prisma.notificationChannel.findMany({ where: { firmId: user.firmId } });
    return CHANNELS.map((channel) => {
      const row = rows.find((r) => r.channel === channel);
      const cfg: any = row?.config ?? {};
      return {
        channel,
        enabled: !!row?.enabled,
        configured: channel === 'EMAIL' ? !!cfg.host && !!cfg.from : !!cfg.url,
        hasSecret: channel === 'EMAIL' ? !!cfg.pass : !!(cfg.headers && Object.keys(cfg.headers).length),
        host: cfg.host ?? null,
        from: cfg.from ?? null,
        url: cfg.url ?? null,
        sender: cfg.sender ?? null,
      };
    });
  }

  async saveChannel(user: AuthUser, channel: string, body: any, meta: RequestMeta) {
    const ch = String(channel ?? '').toUpperCase();
    if (!CHANNELS.includes(ch as any)) throw new BadRequestException('قناة غير معروفة');
    const enabled = body?.enabled === true;

    let config: any = {};
    if (ch === 'EMAIL') {
      config = {
        host: body?.host ? String(body.host) : undefined,
        port: body?.port ? Number(body.port) : 587,
        secure: body?.secure === true,
        user: body?.user ? String(body.user) : undefined,
        pass: body?.pass ? String(body.pass) : undefined,
        from: body?.from ? String(body.from) : undefined,
      };
    } else {
      config = {
        url: body?.url ? String(body.url) : undefined,
        method: body?.method ? String(body.method).toUpperCase() : 'POST',
        headers: body?.headers ?? {},
        bodyTemplate: body?.bodyTemplate ? String(body.bodyTemplate) : undefined,
        sender: body?.sender ? String(body.sender) : undefined,
      };
    }

    // لو المستخدم مبعتش الباسورد، بنحتفظ بالقديم بدل ما نمسحه
    const existing = await this.prisma.notificationChannel.findUnique({
      where: { firmId_channel: { firmId: user.firmId, channel: ch } },
    });
    if (existing?.config && ch === 'EMAIL' && !config.pass) config.pass = (existing.config as any).pass;

    const saved = await this.prisma.notificationChannel.upsert({
      where: { firmId_channel: { firmId: user.firmId, channel: ch } },
      create: { firmId: user.firmId, channel: ch, enabled, config },
      update: { enabled, config },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'notifications.channel_saved',
      entityType: 'NotificationChannel',
      entityId: saved.id,
      after: { channel: ch, enabled, configured: ch === 'EMAIL' ? !!config.host : !!config.url },
    });
    return { ok: true, channel: ch, enabled };
  }

  /** تسجيل محاولة إرسال وتنفيذها. */
  async send(firmId: string, input: { channel: string; to: string; subject?: string; body: string; refType?: string; refId?: string }) {
    const channel = String(input.channel).toUpperCase();
    const row = await this.prisma.notificationDelivery.create({
      data: {
        firmId,
        channel,
        toAddress: input.to,
        subject: input.subject ?? null,
        body: input.body,
        status: 'QUEUED',
        refType: input.refType ?? null,
        refId: input.refId ?? null,
      },
    });
    const setting = await this.prisma.notificationChannel.findUnique({ where: { firmId_channel: { firmId, channel } } });
    if (!setting || !setting.enabled) {
      return this.prisma.notificationDelivery.update({
        where: { id: row.id },
        data: { status: 'SKIPPED', error: 'القناة مش مفعّلة في إعدادات المكتب' },
      });
    }
    const cfg: any = setting.config ?? {};
    try {
      if (channel === 'EMAIL') {
        if (!cfg.host || !cfg.from) throw new Error('إعدادات SMTP ناقصة');
        const nodemailer = await import('nodemailer');
        const transport = nodemailer.createTransport({
          host: cfg.host,
          port: Number(cfg.port ?? 587),
          secure: cfg.secure === true,
          auth: cfg.user ? { user: cfg.user, pass: cfg.pass ?? '' } : undefined,
        });
        await transport.sendMail({ from: cfg.from, to: input.to, subject: input.subject ?? 'HAMZZA LAW', text: input.body });
        return this.prisma.notificationDelivery.update({
          where: { id: row.id },
          data: { status: 'SENT', sentAt: new Date(), provider: 'smtp' },
        });
      }
      if (!cfg.url) throw new Error('رابط المزوّد غير مضبوط');
      const template = String(cfg.bodyTemplate ?? '{"to":"{{to}}","message":"{{body}}"}');
      const payload = template
        .replaceAll('{{to}}', escapeJson(input.to))
        .replaceAll('{{body}}', escapeJson(input.body))
        .replaceAll('{{subject}}', escapeJson(input.subject ?? ''));
      const res = await fetch(cfg.url, {
        method: cfg.method ?? 'POST',
        headers: { 'content-type': 'application/json', ...(cfg.headers ?? {}) },
        body: payload,
      });
      if (!res.ok) throw new Error(`المزوّد رجّع ${res.status}`);
      return this.prisma.notificationDelivery.update({
        where: { id: row.id },
        data: { status: 'SENT', sentAt: new Date(), provider: cfg.url },
      });
    } catch (e: any) {
      this.logger.warn(`delivery failed: ${e?.message}`);
      return this.prisma.notificationDelivery.update({
        where: { id: row.id },
        data: { status: 'FAILED', error: String(e?.message ?? e).slice(0, 400) },
      });
    }
  }

  async deliveries(user: AuthUser, query: any) {
    const where: any = { firmId: user.firmId };
    if (query?.status) where.status = String(query.status);
    if (query?.channel) where.channel = String(query.channel).toUpperCase();
    return this.prisma.notificationDelivery.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100 });
  }

  /** إعادة محاولة إرسال فاشل. */
  async retry(user: AuthUser, id: string, meta: RequestMeta) {
    const row = await this.prisma.notificationDelivery.findFirst({ where: { id, firmId: user.firmId } });
    if (!row) throw new BadRequestException('المحاولة مش موجودة');
    const again = await this.send(user.firmId, {
      channel: row.channel,
      to: row.toAddress,
      subject: row.subject ?? undefined,
      body: row.body,
      refType: row.refType ?? undefined,
      refId: row.refId ?? undefined,
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'notifications.retry',
      entityType: 'NotificationDelivery',
      entityId: id,
      after: { status: again.status },
    });
    return again;
  }
}

function escapeJson(v: string): string {
  return JSON.stringify(v).slice(1, -1);
}
