import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { AuthUser, RequestMeta } from '../common/types';

/**
 * استيراد الموكلين والقضايا من CSV:
 * تحقق كامل قبل أي كتابة، ومعاينة مجانية، والتنفيذ في معاملة واحدة.
 */
const CLIENT_HEADERS = ['الاسم', 'الهاتف', 'الرقم القومي', 'المحافظة', 'العنوان', 'ملاحظات'];
/** رقم ملف الموكل: CL-YYYY-0001 بترتيب المكتب. */
async function nextFileNumber(tx: any, firmId: string): Promise<string> {
  const year = new Date().getFullYear();
  const count = await tx.client.count({ where: { firmId, fileNumber: { startsWith: `CL-${year}-` } } });
  for (let i = count + 1; i < count + 100; i++) {
    const candidate = `CL-${year}-${String(i).padStart(4, '0')}`;
    const exists = await tx.client.findFirst({ where: { firmId, fileNumber: candidate } });
    if (!exists) return candidate;
  }
  return `CL-${year}-${Date.now().toString().slice(-6)}`;
}

const CASE_HEADERS = ['رقم القضية', 'السنة', 'التصنيف', 'الموضوع', 'اسم الموكل', 'هاتف الموكل', 'الخصم', 'المحكمة', 'تاريخ القيد'];

export type ParsedRow = { row: number; values: Record<string, string>; errors: string[] };

