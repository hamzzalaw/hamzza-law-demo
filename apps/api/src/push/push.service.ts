import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import * as webpush from 'web-push';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser } from '../common/types';

export type PushPayload = { title: string; body: string; url?: string };

@Injectable()
export class PushService {
  private readonly logger = new Logger('Push');
  private readonly enabled: boolean;

  constructor(private prisma: PrismaService) {
    const pub = process.env.VAPID_PUBLIC_KEY;
    const priv = process.env.VAPID_PRIVATE_KEY;
    this.enabled = Boolean(pub && priv);
    if (this.enabled) {
      webpush.setVapidDetails(process.env.VAPID_SUBJECT ?? 'mailto:owner@example.com', pub!, priv!);
    } else {
      this.logger.warn('Web Push معطّل: مفاتيح VAPID مش موجودة في البيئة');
    }
  }

  status() {
    return { enabled: this.enabled, publicKey: this.enabled ? process.env.VAPID_PUBLIC_KEY : null };
  }

  async subscribe(user: AuthUser, body: any) {
    if (!this.enabled) throw new BadRequestException('Web Push غير مفعّل على السيرفر');
    const endpoint = String(body?.endpoint ?? '').trim();
    const p256dh = String(body?.keys?.p256dh ?? body?.p256dh ?? '').trim();
    const auth = String(body?.keys?.auth ?? body?.auth ?? '').trim();
    if (!endpoint.startsWith('https://') || !p256dh || !auth) {
      throw new BadRequestException('بيانات اشتراك الإشعارات غير مكتملة');
    }
    const sub = await this.prisma.pushSubscription.upsert({
      where: { endpoint },
      update: { userId: user.id, firmId: user.firmId, p256dh, auth, userAgent: String(body?.userAgent ?? '').slice(0, 300) || null },
      create: {
        firmId: user.firmId,
        userId: user.id,
        endpoint,
        p256dh,
        auth,
        userAgent: String(body?.userAgent ?? '').slice(0, 300) || null,
      },
    });
    return { id: sub.id, endpoint: sub.endpoint };
  }

  async unsubscribe(user: AuthUser, endpoint?: string) {
    const where = endpoint ? { endpoint } : {};
    const res = await this.prisma.pushSubscription.deleteMany({ where: { ...where, userId: user.id } });
    return { removed: res.count };
  }

  async list(user: AuthUser) {
    const rows = await this.prisma.pushSubscription.findMany({
      where: { userId: user.id },
      select: { id: true, userAgent: true, createdAt: true, lastUsedAt: true, endpoint: true },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => ({ ...r, endpoint: r.endpoint.slice(0, 40) + '…' }));
  }

  /** Sends one notification to every live subscription of a user, pruning dead ones. */
  async sendToUser(userId: string, payload: PushPayload) {
    if (!this.enabled) return { sent: 0, failed: 0, skipped: true as const };
    const subs = await this.prisma.pushSubscription.findMany({ where: { userId } });
    let sent = 0;
    let failed = 0;
    for (const s of subs) {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
          JSON.stringify({ ...payload, url: payload.url ?? '/' }),
          { TTL: 3600 },
        );
        sent += 1;
        await this.prisma.pushSubscription.update({ where: { id: s.id }, data: { lastUsedAt: new Date() } });
      } catch (e: any) {
        failed += 1;
        const code = e?.statusCode;
        if (code === 404 || code === 410) {
          await this.prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => undefined);
          this.logger.log('اشتراك ميت اتشال (' + code + ')');
        } else {
          this.logger.warn('فشل إرسال إشعار: ' + (code ?? e?.message));
        }
      }
    }
    return { sent, failed };
  }
}
