import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';

(async () => {
  const pg = new PGlite();
  const sql = readFileSync('database/migrations/0001_init/migration.sql', 'utf8');
  await pg.exec(sql);
  const prisma = new PrismaClient({ adapter: new PrismaPGlite(pg) });
  const firm = await prisma.firm.create({ data: { name: 'T', nameAr: 'تجربة', slug: 't' } });
  const cat = await prisma.caseCategory.create({ data: { firmId: firm.id, key: 'civil', nameAr: 'مدني' } });
  const c = await prisma.client.create({ data: { firmId: firm.id, fileNumber: 'C-1', fullName: 'أحمد', primaryPhone: '0100' } });
  const cs = await prisma.case.create({ data: { firmId: firm.id, internalNumber: 'H-1', caseNumber: '125', caseYear: 2025, categoryId: cat.id, subject: 'نزاع', registeredAt: new Date('2026-01-01'), parties: { create: [{ clientId: c.id, name: 'أحمد', role: 'CLIENT', isPrimary: true }] } } });
  const ev = await prisma.calendarEvent.create({ data: { firmId: firm.id, type: 'COURT_SESSION', title: 'جلسة', startsAt: new Date('2026-12-22T09:00:00Z'), caseId: cs.id } });
  const s = await prisma.caseSession.create({ data: { caseId: cs.id, calendarEventId: ev.id } });
  console.log('ok', cs.id, s.id, (await prisma.case.findMany({ include: { parties: true, sessions: { include: { calendarEvent: true } } } })).length);
  await prisma.$disconnect();
})();
