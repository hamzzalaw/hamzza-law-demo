import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { AuthUser, caseScope } from '../common/types';
import { cairoDateKey } from '../common/time';

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function arDate(d?: Date | null): string {
  if (!d) return '—';
  return new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(d);
}

const STATUS_AR: Record<string, string> = {
  NEW: 'جديدة', IN_PROGRESS: 'متداولة', ADJOURNED: 'مؤجلة', AT_EXPERTS: 'أمام الخبراء',
  RESERVED_FOR_JUDGMENT: 'محجوزة للحكم', SUSPENDED: 'موقوفة', STRUCK_OFF: 'مشطوبة',
  JUDGMENT_ISSUED: 'صدر فيها حكم', APPEAL: 'استئناف', CASSATION: 'نقض', EXECUTION: 'تنفيذ',
  COMPLETED: 'منتهية', ARCHIVED: 'مؤرشفة',
};

/** تقرير القضايا كملف Excel 2003 XML — بيفتح في Excel وGoogle Sheets بدون مكتبات. */
@Injectable()
export class ReportsExportService {
  constructor(private prisma: PrismaService) {}

  private async rows(user: AuthUser, query: any) {
    const from = query?.from ? new Date(query.from) : null;
    const to = query?.to ? new Date(query.to) : null;
    const cases = await this.prisma.case.findMany({
      where: {
        firmId: user.firmId,
        deletedAt: null,
        ...caseScope(user),
        ...(from || to ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
      },
      include: {
        category: { select: { nameAr: true } },
        court: { select: { name: true } },
        parties: { where: { role: 'CLIENT' }, select: { name: true } },
        responsibleLawyer: { select: { fullNameAr: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 2000,
    });
    return cases.map((c) => ({
      caseNumber: `${c.caseNumber} / ${c.caseYear}`,
      client: c.parties.map((p) => p.name).join('، ') || '—',
      category: c.category?.nameAr ?? '—',
      court: c.court?.name ?? '—',
      status: STATUS_AR[c.status] ?? c.status,
      lawyer: c.responsibleLawyer?.fullNameAr ?? '—',
      created: arDate(c.createdAt),
      notes: c.notes ?? '',
    }));
  }

  async casesXls(user: AuthUser, query: any): Promise<string> {
    const rows = await this.rows(user, query);
    const headers = ['رقم القضية', 'الموكل', 'النوع', 'المحكمة', 'الحالة', 'المحامي المسؤول', 'تاريخ الفتح', 'ملاحظات'];
    const cell = (v: string) => `<Cell><Data ss:Type="String">${esc(v)}</Data></Cell>`;
    const body = rows.map((r) => `<Row>${Object.values(r).map((v) => cell(String(v))).join('')}</Row>`).join('\n');
    return `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
  <Styles>
    <Style ss:ID="hdr"><Font ss:Bold="1"/><Interior ss:Color="#F1EDE1" ss:Pattern="Solid"/></Style>
  </Styles>
  <Worksheet ss:Name="القضايا">
    <Table ss:RightToLeft="1">
      <Row>${headers.map((h) => `<Cell ss:StyleID="hdr"><Data ss:Type="String">${esc(h)}</Data></Cell>`).join('')}</Row>
${body}
    </Table>
  </Worksheet>
</Workbook>`;
  }

  /** صفحة HTML جاهزة للطباعة كـPDF — نفس هوية المكتب. */
  async summaryHtml(user: AuthUser, query: any): Promise<string> {
    const rows = await this.rows(user, query);
    const byStatus = new Map<string, number>();
    for (const r of rows) byStatus.set(r.status, (byStatus.get(r.status) ?? 0) + 1);
    const today = arDate(new Date());
    return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<title>تقرير القضايا</title>
<style>
  @page{size:A4;margin:14mm}
  body{font-family:"Segoe UI",Tahoma,sans-serif;color:#12233B;margin:0}
  h1{font-size:20px;margin:0 0 2px}
  .sub{color:#7C8797;font-size:11px;margin-bottom:12px}
  .sum{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
  .sum div{border:1px solid #E4DCC9;border-radius:8px;padding:6px 10px;font-size:11px;background:#F7F4EC}
  .sum b{display:block;font-size:15px}
  table{width:100%;border-collapse:collapse;font-size:10px}
  th,td{border:1px solid #E4DCC9;padding:5px 6px;text-align:right}
  th{background:#F1EDE1;color:#5A6270}
  tr{page-break-inside:avoid}
</style></head><body>
<h1>تقرير القضايا — مكتب النيل للمحاماة</h1>
<div class="sub">اتصدّر ${esc(today)} · عدد القضايا ${rows.length}</div>
<div class="sum">${[...byStatus.entries()].map(([k, v]) => `<div><b>${v}</b>${esc(k)}</div>`).join('')}</div>
<table><thead><tr><th>#</th><th>رقم القضية</th><th>الموكل</th><th>النوع</th><th>المحكمة</th><th>الحالة</th><th>المحامي</th><th>تاريخ الفتح</th></tr></thead>
<tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.caseNumber)}</td><td>${esc(r.client)}</td><td>${esc(r.category)}</td><td>${esc(r.court)}</td><td>${esc(r.status)}</td><td>${esc(r.lawyer)}</td><td>${esc(r.created)}</td></tr>`).join('')}</tbody></table>
</body></html>`;
  }
}
