import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { StorageService } from '../storage/storage.service';
import { OcrService } from '../ocr/ocr.service';
import { MalwareScanService } from './malware-scan.service';
import { AuthUser, RequestMeta, caseScope } from '../common/types';
import { optionalString, requiredString } from '../common/validate';

@Injectable()
export class DocumentsService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
    private audit: AuditService,
    private scan: MalwareScanService,
    private ocr: OcrService,
  ) {}

  private async assertCase(user: AuthUser, caseId: string) {
    const c = await this.prisma.case.findFirst({
      where: { id: caseId, firmId: user.firmId, deletedAt: null, ...caseScope(user) },
      select: { id: true },
    });
    if (!c) throw new NotFoundException('القضية غير موجودة أو غير مصرح لك بها');
    return c;
  }

  async upload(
    user: AuthUser,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer } | undefined,
    body: any,
    meta: RequestMeta,
  ) {
    if (!file?.buffer?.length) throw new BadRequestException('الملف مطلوب');
    this.storage.assertAllowed(file);

    const caseId = optionalString(body?.caseId, 'القضية');
    const clientId = optionalString(body?.clientId, 'الموكل');
    const partyId = optionalString(body?.partyId, 'الطرف');
    const categoryId = requiredString(body?.categoryId, 'تصنيف المستند');
    if (!caseId && !clientId) throw new BadRequestException('المستند لازم يتربط بقضية أو موكل');

    if (caseId) await this.assertCase(user, caseId);
    const category = await this.prisma.documentCategory.findFirst({ where: { id: categoryId, firmId: user.firmId } });
    if (!category) throw new BadRequestException('تصنيف المستند غير موجود');

    if (partyId) {
      const party = await this.prisma.caseParty.findFirst({ where: { id: partyId, caseId: caseId ?? undefined } });
      if (!party) throw new BadRequestException('الطرف غير مرتبط بالقضية');
    }

    // فحص اختياري: لو CLAMAV_HOST متظبّط بنرفض الملف المصاب قبل ما يتخزن
    let scanStatus: 'clean' | 'unscanned' = 'unscanned';
    try {
      scanStatus = await this.scan.scan(file.buffer);
    } catch (e: any) {
      if (String(e?.message ?? '').startsWith('SCAN_INFECTED')) {
        throw new BadRequestException('الملف ده فيه فيروس واترفض. راجع الملف وارفعه تاني بعد الفحص.');
      }
      scanStatus = 'unscanned';
    }

    const stored = await this.storage.save(file.buffer);

    const doc = await this.prisma.$transaction(async (tx) => {
      const created = await tx.document.create({
        data: {
          firmId: user.firmId,
          caseId,
          clientId,
          partyId,
          categoryId,
          title: optionalString(body?.title, 'عنوان المستند', 300) ?? file.originalname,
          fileName: file.originalname.slice(0, 240),
          mimeType: file.mimetype,
          byteSize: stored.size,
          storageKey: stored.key,
          checksum: stored.checksum,
          uploadedById: user.id,
          scanStatus,
        },
      });
      await tx.documentVersion.create({
        data: {
          documentId: created.id,
          version: 1,
          fileName: created.fileName,
          mimeType: created.mimeType,
          byteSize: created.byteSize,
          storageKey: created.storageKey,
          uploadedById: user.id,
        },
      });
      if (caseId) {
        await tx.caseAction.create({
          data: { caseId, type: 'DOCUMENT_UPLOADED', title: `إضافة مستند: ${created.title}`, createdById: user.id },
        });
      }
      await this.audit.log(tx, user, meta, {
        action: 'document.upload',
        entityType: 'Document',
        entityId: created.id,
        after: { fileName: created.fileName, mimeType: created.mimeType, byteSize: created.byteSize, caseId, partyId, checksum: stored.checksum },
      });
      return created;
    });

    // OCR في الخلفية: مبيأخرش الرفع، ولو فشل المستند بيفضل زي ما هو
    if (doc.mimeType === 'application/pdf' || doc.mimeType.startsWith('image/')) this.ocr.queue(doc.id);
    return { ...this.publicDoc(doc), link: this.storage.sign(doc.id) };
  }

  async listForCase(user: AuthUser, caseId: string) {
    await this.assertCase(user, caseId);
    const docs = await this.prisma.document.findMany({
      where: { caseId, deletedAt: null, firmId: user.firmId },
      orderBy: { uploadedAt: 'desc' },
      include: { category: { select: { nameAr: true } }, party: { select: { id: true, name: true, role: true } }, uploadedBy: { select: { fullNameAr: true } } },
    });
    return docs.map((d) => ({
      ...this.publicDoc(d),
      category: d.category.nameAr,
      party: d.party ? { id: d.party.id, name: d.party.name, role: d.party.role } : null,
      uploadedBy: d.uploadedBy?.fullNameAr ?? null,
      link: this.storage.sign(d.id),
    }));
  }

  /** إظهار/إخفاء مستند في بوابة الموكل — بيتسجل في التدقيق. */
  async setVisibility(user: AuthUser, id: string, visible: boolean, meta: RequestMeta) {
    const doc = await this.prisma.document.findFirst({ where: { id, firmId: user.firmId, deletedAt: null } });
    if (!doc) throw new NotFoundException('المستند مش موجود');
    await this.prisma.document.update({ where: { id }, data: { visibleToClient: visible } });
    await this.audit.log(this.prisma, user, meta, {
      action: visible ? 'document.visible_to_client' : 'document.hidden_from_client',
      entityType: 'Document',
      entityId: id,
      after: { visible },
    });
    return { ok: true, visible };
  }

  async link(user: AuthUser, id: string) {
    const doc = await this.getAccessible(user, id);
    return this.storage.sign(doc.id);
  }

  async download(user: AuthUser, id: string, exp?: string, sig?: string) {
    const doc = await this.getAccessible(user, id);
    if (exp && sig) this.storage.verify(doc.id, exp, sig);
    const buffer = await this.storage.read(doc.storageKey);
    return { buffer, fileName: doc.fileName, mimeType: doc.mimeType };
  }

  async softDelete(user: AuthUser, id: string, meta: RequestMeta) {
    const doc = await this.getAccessible(user, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id }, data: { deletedAt: new Date() } });
      await this.audit.log(tx, user, meta, { action: 'document.delete', entityType: 'Document', entityId: id, before: { fileName: doc.fileName } });
    });
    return { ok: true };
  }


  /** رفع إصدار جديد لنفس المستند: الإصدار القديم بيفضل محفوظ في التاريخ. */
  async addVersion(user: AuthUser, id: string, file: any, meta: RequestMeta) {
    if (!file?.buffer?.length) throw new BadRequestException('الملف مطلوب');
    this.storage.assertAllowed(file);
    const doc = await this.getAccessible(user, id);

    let scanStatus: 'clean' | 'unscanned' = 'unscanned';
    try {
      scanStatus = await this.scan.scan(file.buffer);
    } catch (e: any) {
      if (String(e?.message ?? '').startsWith('SCAN_INFECTED')) {
        throw new BadRequestException('الملف ده فيه فيروس واترفض.');
      }
    }

    const stored = await this.storage.save(file.buffer);
    const nextVersion = doc.version + 1;

    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.document.update({
        where: { id },
        data: {
          version: nextVersion,
          fileName: file.originalname.slice(0, 240),
          mimeType: file.mimetype,
          byteSize: stored.size,
          storageKey: stored.key,
          checksum: stored.checksum,
          uploadedById: user.id,
          uploadedAt: new Date(),
          scanStatus,
        },
      });
      await tx.documentVersion.create({
        data: {
          documentId: id,
          version: nextVersion,
          fileName: u.fileName,
          mimeType: u.mimeType,
          byteSize: u.byteSize,
          storageKey: u.storageKey,
          uploadedById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'document.newVersion',
        entityType: 'Document',
        entityId: id,
        after: { version: nextVersion, fileName: u.fileName, byteSize: u.byteSize },
      });
      return u;
    });
    return this.publicDoc(updated);
  }

  async versions(user: AuthUser, id: string) {
    await this.getAccessible(user, id);
    const rows = await this.prisma.documentVersion.findMany({
      where: { documentId: id },
      orderBy: { version: 'desc' },
    });
    const uploaderIds = [...new Set(rows.map((r) => r.uploadedById).filter(Boolean))] as string[];
    const users = uploaderIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: uploaderIds } }, select: { id: true, fullNameAr: true } })
      : [];
    const names = new Map(users.map((u) => [u.id, u.fullNameAr]));
    return rows.map((r) => ({
      id: r.id,
      version: r.version,
      fileName: r.fileName,
      mimeType: r.mimeType,
      byteSize: r.byteSize,
      uploadedAt: r.uploadedAt,
      uploadedBy: r.uploadedById ? names.get(r.uploadedById) ?? null : null,
    }));
  }

  /** استرجاع إصدار قديم: بيتحفظ كإصدار جديد، فمفيش حاجة بتضيع. */
  async restoreVersion(user: AuthUser, id: string, versionId: string, meta: RequestMeta) {
    const doc = await this.getAccessible(user, id);
    const old = await this.prisma.documentVersion.findFirst({ where: { id: versionId, documentId: id } });
    if (!old) throw new NotFoundException('الإصدار ده مش موجود');
    const nextVersion = doc.version + 1;
    const updated = await this.prisma.$transaction(async (tx) => {
      const u = await tx.document.update({
        where: { id },
        data: {
          version: nextVersion,
          fileName: old.fileName,
          mimeType: old.mimeType,
          byteSize: old.byteSize,
          storageKey: old.storageKey,
          uploadedById: user.id,
          uploadedAt: new Date(),
          scanStatus: 'unscanned',
        },
      });
      await tx.documentVersion.create({
        data: {
          documentId: id,
          version: nextVersion,
          fileName: old.fileName,
          mimeType: old.mimeType,
          byteSize: old.byteSize,
          storageKey: old.storageKey,
          uploadedById: user.id,
        },
      });
      await this.audit.log(tx, user, meta, {
        action: 'document.restoreVersion',
        entityType: 'Document',
        entityId: id,
        after: { restoredFrom: old.version, newVersion: nextVersion },
      });
      return u;
    });
    return this.publicDoc(updated);
  }

  private async getAccessible(user: AuthUser, id: string) {
    const doc = await this.prisma.document.findFirst({ where: { id, firmId: user.firmId, deletedAt: null } });
    if (!doc) throw new NotFoundException('المستند غير موجود');
    if (doc.caseId) await this.assertCase(user, doc.caseId);
    else if (!user.permissions.has('client:read')) throw new ForbiddenException('غير مصرح');
    return doc;
  }

  private publicDoc(d: any) {
    return {
      id: d.id,
      title: d.title,
      fileName: d.fileName,
      mimeType: d.mimeType,
      byteSize: d.byteSize,
      version: d.version,
      scanStatus: d.scanStatus,
      ocrStatus: d.ocrStatus,
      ocrText: d.ocrText ? String(d.ocrText).slice(0, 4000) : null,
      visibleToClient: !!d.visibleToClient,
      caseId: d.caseId,
      clientId: d.clientId,
      partyId: d.partyId,
      uploadedAt: d.uploadedAt,
    };
  }
}