@Injectable()
export class ImportService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  template(kind: string): string {
    const headers = kind === 'cases' ? CASE_HEADERS : CLIENT_HEADERS;
    return '\uFEFF' + headers.join(',') + '\n';
  }

  private parseCsv(text: string): string[][] {
    const clean = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
    const rows: string[][] = [];
    let field = '';
    let row: string[] = [];
    let inQuotes = false;
    for (let i = 0; i < clean.length; i++) {
      const c = clean[i];
      if (inQuotes) {
        if (c === '"' && clean[i + 1] === '"') { field += '"'; i++; }
        else if (c === '"') inQuotes = false;
        else field += c;
      } else if (c === '"') inQuotes = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
      else field += c;
    }
    if (field.length || row.length) { row.push(field); rows.push(row); }
    return rows.filter((r) => r.some((v) => v.trim().length));
  }

  private async categories(firmId: string) {
    const rows = await this.prisma.caseCategory.findMany({ where: { firmId } });
    return new Map(rows.map((r) => [r.nameAr.trim(), r.id]));
  }

  /** التصنيف الافتراضي لو الخانة فاضية: «أخرى». */
  private async defaultCategory(firmId: string): Promise<string> {
    const other = await this.prisma.caseCategory.findFirst({ where: { firmId, key: 'other' } });
    if (other) return other.id;
    const any = await this.prisma.caseCategory.findFirst({ where: { firmId } });
    if (!any) throw new BadRequestException('مفيش تصنيفات في المكتب — شغّل الـseed الأول');
    return any.id;
  }

  async preview(user: AuthUser, kind: string, csv: string) {
    const rows = this.parseCsv(csv);
    if (!rows.length) throw new BadRequestException('الملف فاضي');
    const headers = rows[0].map((h) => h.trim());
    const expected = kind === 'cases' ? CASE_HEADERS : CLIENT_HEADERS;
    const missing = expected.filter((h) => !headers.includes(h));
    if (missing.length) throw new BadRequestException(`أعمدة ناقصة: ${missing.join('، ')}`);

    const data = rows.slice(1);
    if (data.length > 500) throw new BadRequestException('الحد الأقصى ٥٠٠ صف في المرة');
    const cats = kind === 'cases' ? await this.categories(user.firmId) : new Map<string, string>();

    const parsed: ParsedRow[] = data.map((cells, idx) => {
      const values: Record<string, string> = {};
      headers.forEach((h, i) => (values[h] = (cells[i] ?? '').trim()));
      const errors: string[] = [];
      if (kind === 'cases') {
        if (!values['رقم القضية']) errors.push('رقم القضية مطلوب');
        if (!/^\d{4}$/.test(values['السنة'] ?? '')) errors.push('السنة لازم ٤ أرقام');
        if (!values['الموضوع']) errors.push('موضوع القضية مطلوب');
        if (!values['اسم الموكل']) errors.push('اسم الموكل مطلوب');
        const cat = values['التصنيف'];
        if (cat && !cats.has(cat)) errors.push(`تصنيف غير معروف: ${cat}`);
      } else {
        if (!values['الاسم']) errors.push('الاسم مطلوب');
        if (!values['الهاتف']) errors.push('الهاتف مطلوب');
      }
      return { row: idx + 2, values, errors };
    });

    return {
      kind,
      total: parsed.length,
      valid: parsed.filter((p) => !p.errors.length).length,
      invalid: parsed.filter((p) => p.errors.length).length,
      rows: parsed.slice(0, 200),
      categories: [...cats.keys()],
    };
  }

  async commit(user: AuthUser, kind: string, csv: string, meta: RequestMeta) {
    const preview = await this.preview(user, kind, csv);
    if (preview.invalid > 0) throw new BadRequestException(`فيه ${preview.invalid} صف فيه أخطاء — صلّحهم الأول`);
    const cats = kind === 'cases' ? await this.categories(user.firmId) : new Map<string, string>();
    const fallbackCategory = kind === 'cases' ? await this.defaultCategory(user.firmId) : '';

    const result = await this.prisma.$transaction(async (tx) => {
      let createdClients = 0;
      let createdCases = 0;
      const skipped: string[] = [];
      for (const row of preview.rows) {
        const v = row.values;
        if (kind === 'clients') {
          const phone = v['الهاتف'];
          const dup = await tx.client.findFirst({ where: { firmId: user.firmId, primaryPhone: phone } });
          if (dup) { skipped.push(`صف ${row.row}: ${v['الاسم']} موجود بنفس الهاتف`); continue; }
          const fileNumber = await nextFileNumber(tx, user.firmId);
          await tx.client.create({
            data: {
              firmId: user.firmId,
              fileNumber,
              fullName: v['الاسم'],
              primaryPhone: phone,
              nationalId: v['الرقم القومي'] || null,
              governorate: v['المحافظة'] || null,
              address: v['العنوان'] || null,
              notes: v['ملاحظات'] || null,
              createdById: user.id,
            },
          });
          createdClients++;
        } else {
          const year = Number(v['السنة']);
          const number = v['رقم القضية'];
          const dup = await tx.case.findFirst({ where: { firmId: user.firmId, caseNumber: number, caseYear: year } });
          if (dup) { skipped.push(`صف ${row.row}: القضية ${number}/${year} موجودة`); continue; }
          const phone = v['هاتف الموكل'];
          let client = phone ? await tx.client.findFirst({ where: { firmId: user.firmId, primaryPhone: phone } }) : null;
          if (!client) {
            const fileNumber = await nextFileNumber(tx, user.firmId);
            client = await tx.client.create({
              data: { firmId: user.firmId, fileNumber, fullName: v['اسم الموكل'], primaryPhone: phone || '0000000000', createdById: user.id },
            });
            createdClients++;
          }
          const categoryId = (v['التصنيف'] ? cats.get(v['التصنيف']) : undefined) ?? fallbackCategory;
          const created = await tx.case.create({
            data: {
              firmId: user.firmId,
              internalNumber: `INT-${year}-${String(await tx.case.count({ where: { firmId: user.firmId } }) + 1).padStart(4, '0')}-${Math.floor(Math.random() * 900 + 100)}`,
              caseNumber: number,
              caseYear: year,
              subject: v['الموضوع'],
              categoryId,
              registeredAt: v['تاريخ القيد'] ? new Date(v['تاريخ القيد']) : new Date(),
              status: 'NEW',
              createdById: user.id,
              responsibleLawyerId: user.id,
            },
          });
          await tx.caseParty.create({
            data: { caseId: created.id, role: 'CLIENT', name: v['اسم الموكل'], clientId: client.id, isPrimary: true },
          });
          if (v['الخصم']) {
            await tx.caseParty.create({ data: { caseId: created.id, role: 'OPPONENT', name: v['الخصم'] } });
          }
          createdCases++;
        }
      }
      return { createdClients, createdCases, skipped };
    });

    await this.audit.log(this.prisma, user, meta, {
      action: 'import.completed',
      entityType: 'Import',
      entityId: kind,
      after: { kind, total: preview.total, ...result },
    });
    return { ok: true, ...result };
  }
}
