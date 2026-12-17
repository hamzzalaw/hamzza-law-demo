import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

const run = promisify(execFile);

/**
 * OCR محلي بـTesseract — مفيش أي خدمة خارجية.
 * PDF بيتحوّل صور بـpdftoppm (أول ١٠ صفحات)، وبعدين tesseract بالعربي والإنجليزي.
 * النتيجة بتتحفظ على المستند نفسه عشان البحث يلاقيها.
 */
@Injectable()
export class OcrService {
  private logger = new Logger('OCR');

  constructor(private prisma: PrismaService, private storage: StorageService, private audit: AuditService) {}

  private tessdata(): string {
    return process.env.TESSDATA_PREFIX ?? resolve(process.cwd(), 'vendor/tessdata');
  }

  private async tesseractAvailable(): Promise<boolean> {
    try {
      await run('tesseract', ['--version'], { timeout: 10000 });
      return true;
    } catch {
      return false;
    }
  }

  /** يشتغل في الخلفية من غير ما يعطّل رفع المستند. */
  async queue(documentId: string) {
    void this.process(documentId).catch((e) => this.logger.warn(`ocr failed ${documentId}: ${e?.message}`));
  }

  async process(documentId: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: { versions: { orderBy: { version: 'desc' }, take: 1 } },
    });
    if (!doc) return;
    const key = doc.versions[0]?.storageKey ?? doc.storageKey;
    const mime = doc.versions[0]?.mimeType ?? doc.mimeType;
    const isPdf = mime === 'application/pdf';
    const isImage = mime.startsWith('image/');
    if (!isPdf && !isImage) {
      await this.prisma.document.update({ where: { id: documentId }, data: { ocrStatus: 'skipped', ocrUpdatedAt: new Date() } });
      return;
    }
    if (!(await this.tesseractAvailable())) {
      await this.prisma.document.update({
        where: { id: documentId },
        data: { ocrStatus: 'unavailable', ocrText: null, ocrUpdatedAt: new Date() },
      });
      return;
    }

    const dir = mkdtempSync(join(tmpdir(), 'ocr-'));
    try {
      const buffer = await this.storage.read(key);
      const ext = isPdf ? 'pdf' : mime.split('/')[1] ?? 'png';
      const src = join(dir, `src.${ext}`);
      require('node:fs').writeFileSync(src, buffer);

      const images: string[] = [];
      if (isPdf) {
        await run('pdftoppm', ['-r', '200', '-png', '-f', '1', '-l', '10', src, join(dir, 'page')], { timeout: 120000 });
        for (const f of readdirSync(dir).filter((f) => f.startsWith('page') && f.endsWith('.png')).sort()) images.push(join(dir, f));
      } else {
        images.push(src);
      }

      const parts: string[] = [];
      for (const img of images) {
        const { stdout } = await run('tesseract', [img, 'stdout', '-l', 'ara+eng', '--psm', '3'], {
          timeout: 120000,
          env: { ...process.env, TESSDATA_PREFIX: this.tessdata() },
          maxBuffer: 20 * 1024 * 1024,
        });
        if (stdout.trim()) parts.push(stdout.trim());
      }
      const text = parts.join('\n\n').slice(0, 200000);
      await this.prisma.document.update({
        where: { id: documentId },
        data: { ocrStatus: text ? 'done' : 'empty', ocrText: text || null, ocrLanguage: 'ara+eng', ocrUpdatedAt: new Date() },
      });
      return text;
    } catch (e: any) {
      this.logger.warn(`ocr error: ${e?.message}`);
      await this.prisma.document.update({
        where: { id: documentId },
        data: { ocrStatus: 'failed', ocrUpdatedAt: new Date() },
      });
      throw e;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** إعادة تشغيل OCR لمستند يدويًا. */
  async rerun(user: AuthUser, documentId: string, meta: RequestMeta) {
    const doc = await this.prisma.document.findFirst({ where: { id: documentId, firmId: user.firmId } });
    if (!doc) throw new NotFoundException('المستند مش موجود');
    await this.prisma.document.update({ where: { id: documentId }, data: { ocrStatus: 'pending' } });
    const text = await this.process(documentId);
    await this.audit.log(this.prisma, user, meta, {
      action: 'document.ocr_run',
      entityType: 'Document',
      entityId: documentId,
      after: { characters: text?.length ?? 0 },
    });
    return { ok: true, characters: text?.length ?? 0 };
  }

  /** بحث في النص المستخرج + عنوان المستند. */
  async search(user: AuthUser, q: string) {
    const term = String(q ?? '').trim();
    if (term.length < 2) return [];
    return this.prisma.document.findMany({
      where: {
        firmId: user.firmId,
        deletedAt: null,
        OR: [{ ocrText: { contains: term, mode: 'insensitive' } }, { title: { contains: term, mode: 'insensitive' } }],
      },
      take: 30,
      select: {
        id: true,
        title: true,
        fileName: true,
        caseId: true,
        ocrStatus: true,
        ocrText: true,
        uploadedAt: true,
      },
    });
  }
}
