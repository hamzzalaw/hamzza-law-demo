import { BadRequestException, Injectable } from '@nestjs/common';
import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync } from 'node:fs';
import { readFile, unlink, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

/**
 * Private object storage. The interface is storage-agnostic (save/read/delete by
 * key + signed links); today it writes to a private directory outside the web
 * root. Swapping in S3 later means implementing these four methods, nothing else.
 */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.env.DOCUMENT_STORAGE_DIR ?? join(process.cwd(), '.storage', 'documents'));

  constructor() {
    if (!existsSync(this.root)) mkdirSync(this.root, { recursive: true });
  }

  private secret() {
    return process.env.JWT_SECRET ?? 'dev-only-secret';
  }

  assertAllowed(file: { originalname: string; mimetype: string; size: number; buffer: Buffer }) {
    const allowed: Record<string, string[]> = {
      'application/pdf': ['25504446'],
      'image/jpeg': ['ffd8ff'],
      'image/png': ['89504e47'],
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['504b0304'],
      'application/msword': ['d0cf11e0'],
    };
    if (!allowed[file.mimetype]) {
      throw new BadRequestException('نوع الملف غير مسموح. المسموح: PDF، JPG، PNG، DOC، DOCX');
    }
    if (file.size > 20 * 1024 * 1024) {
      throw new BadRequestException('حجم الملف أكبر من 20 ميجابايت');
    }
    const head = file.buffer.subarray(0, 4).toString('hex');
    if (!allowed[file.mimetype].some((sig) => head.startsWith(sig))) {
      throw new BadRequestException('محتوى الملف لا يطابق نوعه — الملف مرفوض');
    }
  }

  async save(buffer: Buffer): Promise<{ key: string; checksum: string; size: number }> {
    const checksum = createHash('sha256').update(buffer).digest('hex');
    const key = `${randomUUID()}`;
    await writeFile(join(this.root, key), buffer, { mode: 0o600 });
    return { key, checksum, size: buffer.length };
  }

  async read(key: string): Promise<Buffer> {
    if (!/^[0-9a-f-]{36}$/.test(key)) throw new BadRequestException('مفتاح ملف غير صالح');
    return readFile(join(this.root, key));
  }

  async remove(key: string) {
    try {
      await unlink(join(this.root, key));
    } catch {
      /* already gone */
    }
  }

  /** Short-lived, tamper-proof download token bound to one document. */
  sign(documentId: string, ttlSeconds = 300) {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const sig = createHmac('sha256', this.secret()).update(`${documentId}.${exp}`).digest('hex');
    return { exp, sig, url: `/api/documents/${documentId}/download?exp=${exp}&sig=${sig}`, expiresInSeconds: ttlSeconds };
  }

  verify(documentId: string, exp: string, sig: string) {
    const expNum = Number(exp);
    if (!expNum || expNum < Math.floor(Date.now() / 1000)) throw new BadRequestException('رابط التحميل انتهت صلاحيته');
    const expected = createHmac('sha256', this.secret()).update(`${documentId}.${expNum}`).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(String(sig ?? ''));
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new BadRequestException('رابط التحميل غير صالح');
    return true;
  }
}
