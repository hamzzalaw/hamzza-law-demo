import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

/**
 * توقيع إلكتروني باللمس:
 * - الواجهة بترسم التوقيع على canvas وتبعته PNG (data URL).
 * - بنحفظ صورة التوقيع، وبنختمها على آخر صفحة من الـPDF مع سطر يوضح الموقّع والتاريخ والبصمة.
 * - بنحفظ بصمة SHA-256 للمستند وبصمة للتوقيع نفسه، فتقدر تتأكد بعدين إن الملف ما اتغيّرش.
 */
@Injectable()
export class SignatureService {
  constructor(private prisma: PrismaService, private storage: StorageService, private audit: AuditService) {}

  private decodePng(dataUrl: string): Buffer {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl ?? '').trim());
    if (!m) throw new BadRequestException('صيغة التوقيع غير صالحة');
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 500) throw new BadRequestException('التوقيع فاضي — ارسم التوقيع الأول');
    if (buf.length > 2 * 1024 * 1024) throw new BadRequestException('صورة التوقيع كبيرة');
    return buf;
  }

  async sign(user: AuthUser, documentId: string, body: any, meta: RequestMeta) {
    const signerName = String(body?.signerName ?? '').trim();
    if (signerName.length < 3) throw new BadRequestException('اكتب اسم الموقّع');
    const doc = await this.prisma.document.findFirst({
      where: { id: documentId, firmId: user.firmId, deletedAt: null },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!doc) throw new NotFoundException('المستند مش موجود');
    const version = doc.versions[0];
    const mime = version?.mimeType ?? doc.mimeType;
    if (mime !== 'application/pdf') throw new BadRequestException('التوقيع الإلكتروني بيدعم PDF بس حاليًا');

    const png = this.decodePng(body?.image);
    const source = await this.storage.read(version?.storageKey ?? doc.storageKey);
    const documentHash = createHash('sha256').update(source).digest('hex');

    const pdf = await PDFDocument.load(source);
    const signatureImage = await pdf.embedPng(png);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const pages = pdf.getPages();
    const page = pages[pages.length - 1];
    const { width } = page.getSize();

    const sigWidth = Math.min(180, signatureImage.width / 3);
    const sigHeight = (signatureImage.height / signatureImage.width) * sigWidth;
    page.drawImage(signatureImage, { x: width - sigWidth - 40, y: 70, width: sigWidth, height: sigHeight });
    try {
      const markBytes = readFileSync(join(process.cwd(), 'apps/api/assets/firm-mark.png'));
      const firmMark = await pdf.embedPng(markBytes);
      page.drawImage(firmMark, { x: 40, y: 44, width: 34, height: 34 });
    } catch {
      /* لو الصورة مش موجودة الختم بيكمل من غيرها */
    }
    page.drawText('ELECTRONIC SIGNATURE - HAMZZA LAW', { x: 40, y: 72, size: 7, font, color: rgb(0.55, 0.42, 0.12) });
    page.drawText(`Signed by: ${ascii(signerName)}`, { x: 82, y: 58, size: 8, font, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(`Date: ${new Date().toISOString()}`, { x: 82, y: 46, size: 8, font, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(`Doc SHA-256: ${documentHash.slice(0, 32)}...`, { x: 82, y: 34, size: 7, font, color: rgb(0.3, 0.3, 0.3) });
    page.drawLine({ start: { x: 40, y: 84 }, end: { x: width - 40, y: 84 }, thickness: 0.5, color: rgb(0.7, 0.7, 0.7) });

    const stampedBytes = Buffer.from(await pdf.save());
    const stamped = await this.storage.save(stampedBytes);
    const imageStored = await this.storage.save(png);
    const signatureHash = createHash('sha256').update(Buffer.concat([png, Buffer.from(documentHash)])).digest('hex');

    const signature = await this.prisma.documentSignature.create({
      data: {
        firmId: user.firmId,
        documentId,
        signerName,
        signerUserId: user.id,
        method: 'TOUCH',
        imageKey: imageStored.key,
        stampedKey: stamped.key,
        documentHash,
        signatureHash,
        ip: meta?.ip ?? null,
        userAgent: meta?.userAgent ?? null,
      },
    });
    await this.audit.log(this.prisma, user, meta, {
      action: 'document.signed',
      entityType: 'DocumentSignature',
      entityId: signature.id,
      after: { documentId, signerName, documentHash, signatureHash },
    });
    return { id: signature.id, documentHash, signatureHash, signedAt: signature.signedAt };
  }

  async list(user: AuthUser, documentId: string) {
    const rows = await this.prisma.documentSignature.findMany({
      where: { firmId: user.firmId, documentId },
      orderBy: { signedAt: 'desc' },
    });
    return rows.map((r) => ({
      id: r.id,
      signerName: r.signerName,
      signedAt: r.signedAt,
      documentHash: r.documentHash,
      signatureHash: r.signatureHash,
      method: r.method,
    }));
  }

  /** التحقق: هل المستند الحالي لسه بنفس البصمة اللي اتوقّع عليها؟ */
  async verify(user: AuthUser, signatureId: string) {
    const sig = await this.prisma.documentSignature.findFirst({
      where: { id: signatureId, firmId: user.firmId },
      include: { document: { include: { versions: { orderBy: { version: 'desc' }, take: 1 } } } },
    });
    if (!sig) throw new NotFoundException('التوقيع مش موجود');
    const current = await this.storage.read(sig.document.versions[0]?.storageKey ?? sig.document.storageKey);
    const currentHash = createHash('sha256').update(current).digest('hex');
    return {
      matches: currentHash === sig.documentHash,
      signedHash: sig.documentHash,
      currentHash,
      signerName: sig.signerName,
      signedAt: sig.signedAt,
    };
  }

  async stamped(user: AuthUser, signatureId: string) {
    const sig = await this.prisma.documentSignature.findFirst({ where: { id: signatureId, firmId: user.firmId } });
    if (!sig || !sig.stampedKey) throw new NotFoundException('النسخة الموقعة مش موجودة');
    const buffer = await this.storage.read(sig.stampedKey);
    return { buffer, fileName: `signed-${signatureId}.pdf` };
  }
}

/** PDF بيستخدم خطوط لاتينية في السطر السفلي، فبنحوّل الاسم لصيغة آمنة. */
function ascii(name: string): string {
  const map: Record<string, string> = { 'أ': 'A', 'إ': 'I', 'آ': 'A', 'ا': 'a', 'ب': 'b', 'ت': 't', 'ث': 'th', 'ج': 'g', 'ح': 'h', 'خ': 'kh', 'د': 'd', 'ذ': 'dh', 'ر': 'r', 'ز': 'z', 'س': 's', 'ش': 'sh', 'ص': 's', 'ض': 'd', 'ط': 't', 'ظ': 'z', 'ع': 'a', 'غ': 'gh', 'ف': 'f', 'ق': 'q', 'ك': 'k', 'ل': 'l', 'م': 'm', 'ن': 'n', 'ه': 'h', 'و': 'w', 'ي': 'y', 'ى': 'a', 'ة': 'a', 'ئ': 'e', 'ء': '', 'ؤ': 'o', ' ': ' ' };
  let out = '';
  for (const ch of name) {
    if (/[A-Za-z0-9 .,'-]/.test(ch)) out += ch;
    else if (map[ch] !== undefined) out += map[ch];
  }
  return out.trim() || 'Signer';
}
