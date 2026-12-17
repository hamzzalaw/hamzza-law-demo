import { buildZip, ZipEntry } from './zip.util';

import { Injectable, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { StorageService } from '../storage/storage.service';

const STATUS_AR: Record<string, string> = {
  NEW: 'جديدة',
  IN_PROGRESS: 'متداولة',
  ADJOURNED: 'مؤجلة',
  AT_EXPERTS: 'أمام الخبراء',
  RESERVED_FOR_JUDGMENT: 'محجوزة للحكم',
  SUSPENDED: 'موقوفة',
  STRUCK_OFF: 'مشطوبة',
  JUDGMENT_ISSUED: 'صدر فيها حكم',
  APPEAL: 'استئناف',
  CASSATION: 'نقض',
  EXECUTION: 'تنفيذ',
  COMPLETED: 'منتهية',
  ARCHIVED: 'مؤرشفة',
};

function esc(v: unknown): string {
  return String(v ?? '—').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
}

function arDate(d?: Date | null): string {
  if (!d) return '—';
  return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

@Injectable()
export class CaseExportService {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  /** يبني ملف ZIP فيه كل مستندات القضية + فهرس HTML بالعربي، ويبعته على الـresponse. */
  async exportCase(user: AuthUser, caseId: string, res: Response) {
    const c: any = await this.prisma.case.findFirst({
      where: { id: caseId, firmId: user.firmId, deletedAt: null, ...caseScope(user) },
      include: {
        parties: true,
        court: true,
        circuit: true,
        category: true,
        responsibleLawyer: { select: { fullNameAr: true } },
        documents: {
          where: { deletedAt: null },
          orderBy: { uploadedAt: 'asc' as const },
          include: { category: { select: { nameAr: true } }, uploadedBy: { select: { fullNameAr: true } } },
        },
      },
    });
    if (!c) throw new NotFoundException('القضية غير موجودة أو غير مصرح لك بها');

    const caseNumber = `${c.caseNumber}-${c.caseYear}`;
    const clients = c.parties.filter((p: any) => p.role === 'CLIENT').map((p: any) => p.name).join('، ') || '—';
    const fileName = `قضية-${caseNumber}.zip`;

    const rows = c.documents
      .map(
        (d: any, i: number) => `<tr>
          <td>${i + 1}</td>
          <td>${esc(d.title)}</td>
          <td>${esc(d.fileName)}</td>
          <td>${esc(d.category?.nameAr ?? '—')}</td>
          <td>${esc(arDate(d.uploadedAt))}</td>
          <td>${esc(d.uploadedBy?.fullNameAr ?? '—')}</td>
        </tr>`,
      )
      .join('');

    const html = `<!doctype html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>فهرس القضية ${esc(caseNumber)}</title>
<style>
  body{font-family:"Segoe UI",Tahoma,sans-serif;background:#F7F4EC;color:#12233B;margin:0;padding:32px}
  h1{font-size:26px;margin:0 0 4px}
  .sub{color:#7C8797;font-size:13px;margin-bottom:22px}
  table{width:100%;border-collapse:collapse;background:#FFFDF7;border:1px solid #E4DCC9;border-radius:12px;overflow:hidden}
  th,td{padding:9px 12px;text-align:right;font-size:13px;border-bottom:1px solid #E4DCC9}
  th{background:#F1EDE1;color:#7C8797;font-weight:700}
  .meta{display:grid;grid-template-columns:repeat(2,1fr);gap:10px;margin-bottom:22px}
  .meta div{background:#FFFDF7;border:1px solid #E4DCC9;border-radius:10px;padding:10px 14px;font-size:13px}
  .meta b{display:block;color:#7C8797;font-size:11px;margin-bottom:3px}
  .gold{color:#8A6A21}
</style></head><body>
<h1>فهرس القضية <span class="gold">${esc(caseNumber)}</span></h1>
<div class="sub">اتصدّر بتاريخ ${esc(arDate(new Date()))} من نظام مكتب النيل للمحاماة</div>
<div class="meta">
  <div><b>الموكل</b>${esc(clients)}</div>
  <div><b>المحكمة / الدائرة</b>${esc(c.court?.name ?? '—')}${c.circuit ? ' — ' + esc(c.circuit.name) : ''}</div>
  <div><b>نوع القضية</b>${esc(c.category?.nameAr ?? '—')}</div>
  <div><b>حالة القضية</b>${esc(STATUS_AR[c.status] ?? c.status)}</div>
  <div><b>المحامي المسؤول</b>${esc(c.responsibleLawyer?.fullNameAr ?? '—')}</div>
  <div><b>عدد المستندات</b>${c.documents.length}</div>
</div>
<table>
  <thead><tr><th>#</th><th>العنوان</th><th>الملف</th><th>التصنيف</th><th>تاريخ الإضافة</th><th>أضافه</th></tr></thead>
  <tbody>${rows || '<tr><td colspan="6">مفيش مستندات على القضية.</td></tr>'}</tbody>
</table>
</body></html>`;

    const entries: ZipEntry[] = [{ name: `فهرس-القضية-${caseNumber}.html`, data: Buffer.from(html, 'utf8') }];
    const used = new Map<string, number>();
    for (const d of c.documents) {
      let name = d.fileName;
      const seen = used.get(name) ?? 0;
      if (seen > 0) name = `${seen + 1}-${d.fileName}`;
      used.set(d.fileName, seen + 1);
      try {
        entries.push({ name: `مستندات/${name}`, data: await this.storage.read(d.storageKey) });
      } catch {
        entries.push({ name: `مستندات/مفقود-${name}.txt`, data: Buffer.from('تعذر قراءة الملف من التخزين.', 'utf8') });
      }
    }
    const zip = buildZip(entries);
    res.setHeader('Content-Length', String(zip.length));
    res.end(zip);
    return fileName;
  }
}
