/**
 * بيانات تجريبية كاملة — كلها خيالية وموسومة بوضوح.
 *
 * الاستخدام (بعد seed الأساسي):
 *   PGLITE_DIR=.pglite npx tsx database/seeds/demo.ts
 *   DATABASE_URL=postgresql://... DOCUMENT_STORAGE_DIR=/var/hamzza-demo/documents npx tsx database/seeds/demo.ts
 *
 * - كل الأسماء والأرقام خيالية. مفيش أي بيانات لشخص حقيقي.
 * - كل موكل اسمه بيبدأ بـ«موكل تجريبي» وكل قضية ملاحظتها بتقول إنها بيانات عرض.
 * - idempotent: لو البيانات موجودة، السكربت بيخرج من غير ما يكررها.
 * - مفيش أي خدمة خارجية: مفيش SMTP ولا SMS ولا سحابة. المستندات بتتولد PDF محليًا.
 */
import { PrismaClient } from '@prisma/client';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import * as bcrypt from 'bcryptjs';

function makeClient() {
  if (process.env.PGLITE_DIR) {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PGlite } = require('@electric-sql/pglite');
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PrismaPGlite } = require('pglite-prisma-adapter');
    return new PrismaClient({ adapter: new PrismaPGlite(new PGlite(process.env.PGLITE_DIR)) } as any);
  }
  return new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
}

const STORAGE = process.env.DOCUMENT_STORAGE_DIR ?? join(process.cwd(), '.storage', 'documents');
const MARK = 'بيانات تجريبية';

const CLIENTS = [
  { fullName: 'موكل تجريبي — أحمد سعيد', primaryPhone: '01000000001', type: 'INDIVIDUAL', city: 'مدينة خيالية' },
  { fullName: 'موكل تجريبي — منى إبراهيم', primaryPhone: '01000000002', type: 'INDIVIDUAL', city: 'مدينة خيالية' },
  { fullName: 'موكل تجريبي — شركة النور للتجارة', primaryPhone: '01000000003', type: 'COMPANY', city: 'مدينة خيالية' },
  { fullName: 'موكل تجريبي — كريم فؤاد', primaryPhone: '01000000004', type: 'INDIVIDUAL', city: 'مدينة خيالية' },
  { fullName: 'موكل تجريبي — هدى مصطفى', primaryPhone: '01000000005', type: 'INDIVIDUAL', city: 'مدينة خيالية' },
  { fullName: 'موكل تجريبي — مؤسسة الدلتا للمقاولات', primaryPhone: '01000000006', type: 'COMPANY', city: 'مدينة خيالية' },
];

const CASES = [
  { title: 'نزاع تجاري — مطالبة بمبلغ', categoryKey: 'civil', courtName: 'محكمة المنصورة الابتدائية', status: 'IN_PROGRESS' },
  { title: 'دعوى تعويض عن إصابة', categoryKey: 'civil', courtName: 'محكمة المنصورة الابتدائية', status: 'IN_PROGRESS' },
  { title: 'قضية أسرة — نفقة', categoryKey: 'family', courtName: 'محكمة الأسرة بالمنصورة', status: 'IN_PROGRESS' },
  { title: 'طعن بالنقض — حكم تجاري', categoryKey: 'civil', courtName: 'محكمة النقض', status: 'STRUCK_OFF' },
  { title: 'قضية عمالية — فصل تعسفي', categoryKey: 'labor', courtName: 'محكمة المنصورة الابتدائية', status: 'IN_PROGRESS' },
  { title: 'تحرير عقد بيع', categoryKey: 'civil', courtName: 'محكمة المنصورة الابتدائية', status: 'IN_PROGRESS' },
];

/** PDF بسيط بسطرين — المستندات التجريبية مش محتاجة أكتر. */
async function makePdf(title: string, body: string): Promise<Buffer> {
  const { PDFDocument, StandardFonts } = require('pdf-lib');
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const page = pdf.addPage([595, 842]);
  page.drawText(title, { x: 50, y: 780, size: 16, font });
  page.drawText(body, { x: 50, y: 740, size: 10, font });
  page.drawText('DEMO DATA — HAMZZA LAW', { x: 50, y: 60, size: 9, font });
  return Buffer.from(await pdf.save());
}

async function main() {
  const prisma = makeClient();
  const firm = await prisma.firm.findFirst();
  if (!firm) throw new Error('شغّل seed الأساسي الأول: npx tsx database/seeds/seed.ts');

  // --reset بيمسح بيانات العرض القديمة (ناقصة أو كاملة) قبل ما يعيد بناءها
  if (process.argv.includes('--reset')) {
    const demoCases = await prisma.case.findMany({ where: { firmId: firm.id, internalNumber: { startsWith: 'DEMO-' } }, select: { id: true } });
    const caseIdsToClear = demoCases.map((c) => c.id);
    const demoDocs = await prisma.document.findMany({ where: { firmId: firm.id, title: { contains: MARK } }, select: { id: true } });
    const demoFees = await prisma.fee.findMany({ where: { firmId: firm.id, title: { contains: MARK } }, select: { id: true } });
    await prisma.documentVersion.deleteMany({ where: { documentId: { in: demoDocs.map((d) => d.id) } } });
    await prisma.document.deleteMany({ where: { id: { in: demoDocs.map((d) => d.id) } } });
    await prisma.payment.deleteMany({ where: { feeId: { in: demoFees.map((f) => f.id) } } });
    await prisma.fee.deleteMany({ where: { id: { in: demoFees.map((f) => f.id) } } });
    await prisma.task.deleteMany({ where: { firmId: firm.id, title: { contains: MARK } } });
    await prisma.caseSession.deleteMany({ where: { caseId: { in: caseIdsToClear } } });
    await prisma.calendarEvent.deleteMany({ where: { firmId: firm.id, title: { contains: MARK } } });
    await prisma.caseParty.deleteMany({ where: { caseId: { in: caseIdsToClear } } });
    await prisma.caseNote.deleteMany({ where: { caseId: { in: caseIdsToClear } } });
    await prisma.case.deleteMany({ where: { id: { in: caseIdsToClear } } });
    await prisma.client.deleteMany({ where: { firmId: firm.id, fullName: { startsWith: 'موكل تجريبي' } } });
    console.log('اتمسحت بيانات العرض القديمة');
  }

  const already = await prisma.case.findFirst({ where: { firmId: firm.id, internalNumber: { startsWith: 'DEMO-' } } });
  if (already) {
    console.log('البيانات التجريبية موجودة بالفعل — استخدم --reset لو عايز تعيد بناءها.');
    await prisma.$disconnect();
    return;
  }

  mkdirSync(STORAGE, { recursive: true });

  const [branch, categories, courts, docCategories, users] = await Promise.all([
    prisma.branch.findFirst({ where: { firmId: firm.id, isMain: true } }),
    prisma.caseCategory.findMany({ where: { firmId: firm.id } }),
    prisma.court.findMany({ where: { firmId: firm.id } }),
    prisma.documentCategory.findMany({ where: { firmId: firm.id } }),
    prisma.user.findMany({ where: { firmId: firm.id, deletedAt: null } }),
  ]);
  const lawyer = users.find((u) => u.jobTitle?.includes('محامي') || u.fullNameAr.includes('محامي')) ?? users[0];
  const admin = users[0];

  // موظف استقبال للتجربة (بيانات تجريبية واضحة)
  const existingDemo = await prisma.user.findFirst({ where: { firmId: firm.id, username: 'demo-lawyer' } });
  const demoLawyer = existingDemo ?? (await prisma.user.create({
    data: {
      firmId: firm.id,
      branchId: branch?.id,
      username: 'demo-lawyer',
      passwordHash: await bcrypt.hash('DemoLawyer@12345', 10),
      fullNameAr: 'محامي تجريبي',
      jobTitle: 'محامي',
      userRoles: { create: (await prisma.role.findMany({ where: { firmId: firm.id, key: 'LAWYER' } })).map((r) => ({ roleId: r.id })) },
    },
  }));

  const clientIds: string[] = [];
  for (const [i, c] of CLIENTS.entries()) {
    const created = await prisma.client.create({
      data: {
        firmId: firm.id,
        fileNumber: `DEMO-C-${String(i + 1).padStart(3, '0')}`,
        fullName: c.fullName,
        primaryPhone: c.primaryPhone,
        clientType: (c.type as any) ?? 'INDIVIDUAL',
        governorate: c.city,
        notes: MARK,
      },
    });
    clientIds.push(created.id);
  }

  const now = new Date();
  const caseIds: string[] = [];
  for (const [i, c] of CASES.entries()) {
    const category = categories.find((x) => x.key === c.categoryKey) ?? categories[0];
    const court = courts.find((x) => x.name === c.courtName) ?? courts[0];
    const year = new Date().getFullYear();
    const created = await prisma.case.create({
      data: {
        firmId: firm.id,
        internalNumber: `DEMO-${year}-${String(i + 1).padStart(4, '0')}`,
        caseNumber: String(1000 + i),
        caseYear: year,
        categoryId: category.id,
        courtId: court?.id,
        subject: c.title,
        registeredAt: new Date(now.getTime() - (i + 1) * 20 * 86400000),
        status: c.status as any,
        responsibleLawyerId: i % 2 === 0 ? demoLawyer.id : lawyer?.id,
        notes: `${MARK} — قضية للعرض فقط، مفيش أي طرف حقيقي.`,
      },
    });
    caseIds.push(created.id);

    await prisma.caseParty.create({
      data: {
        caseId: created.id,
        clientId: clientIds[i % clientIds.length],
        name: CLIENTS[i % CLIENTS.length].fullName,
        role: 'CLIENT' as any,
        legalCapacity: 'أصيل',
        isPrimary: true,
      },
    });
    await prisma.caseParty.create({
      data: { caseId: created.id, name: `خصم تجريبي ${i + 1}`, role: 'OPPONENT' as any, legalCapacity: 'أصيل' },
    });
    await prisma.caseNote.create({
      data: { caseId: created.id, body: `${MARK}: ملاحظة داخلية على القضية.`, isInternal: true, createdById: admin?.id },
    });
  }

  // جلسات: ماضية بقرارات، وقادمة بدون قرار
  let sessionCount = 0;
  for (const [i, caseId] of caseIds.entries()) {
    for (const offsetDays of [-30, 14]) {
      const startsAt = new Date(now.getTime() + offsetDays * 86400000);
      startsAt.setHours(10 + (i % 4), 0, 0, 0);
      const event = await prisma.calendarEvent.create({
        data: {
          firmId: firm.id,
          caseId,
          title: `جلسة ${MARK}`,
          type: 'COURT_SESSION' as any,
          startsAt,
          endsAt: new Date(startsAt.getTime() + 3600000),
          allDay: false,
          location: 'قاعة المحكمة',
          lawyerId: demoLawyer.id,
        },
      });
      const past = offsetDays < 0;
      await prisma.caseSession.create({
        data: {
          caseId,
          calendarEventId: event.id,
          lawyerId: demoLawyer.id,
          attendanceStatus: past ? 'ATTENDED' : 'PENDING',
          decisionType: past ? (i % 3 === 0 ? 'ADJOURNED' : 'RESERVED_FOR_JUDGMENT') : null,
          whatHappened: past ? `${MARK}: مرافعة وطلب تأجيل.` : null,
        },
      });
      if (past) {
        const session = await prisma.caseSession.findFirst({ where: { calendarEventId: event.id } });
        if (session) {
          await prisma.sessionDecision.create({
            data: {
              sessionId: session.id,
              decisionType: (i % 3 === 0 ? 'ADJOURNED' : 'RESERVED_FOR_JUDGMENT') as any,
              reason: i % 3 === 0 ? 'للمرافعة' : null,
              notes: `${MARK}: مرافعة أمام المحكمة.`,
              createdById: demoLawyer.id,
            },
          });
        }
      }
      sessionCount += 1;
    }
  }

  // مالية: أتعاب + مصاريف + دفعات
  const fees = [
    { kind: 'FEE', title: 'أتعاب المرافعة', amount: 25000, status: 'PARTIAL' },
    { kind: 'FEE', title: 'أتعاب استئناف', amount: 12000, status: 'PENDING' },
    { kind: 'EXPENSE', title: 'رسوم قضائية', amount: 1400, status: 'PAID' },
    { kind: 'FEE', title: 'أتعاب استشارة', amount: 5000, status: 'PAID' },
  ];
  let receipt = await prisma.payment.count({ where: { firmId: firm.id } });
  for (const [i, f] of fees.entries()) {
    const fee = await prisma.fee.create({
      data: {
        firmId: firm.id,
        caseId: caseIds[i % caseIds.length],
        clientId: clientIds[i % clientIds.length],
        kind: f.kind,
        title: `${f.title} (${MARK})`,
        amount: f.amount,
        status: f.status as any,
        createdById: admin?.id,
      },
    });
    if (f.status !== 'PENDING') {
      receipt += 1;
      await prisma.payment.create({
        data: {
          firmId: firm.id,
          feeId: fee.id,
          amount: f.status === 'PAID' ? f.amount : Math.round(f.amount / 2),
          method: 'CASH',
          receiptNo: `R-${new Date().getFullYear()}-${String(receipt).padStart(4, '0')}`,
          createdById: admin?.id,
        },
      });
    }
  }

  // مهام
  for (const [i, caseId] of caseIds.entries()) {
    await prisma.task.create({
      data: {
        firmId: firm.id,
        caseId,
        title: `${MARK}: تجهيز مذكرة ${i + 1}`,
        description: 'مهمة للعرض فقط',
        assigneeId: demoLawyer.id,
        status: (i % 3 === 0 ? 'COMPLETED' : i % 3 === 1 ? 'IN_PROGRESS' : 'NEW') as any,
        dueDate: new Date(now.getTime() + (i - 2) * 86400000),
        createdById: admin?.id,
      },
    });
  }

  // مستندات: PDF حقيقي على القرص + سجل في الداتابيز
  let docs = 0;
  for (const [i, caseId] of caseIds.slice(0, 4).entries()) {
    // خط الـPDF الافتراضي لاتيني، فالنص جوه الملف بالإنجليزي (الاسم العربي في سجل المستند)
    const pdf = await makePdf(`DEMO DOCUMENT ${i + 1}`, 'Fictional demo content for showcase purposes only.');
    const key = randomUUID();
    writeFileSync(join(STORAGE, key), pdf, { mode: 0o600 });
    const doc = await prisma.document.create({
      data: {
        firmId: firm.id,
        caseId,
        categoryId: docCategories[i % docCategories.length]?.id,
        title: `${MARK}: عقد / مذكرة ${i + 1}`,
        fileName: `demo-${i + 1}.pdf`,
        mimeType: 'application/pdf',
        byteSize: pdf.length,
        storageKey: key,
        checksum: createHash('sha256').update(pdf).digest('hex'),
        uploadedById: admin?.id,
        visibleToClient: i === 0,
      },
    });
    await prisma.documentVersion.create({
      data: { documentId: doc.id, version: 1, storageKey: key, fileName: doc.fileName, mimeType: 'application/pdf', byteSize: pdf.length, uploadedById: admin?.id },
    });
    docs += 1;
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        clients: clientIds.length,
        cases: caseIds.length,
        sessions: sessionCount,
        documents: docs,
        demoLogin: { username: 'demo-lawyer', password: 'DemoLawyer@12345' },
        note: 'كل البيانات خيالية وموسومة بكلمة «بيانات تجريبية»',
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

main().catch(async (e) => {
  console.error('demo seed failed:', e?.message ?? e);
  process.exit(1);
});
