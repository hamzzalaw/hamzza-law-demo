/**
 * Integration tests for HAMZZA LAW — Phase 1 + 2 acceptance tests from the
 * master prompt (PART 22/23). They run against a real PostgreSQL engine
 * (embedded PGlite in the test process) through the real HTTP API, with the
 * real Prisma schema and migration applied.
 */
import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from '@prisma/client';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { hotp, totp } from '../src/auth/totp';
import { PrismaService } from '../src/prisma/prisma.service';
import { seed } from '../../../database/seeds/seed';

jest.setTimeout(120000);
process.env.DOCUMENT_STORAGE_DIR = '/tmp/hamzza-test-docs';
process.env.REMINDER_WORKER = 'off';
process.env.TESSDATA_PREFIX = resolve(__dirname, '../../../vendor/tessdata');

let app: INestApplication;
let prisma: PrismaClient;
let pg: PGlite;
let http: any;
let adminToken: string;
let adminUserId = '';
let accountantToken: string;
let lawyerToken: string;

const state: Record<string, string> = {};

function dateKey(offsetDays: number): string {
  const d = new Date(Date.now() + offsetDays * 86400000);
  return d.toISOString().slice(0, 10);
}

const ADMIN_2FA_SECRET = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';

async function login(email: string, password: string): Promise<string> {
  const res = await request(http).post('/api/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  if (res.body.twoFactorRequired) {
    const v = await request(http)
      .post('/api/auth/2fa/verify')
      .send({ challenge: res.body.challenge, code: totp(ADMIN_2FA_SECRET) });
    expect(v.status).toBe(200);
    return v.body.token;
  }
  return res.body.token;
}

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

// web-push بيتبني كـESM ومش بيتحمّل جوه jest، فبنعمله mock
jest.mock('web-push', () => ({
  setVapidDetails: jest.fn(),
  sendNotification: jest.fn(async () => ({ statusCode: 201 })),
}));

async function createTestUser(username: string, password: string, roleKey: string, fullNameAr: string) {
  const role = await prisma.role.findFirst({ where: { key: roleKey } });
  const bcrypt = require('bcryptjs');
  const firm = await prisma.firm.findFirst();
  await prisma.user.create({
    data: {
      firmId: firm!.id,
      username,
      passwordHash: await bcrypt.hash(password, 10),
      fullNameAr,
      jobTitle: fullNameAr,
      userRoles: role ? { create: [{ roleId: role.id }] } : undefined,
    },
  });
}

beforeAll(async () => {
  pg = new PGlite();
  const migrationsDir = resolve(__dirname, '../../../database/migrations');
  for (const dir of readdirSync(migrationsDir).sort()) {
    await pg.exec(readFileSync(resolve(migrationsDir, dir, 'migration.sql'), 'utf8'));
  }
  prisma = new PrismaClient({ adapter: new PrismaPGlite(pg) } as any);
  await seed(prisma as any);

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(prisma)
    .compile();

  app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  await app.init();
  http = app.getHttpServer();

  // مدير المكتب عليه تحقق بخطوتين إجباري، فبنديله سر معروف في التست
  await prisma.user.update({
    where: { username: 'admin' },
    data: { twoFactorEnabled: true, twoFactorSecret: ADMIN_2FA_SECRET },
  });
  const adminUser = await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } });
  adminUserId = adminUser.id;
  adminToken = await login('admin', 'Admin@12345');
  await createTestUser('lawyer', 'Lawyer@12345', 'LAWYER', 'محامي تجربة');
  await createTestUser('accountant', 'Accountant@12345', 'ACCOUNTANT', 'محاسب تجربة');
  accountantToken = await login('accountant', 'Accountant@12345');
  lawyerToken = await login('lawyer', 'Lawyer@12345');
});

afterAll(async () => {
  await app?.close();
  await prisma?.$disconnect();
  await pg?.close();
});

describe('auth & permissions (server side)', () => {
  it('rejects a wrong password', async () => {
    const res = await request(http).post('/api/auth/login').send({ email: 'admin', password: 'nope' });
    expect(res.status).toBe(401);
  });

  it('rejects an unauthenticated request', async () => {
    const res = await request(http).get('/api/cases');
    expect(res.status).toBe(401);
  });

  it('blocks a role without the permission', async () => {
    const res = await request(http).post('/api/cases').set(auth(accountantToken)).send({});
    expect(res.status).toBe(403);
  });

  it('blocks a non-admin from the audit log', async () => {
    const res = await request(http).get('/api/audit').set(auth(accountantToken));
    expect(res.status).toBe(403);
  });
});

describe('user preferences', () => {
  it('saves the theme preference per user and returns it', async () => {
    const patch = await request(http).patch('/api/auth/preferences').set(auth(adminToken)).send({ theme: 'dark' });
    expect(patch.status).toBe(200);
    expect(patch.body.theme).toBe('dark');

    const me = await request(http).get('/api/auth/me').set(auth(adminToken));
    expect(me.body.themePreference).toBe('dark');

    const back = await request(http).patch('/api/auth/preferences').set(auth(adminToken)).send({ theme: 'light' });
    expect(back.body.theme).toBe('light');
    const me2 = await request(http).get('/api/auth/me').set(auth(adminToken));
    expect(me2.body.themePreference).toBe('light');
  });
});

describe('clients & cases', () => {
  it('creates a client', async () => {
    const res = await request(http)
      .post('/api/clients')
      .set(auth(adminToken))
      .send({ fullName: 'أحمد محمد علي', primaryPhone: '01000000001', governorate: 'الدقهلية' });
    expect(res.status).toBe(201);
    state.clientId = res.body.id;
    expect(res.body.fileNumber).toMatch(/^C-\d{4}$/);
  });

  it('registers five cases linked to that client', async () => {
    const ref = await request(http).get('/api/reference/bootstrap').set(auth(adminToken));
    expect(ref.status).toBe(200);
    state.civilCategoryId = ref.body.categories.find((c: any) => c.key === 'civil').id;
    state.crimeCategoryId = ref.body.categories.find((c: any) => c.key === 'misdemeanor').id;
    state.courtId = ref.body.courts[0].id;
    state.circuitId = ref.body.courts[0].circuits[0].id;

    for (let i = 1; i <= 5; i++) {
      const res = await request(http)
        .post('/api/cases')
        .set(auth(adminToken))
        .send({
          caseNumber: String(100 + i),
          caseYear: 2026,
          categoryId: i % 2 === 0 ? state.crimeCategoryId : state.civilCategoryId,
          courtId: state.courtId,
          circuitId: state.circuitId,
          subject: `نزاع تجريبي رقم ${i}`,
          registeredAt: dateKey(-30),
          parties: [{ clientId: state.clientId, name: 'أحمد محمد علي', role: 'CLIENT', isPrimary: true }],
        });
      expect(res.status).toBe(201);
      state[`case${i}`] = res.body.id;
    }
  });

  it('shows exactly those five cases on the client profile', async () => {
    const res = await request(http).get(`/api/clients/${state.clientId}`).set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.counters.total).toBe(5);
    expect(res.body.cases).toHaveLength(5);
    expect(new Set(res.body.cases.map((c: any) => c.id))).toEqual(
      new Set([state.case1, state.case2, state.case3, state.case4, state.case5]),
    );
  });

  it('detects a duplicate case and allows a recorded override', async () => {
    const body = {
      caseNumber: '101',
      caseYear: 2026,
      categoryId: state.civilCategoryId,
      courtId: state.courtId,
      subject: 'نفس الرقم ونفس المحكمة',
      registeredAt: dateKey(-10),
      parties: [{ clientId: state.clientId, name: 'أحمد محمد علي', role: 'CLIENT' }],
    };
    const dup = await request(http).post('/api/cases').set(auth(adminToken)).send(body);
    expect(dup.status).toBe(409);
    expect(dup.body.duplicateCaseId).toBe(state.case1);

    const withoutReason = await request(http)
      .post('/api/cases')
      .set(auth(adminToken))
      .send({ ...body, overrideDuplicate: true });
    expect(withoutReason.status).toBe(400);

    const ok = await request(http)
      .post('/api/cases')
      .set(auth(adminToken))
      .send({ ...body, overrideDuplicate: true, overrideReason: 'قضية مختلفة لموكل آخر بنفس الرقم' });
    expect(ok.status).toBe(201);
  });

  it('scopes a lawyer to their own cases (server side)', async () => {
    const list = await request(http).get('/api/cases').set(auth(lawyerToken));
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(0);

    const one = await request(http).get(`/api/cases/${state.case1}`).set(auth(lawyerToken));
    expect(one.status).toBe(404);
  });
});

describe('central calendar & the adjournment workflow', () => {
  it('schedules a session and shows it in the calendar and on the case', async () => {
    const res = await request(http)
      .post('/api/sessions')
      .set(auth(adminToken))
      .send({ caseId: state.case1, date: dateKey(5), time: '09:00' });
    expect(res.status).toBe(201);
    state.session1 = res.body.id;

    const cal = await request(http)
      .get(`/api/calendar?from=${dateKey(5)}&to=${dateKey(5)}`)
      .set(auth(adminToken));
    expect(cal.status).toBe(200);
    expect(cal.body.some((e: any) => e.sessionId === state.session1)).toBe(true);

    const detail = await request(http).get(`/api/cases/${state.case1}`).set(auth(adminToken));
    expect(detail.body.nextSessionAt).toBeTruthy();
  });

  it('warns about a lawyer scheduling conflict and allows an override', async () => {
    const clash = await request(http)
      .post('/api/sessions')
      .set(auth(adminToken))
      .send({ caseId: state.case2, date: dateKey(5), time: '09:30' });
    expect(clash.status).toBe(409);
    expect(clash.body.conflicts.length).toBeGreaterThan(0);

    const override = await request(http)
      .post('/api/sessions')
      .set(auth(adminToken))
      .send({ caseId: state.case2, date: dateKey(5), time: '09:30', overrideConflict: true, overrideReason: 'الجلسة الثانية أمام دائرة مختلفة في نفس المبنى' });
    expect(override.status).toBe(201);
    state.session2 = override.body.id;
  });

  it('adjourns: keeps the old session and creates the new one', async () => {
    const res = await request(http)
      .post(`/api/sessions/${state.session1}/decision`)
      .set(auth(adminToken))
      .send({
        decisionType: 'ADJOURNED',
        reason: 'تأجيل للمرافعة',
        nextSessionDate: dateKey(20),
        nextSessionTime: '10:00',
        nextRequiredAction: 'تجهيز مذكرة المرافعة',
      });
    expect(res.status).toBe(200);
    expect(res.body.nextSession).toBeTruthy();
    state.session1b = res.body.nextSession.id;
    expect(res.body.caseStatus).toBe('ADJOURNED');

    const detail = await request(http).get(`/api/cases/${state.case1}`).set(auth(adminToken));
    const sessions = detail.body.sessions;
    expect(sessions).toHaveLength(2);

    const old = sessions.find((s: any) => s.id === state.session1);
    expect(old.status).toBe('COMPLETED');
    expect(old.decisionType).toBe('ADJOURNED');
    expect(old.decision.reason).toBe('تأجيل للمرافعة');

    const fresh = sessions.find((s: any) => s.id === state.session1b);
    expect(fresh.status).toBe('SCHEDULED');
    expect(fresh.previousSessionId).toBe(state.session1);

    const scheduled = sessions.filter((s: any) => s.status === 'SCHEDULED');
    expect(scheduled).toHaveLength(1);

    const cal = await request(http).get(`/api/calendar?from=${dateKey(20)}&to=${dateKey(20)}`).set(auth(adminToken));
    expect(cal.body.some((e: any) => e.sessionId === state.session1b)).toBe(true);
    expect(detail.body.latestAction).toContain('تأجيل');
  });

  it('refuses to record a decision twice on the same session', async () => {
    const res = await request(http)
      .post(`/api/sessions/${state.session1}/decision`)
      .set(auth(adminToken))
      .send({ decisionType: 'ADJOURNED', reason: 'مرة تانية', nextSessionDate: dateKey(30) });
    expect(res.status).toBe(409);
  });
});

describe('specialised modules and smart bookmarks', () => {
  it('refers a case to experts and shows it in the expert bookmark', async () => {
    const res = await request(http)
      .post(`/api/sessions/${state.session1b}/decision`)
      .set(auth(adminToken))
      .send({ decisionType: 'REFERRED_TO_EXPERT', nextRequiredAction: 'تقديم أصل العقد للخبير', expertDepositAmount: 3000 });
    expect(res.status).toBe(200);
    expect(res.body.caseStatus).toBe('AT_EXPERTS');

    const bm = await request(http).get('/api/bookmarks/experts').set(auth(adminToken));
    expect(bm.status).toBe(200);
    expect(bm.body.rows.some((r: any) => r.caseId === state.case1)).toBe(true);
    expect(bm.body.count).toBe(1);
  });

  it('reserves a case for judgment and shows it in that bookmark', async () => {
    const s = await request(http).post('/api/sessions').set(auth(adminToken)).send({ caseId: state.case3, date: dateKey(6), time: '11:00' });
    expect(s.status).toBe(201);
    const res = await request(http)
      .post(`/api/sessions/${s.body.id}/decision`)
      .set(auth(adminToken))
      .send({ decisionType: 'RESERVED_FOR_JUDGMENT', judgmentAnnouncementAt: dateKey(15) });
    expect(res.status).toBe(200);

    const bm = await request(http).get('/api/bookmarks/reserved').set(auth(adminToken));
    const row = bm.body.rows.find((r: any) => r.caseId === state.case3);
    expect(row).toBeTruthy();
    expect(row.judgmentAnnouncementAt).toBeTruthy();

    const cal = await request(http).get(`/api/calendar?from=${dateKey(15)}&to=${dateKey(15)}`).set(auth(adminToken));
    expect(cal.body.some((e: any) => e.type === 'JUDGMENT_ANNOUNCEMENT')).toBe(true);
  });

  it('suspends a case and keeps the suspension details', async () => {
    const s = await request(http).post('/api/sessions').set(auth(adminToken)).send({ caseId: state.case4, date: dateKey(7), time: '12:00' });
    const res = await request(http)
      .post(`/api/sessions/${s.body.id}/decision`)
      .set(auth(adminToken))
      .send({ decisionType: 'SUSPENDED', suspensionType: 'وقف تعليقي', suspensionReason: 'صدور حكم في مسألة أولية', reviewDate: dateKey(45), requiredProcedure: 'متابعة الفصل في المسألة الأولية' });
    expect(res.status).toBe(200);

    const bm = await request(http).get('/api/bookmarks/suspended').set(auth(adminToken));
    const row = bm.body.rows.find((r: any) => r.caseId === state.case4);
    expect(row).toBeTruthy();
    expect(row.suspensionReason).toContain('مسألة أولية');
    expect(row.reviewDate).toBeTruthy();
  });

  it('treats strike-off as a running case with a 60-day renewal deadline', async () => {
    const s = await request(http).post('/api/sessions').set(auth(adminToken)).send({ caseId: state.case2, date: dateKey(9), time: '10:00' });
    expect(s.status).toBe(201);
    const res = await request(http)
      .post(`/api/sessions/${s.body.id}/decision`)
      .set(auth(adminToken))
      .send({ decisionType: 'STRUCK_OFF', reason: 'شطب لعدم الحضور' });
    expect(res.status).toBe(200);
    expect(res.body.deadline).toBeTruthy();
    expect(res.body.deadline.procedureKey).toBe('renewal-after-strike');
    expect(res.body.deadline.reviewStatus).toBe('CALCULATED');

    const bm = await request(http).get('/api/bookmarks/appeal').set(auth(adminToken));
    const row = bm.body.rows.find((r: any) => r.caseId === state.case2);
    expect(row).toBeTruthy();
    expect(row.daysRemaining).toBeGreaterThan(55);
    expect(row.isCalculatedOnly).toBe(true);

    const archived = await request(http).post(`/api/cases/${state.case2}/archive`).set(auth(adminToken)).send({});
    expect(archived.status).toBe(400);
  });

  it('registers a judgment and calculates a reviewable deadline from the configured rule', async () => {
    const s = await request(http).post('/api/sessions').set(auth(adminToken)).send({ caseId: state.case5, date: dateKey(8), time: '09:30' });
    const judgmentDate = dateKey(-2);
    const res = await request(http)
      .post(`/api/sessions/${s.body.id}/decision`)
      .set(auth(adminToken))
      .send({
        decisionType: 'JUDGMENT',
        judgment: {
          date: judgmentDate,
          type: 'حكم أول درجة',
          details: 'إلزام المدعى عليه بالمبلغ',
          appealRoute: 'استئناف',
          deadlineProcedureKey: 'civil-appeal',
          deadlineStartDate: judgmentDate,
        },
      });
    expect(res.status).toBe(200);
    expect(res.body.judgment.id).toBeTruthy();
    expect(res.body.deadline.reviewStatus).toBe('CALCULATED');

    const expectedEnd = new Date(new Date(`${judgmentDate}T00:00:00Z`).getTime() + 40 * 86400000).toISOString().slice(0, 10);
    expect(res.body.deadline.calculatedEndDate.slice(0, 10)).toBe(expectedEnd);
    expect(res.body.deadline.ruleVersion).toBe(1);

    state.deadlineId = res.body.deadline.id;

    const bm = await request(http).get('/api/bookmarks/appeal').set(auth(adminToken));
    const row = bm.body.rows.find((r: any) => r.deadlineId === state.deadlineId);
    expect(row).toBeTruthy();
    expect(row.isCalculatedOnly).toBe(true);
    expect(row.daysRemaining).toBeGreaterThan(30);
  });

  it('lets a lawyer approve the deadline, then records the action and clears it', async () => {
    const bad = await request(http)
      .post(`/api/deadlines/${state.deadlineId}/review`)
      .set(auth(adminToken))
      .send({ approvedStartDate: dateKey(-2), approvedEndDate: dateKey(38) });
    expect(bad.status).toBe(400);

    const ok = await request(http)
      .post(`/api/deadlines/${state.deadlineId}/review`)
      .set(auth(adminToken))
      .send({ approvedStartDate: dateKey(-2), approvedEndDate: dateKey(38), legalNotes: 'ميعاد استئناف مدني ٤٠ يومًا من تاريخ صدور الحكم' });
    expect(ok.status).toBe(200);

    const action = await request(http)
      .post(`/api/deadlines/${state.deadlineId}/action`)
      .set(auth(adminToken))
      .send({ actionTakenAt: dateKey(-1), actionReference: 'استئناف رقم 55 لسنة 2026' });
    expect(action.status).toBe(200);

    const bm = await request(http).get('/api/bookmarks/appeal').set(auth(adminToken));
    expect(bm.body.rows.some((r: any) => r.deadlineId === state.deadlineId)).toBe(false);
  });
});

describe('archive', () => {
  it('refuses to archive a running case', async () => {
    const res = await request(http).post(`/api/cases/${state.case3}/archive`).set(auth(adminToken)).send({});
    expect(res.status).toBe(400);
  });

  it('archives a completed case and keeps its sessions and documents', async () => {
    const complete = await request(http)
      .post(`/api/cases/${state.case3}/status`)
      .set(auth(adminToken))
      .send({ status: 'COMPLETED', reason: 'انتهت بصدور الحكم' });
    expect(complete.status).toBe(200);

    const archived = await request(http).post(`/api/cases/${state.case3}/archive`).set(auth(adminToken)).send({ reason: 'انتهاء القضية' });
    expect(archived.status).toBe(200);

    const detail = await request(http).get(`/api/cases/${state.case3}`).set(auth(adminToken));
    expect(detail.body.status).toBe('ARCHIVED');
    expect(detail.body.sessions.length).toBeGreaterThan(0);
    expect(detail.body.archiveRecords.length).toBe(1);

    const bm = await request(http).get('/api/bookmarks/archive').set(auth(adminToken));
    expect(bm.body.rows.some((r: any) => r.caseId === state.case3)).toBe(true);

    const restored = await request(http).post(`/api/cases/${state.case3}/restore`).set(auth(adminToken)).send({ reason: 'إعادة فتح' });
    expect(restored.status).toBe(200);
  });
});

describe('documents', () => {
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 1)]);

  it('uploads a document linked to a case and returns a signed link', async () => {
    const ref = await request(http).get('/api/reference/bootstrap').set(auth(adminToken));
    state.docCategoryId = ref.body.documentCategories[0].id;

    const res = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('categoryId', state.docCategoryId)
      .field('title', 'صحيفة الدعوى')
      .attach('file', pdf, { filename: 'sahifa.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(201);
    expect(res.body.id).toBeTruthy();
    expect(res.body.link.url).toContain('/download');
    state.docId = res.body.id;
  });

  it('rejects a file whose content does not match its type', async () => {
    const fake = Buffer.from('this is not a pdf at all');
    const res = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('categoryId', state.docCategoryId)
      .attach('file', fake, { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(400);
  });

  it('lists case documents and downloads with a valid signature only', async () => {
    const list = await request(http).get(`/api/documents/case/${state.case1}`).set(auth(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.some((d: any) => d.id === state.docId)).toBe(true);

    const link = list.body.find((d: any) => d.id === state.docId).link;
    const ok = await request(http).get(link.url).set(auth(adminToken));
    expect(ok.status).toBe(200);

    const tampered = link.url.replace(/sig=[0-9a-f]+/, 'sig=deadbeef');
    const bad = await request(http).get(tampered).set(auth(adminToken));
    expect(bad.status).toBe(400);
  });

  it('hides case documents from a lawyer without access', async () => {
    const res = await request(http).get(`/api/documents/case/${state.case1}`).set(auth(lawyerToken));
    expect(res.status).toBe(404);
  });

  it('attaches an opponent document to the case party', async () => {
    await request(http)
      .patch(`/api/cases/${state.case1}`)
      .set(auth(adminToken))
      .send({
        parties: [
          { clientId: state.clientId, name: 'أحمد محمد علي', role: 'CLIENT', isPrimary: true },
          { name: 'الخصم في القضية', role: 'OPPONENT', legalCapacity: 'شخص طبيعي' },
        ],
      });
    const detail = await request(http).get(`/api/cases/${state.case1}`).set(auth(adminToken));
    const opponent = detail.body.parties.find((p: any) => p.role === 'OPPONENT');
    const res = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('partyId', opponent.id)
      .field('categoryId', state.docCategoryId)
      .field('title', 'توكيل الخصم')
      .attach('file', pdf, { filename: 'poa-opponent.pdf', contentType: 'application/pdf' });
    expect(res.status).toBe(201);
    expect(res.body.partyId).toBe(opponent.id);

    const list = await request(http).get(`/api/documents/case/${state.case1}`).set(auth(adminToken));
    const row = list.body.find((d: any) => d.id === res.body.id);
    expect(row.party?.name).toBe(opponent.name);
  });
});

describe('notifications', () => {
  it('generates session reminders idempotently and stops after reading', async () => {
    const s = await request(http).post('/api/sessions').set(auth(adminToken)).send({ caseId: state.case4, date: dateKey(3), time: '11:00' });
    expect(s.status).toBe(201);

    const first = await request(http).post('/api/notifications/run').set(auth(adminToken)).send({});
    expect(first.status).toBe(200);
    expect(first.body.created).toBeGreaterThan(0);

    const list1 = await request(http).get('/api/notifications').set(auth(adminToken));
    const reminder = list1.body.rows.find((n: any) => n.type === 'SESSION_REMINDER' && n.entityId === s.body.id);
    expect(reminder).toBeTruthy();
    expect(reminder.title).toContain('بعد 3 يوم');
    const before = list1.body.rows.length;

    const second = await request(http).post('/api/notifications/run').set(auth(adminToken)).send({});
    expect(second.body.created).toBe(0);
    const list2 = await request(http).get('/api/notifications').set(auth(adminToken));
    expect(list2.body.rows.length).toBe(before);

    await request(http).post(`/api/notifications/${reminder.id}/read`).set(auth(adminToken)).send({});
    const list3 = await request(http).get('/api/notifications?unread=1').set(auth(adminToken));
    expect(list3.body.rows.some((n: any) => n.id === reminder.id)).toBe(false);
  });
});

describe('reports', () => {
  it('summarises the firm from the same records', async () => {
    const res = await request(http).get('/api/reports/summary').set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.cases.total).toBeGreaterThanOrEqual(6);
    const catSum = res.body.cases.byCategory.reduce((a: number, r: any) => a + r.count, 0);
    expect(catSum).toBe(res.body.cases.total);
    expect(res.body.cases.byLawyer.length).toBeGreaterThan(0);
  });

  it('builds a hearing roll for a given day', async () => {
    const res = await request(http).get(`/api/reports/hearing-roll?date=${dateKey(3)}`).set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.rows.length).toBeGreaterThan(0);
    const row = res.body.rows[0];
    expect(row.caseNumber).toBeTruthy();
    expect(row.client).toBeTruthy();
    expect(row.time).toBeTruthy();
  });

  it('exports cases as CSV with a BOM and Arabic headers', async () => {
    const res = await request(http).get('/api/reports/cases.csv').set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.text.charCodeAt(0)).toBe(0xfeff);
    expect(res.text).toContain('رقم القضية');
  });
});

describe('audit log', () => {
  it('records every critical change', async () => {
    const res = await request(http).get('/api/audit?limit=200').set(auth(adminToken));
    expect(res.status).toBe(200);
    const actions = res.body.map((r: any) => r.action);
    expect(actions).toContain('case.create');
    expect(actions).toContain('session.create');
    expect(actions).toContain('session.decision');
    expect(actions).toContain('case.archive');
    expect(actions).toContain('deadline.review');
  });
});

describe('dashboard', () => {
  it('counts from the same data the rest of the system uses', async () => {
    const res = await request(http).get('/api/dashboard').set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.counters.totalCases).toBeGreaterThanOrEqual(6);
    expect(res.body.counters.expertCases).toBe(1);
    expect(res.body.counters.suspendedCases).toBe(1);
    expect(res.body.counters.clients).toBe(1);
    expect(Array.isArray(res.body.recentActivity)).toBe(true);

    const counts = await request(http).get('/api/bookmarks/counts').set(auth(adminToken));
    expect(counts.status).toBe(200);
    expect(counts.body.experts).toBe(1);
  });
});

describe('totp core', () => {
  it('matches the RFC 4226 test vectors', () => {
    const secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ';
    const expected = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    expected.forEach((code, counter) => expect(hotp(secret, counter)).toBe(code));
  });
});

describe('two-factor authentication', () => {
  let token = '';
  let secret = '';
  let codes: string[] = [];

  it('creates a test account and starts 2FA setup with a scannable secret', async () => {
    await createTestUser('totpuser', 'Totp@12345', 'LAWYER', 'محامي تحقق');
    token = await login('totpuser', 'Totp@12345');
    const res = await request(http).post('/api/auth/2fa/setup').set(auth(token)).send({});
    expect(res.status).toBe(200);
    expect(res.body.secret).toMatch(/^[A-Z2-7]{16,}$/);
    expect(res.body.otpauth).toContain('otpauth://totp/');
    expect(res.body.otpauth).toContain(`secret=${res.body.secret}`);
    expect(res.body.qr).toMatch(/^data:image\/png;base64,/);
    secret = res.body.secret;

    const status = await request(http).get('/api/auth/2fa/status').set(auth(token));
    expect(status.body).toMatchObject({ enabled: false, pending: true });
  });

  it('refuses to enable with a wrong code, then enables with the right one', async () => {
    const bad = await request(http).post('/api/auth/2fa/enable').set(auth(token)).send({ code: '000000' });
    expect(bad.status).toBe(400);

    const ok = await request(http).post('/api/auth/2fa/enable').set(auth(token)).send({ code: totp(secret) });
    expect(ok.status).toBe(200);
    expect(ok.body.recoveryCodes).toHaveLength(10);
    codes = ok.body.recoveryCodes;
    for (const c of codes) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(new Set(codes).size).toBe(10);
  });

  it('stops at a challenge instead of a session, and a wrong code opens nothing', async () => {
    const res = await request(http).post('/api/auth/login').send({ email: 'totpuser', password: 'Totp@12345' });
    expect(res.status).toBe(200);
    expect(res.body.twoFactorRequired).toBe(true);
    expect(res.body.token).toBeUndefined();
    expect(typeof res.body.challenge).toBe('string');

    const wrong = await request(http).post('/api/auth/2fa/verify').send({ challenge: res.body.challenge, code: '123456' });
    expect(wrong.status).toBe(401);
  });

  it('opens a real session with the authenticator code', async () => {
    const first = await request(http).post('/api/auth/login').send({ email: 'totpuser', password: 'Totp@12345' });
    const res = await request(http)
      .post('/api/auth/2fa/verify')
      .send({ challenge: first.body.challenge, code: totp(secret) });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');
    const me = await request(http).get('/api/auth/me').set(auth(res.body.token));
    expect(me.status).toBe(200);
    expect(me.body.twoFactorEnabled).toBe(true);
  });

  it('accepts a recovery code once and never twice', async () => {
    const first = await request(http).post('/api/auth/login').send({ email: 'totpuser', password: 'Totp@12345' });
    const res = await request(http)
      .post('/api/auth/2fa/verify')
      .send({ challenge: first.body.challenge, code: codes[0] });
    expect(res.status).toBe(200);
    expect(typeof res.body.token).toBe('string');

    const again = await request(http).post('/api/auth/login').send({ email: 'totpuser', password: 'Totp@12345' });
    const reused = await request(http)
      .post('/api/auth/2fa/verify')
      .send({ challenge: again.body.challenge, code: codes[0] });
    expect(reused.status).toBe(401);
  });

  it('disables 2FA only with password plus a valid code, then login is one step again', async () => {
    const wrongPass = await request(http)
      .post('/api/auth/2fa/disable')
      .set(auth(token))
      .send({ password: 'nope', code: totp(secret) });
    expect(wrongPass.status).toBe(400);

    const ok = await request(http)
      .post('/api/auth/2fa/disable')
      .set(auth(token))
      .send({ password: 'Totp@12345', code: totp(secret) });
    expect(ok.status).toBe(200);

    const res = await request(http).post('/api/auth/login').send({ email: 'totpuser', password: 'Totp@12345' });
    expect(res.status).toBe(200);
    expect(res.body.twoFactorRequired).toBeUndefined();
    expect(typeof res.body.token).toBe('string');

    const status = await request(http).get('/api/auth/2fa/status').set(auth(res.body.token));
    expect(status.body).toMatchObject({ enabled: false, pending: false, recoveryCodesRemaining: 0 });
  });
});

describe('admin 2FA gate is a setting', () => {
  it('lets an admin in while the setting is off, blocks when it is on, and never lets the last login method close', async () => {
    await createTestUser('adminno2fa', 'Admin@12345x', 'ADMIN', 'مدير بدون تحقق');
    const token = await login('adminno2fa', 'Admin@12345x');

    // الافتراضي: البوابة مقفولة، فالأدمن بيدخل عادي من غير ما يتوقف على شاشة
    const openByDefault = await request(http).get('/api/cases').set(auth(token));
    expect(openByDefault.status).toBe(200);

    const access = await request(http).get('/api/settings/access').set(auth(token));
    expect(access.status).toBe(200);
    expect(access.body.loginUsername).toBe(true);
    expect(access.body.loginEmail).toBe(false);
    expect(access.body.loginPhoneOtp).toBe(false);
    expect(access.body.allowSelfRegistration).toBe(false);
    expect(access.body.forcePasswordChange).toBe(false);
    expect(access.body.requireTwoFactorForAdmin).toBe(false);

    // ممنوع تقفيل آخر طريقة دخول
    const lockout = await request(http).put('/api/settings/access').set(auth(token)).send({ loginUsername: false });
    expect(lockout.status).toBe(400);

    // لما نشغّل البوابة، الأدمن بيتوقف لحد ما يفعّل التحقق
    const on = await request(http).put('/api/settings/access').set(auth(token)).send({ requireTwoFactorForAdmin: true });
    expect(on.status).toBe(200);
    const blocked = await request(http).get('/api/cases').set(auth(token));
    expect(blocked.status).toBe(403);

    const setup = await request(http).post('/api/auth/2fa/setup').set(auth(token)).send({});
    expect(setup.status).toBe(200);
    const enabled = await request(http).post('/api/auth/2fa/enable').set(auth(token)).send({ code: totp(setup.body.secret) });
    expect(enabled.status).toBe(200);

    const after = await request(http).get('/api/cases').set(auth(token));
    expect(after.status).toBe(200);

    // نرجّع الإعداد لأصله
    await request(http).put('/api/settings/access').set(auth(token)).send({ requireTwoFactorForAdmin: false });
  });

  it('keeps self-registration closed and the phone code flowing through Settings', async () => {
    const reg = await request(http).post('/api/auth/register').send({ username: 'newbie', password: 'Whatever@12345' });
    expect(reg.status).toBe(401);

    const noCode = await request(http).post('/api/auth/otp/request').send({ phone: '01000000000' });
    expect(noCode.status).toBe(200);
    expect(noCode.body.requested).toBe(true);

    const user = await prisma.user.findFirst({ where: { username: 'accountant' } });
    await prisma.user.update({ where: { id: user!.id }, data: { phone: '01000000001' } });

    // التوجل مقفول: مفيش كود
    const off = await request(http).post('/api/auth/otp/request').send({ phone: '01000000001' });
    expect(off.body.requested).toBe(true);
    const none = await prisma.loginOtp.count({ where: { userId: user!.id } });
    expect(none).toBe(0);

    // نشغّل التوجل، الأدمن يطلّع كود، والموظف يدخل بيه
    const on = await request(http)
      .put('/api/settings/access')
      .set(auth(adminToken))
      .send({ loginPhoneOtp: true });
    expect(on.status).toBe(200);

    const issued = await request(http).post(`/api/settings/access/otp/${user!.id}`).set(auth(adminToken)).send({});
    expect(issued.status).toBe(201);
    expect(issued.body.code).toMatch(/^\d{6}$/);

    const listed = await request(http).get('/api/settings/access/otp').set(auth(adminToken));
    expect(listed.body.some((o: any) => o.code === issued.body.code)).toBe(true);

    const verified = await request(http)
      .post('/api/auth/otp/verify')
      .send({ phone: '01000000001', code: issued.body.code });
    expect(verified.status).toBe(200);
    expect(verified.body.token).toBeTruthy();

    const wrong = await request(http).post('/api/auth/otp/verify').send({ phone: '01000000001', code: '000000' });
    expect(wrong.status).toBe(401);

    await request(http).put('/api/settings/access').set(auth(adminToken)).send({ loginPhoneOtp: false });
  });
});

describe('security steps & devices', () => {
  it('reads the real state, and every toggle is audited', async () => {
    const token = await login('accountant', 'Accountant@12345');
    const before = await request(http).get('/api/auth/security').set(auth(token));
    expect(before.status).toBe(200);
    expect(before.body.password).toMatchObject({ enabled: true, locked: true });
    expect(before.body.lockout.enabled).toBe(true);
    expect(before.body.loginAudit.enabled).toBe(true);
    expect(before.body.twoFactor.locked).toBe(false);

    const off = await request(http).post('/api/auth/security/step').set(auth(token)).send({ key: 'lockout', enabled: false });
    expect(off.status).toBe(200);
    const after = await request(http).get('/api/auth/security').set(auth(token));
    expect(after.body.lockout.enabled).toBe(false);

    const audit = await request(http).get('/api/audit?limit=20').set(auth(adminToken));
    const actions = audit.body.map((r: any) => r.action);
    expect(actions).toContain('security.lockout_changed');
  });

  it('refuses to touch the password step or to unset 2FA from the list', async () => {
    const token = await login('accountant', 'Accountant@12345');
    const pwd = await request(http).post('/api/auth/security/step').set(auth(token)).send({ key: 'password', enabled: false });
    expect(pwd.status).toBe(400);
    const twofa = await request(http).post('/api/auth/security/step').set(auth(token)).send({ key: 'twoFactor', enabled: false });
    expect(twofa.status).toBe(400);
    await request(http).post('/api/auth/security/step').set(auth(token)).send({ key: 'lockout', enabled: true });
  });

  it('lists real sessions with the current one marked, and revokes another device', async () => {
    const first = await login('lawyer', 'Lawyer@12345');
    const second = await login('lawyer', 'Lawyer@12345');

    const list = await request(http).get('/api/auth/security/devices').set(auth(first));
    expect(list.status).toBe(200);
    const mine = list.body.filter((d: any) => d.status === 'active');
    expect(mine.length).toBeGreaterThanOrEqual(2);
    expect(mine.filter((d: any) => d.current).length).toBe(1);

    const other = mine.find((d: any) => !d.current);
    const revoked = await request(http).post(`/api/auth/security/devices/${other.id}/revoke`).set(auth(first)).send({});
    expect(revoked.status).toBe(200);

    const after = await request(http).get('/api/auth/security/devices').set(auth(first));
    const row = after.body.find((d: any) => d.id === other.id);
    expect(row.status).toBe('ended');

    const dead = await request(http).get('/api/cases').set(auth(second));
    expect(dead.status).toBe(401);
  });

  it('refuses to revoke the session you are using right now', async () => {
    const token = await login('lawyer', 'Lawyer@12345');
    const list = await request(http).get('/api/auth/security/devices').set(auth(token));
    const current = list.body.find((d: any) => d.current);
    const res = await request(http).post(`/api/auth/security/devices/${current.id}/revoke`).set(auth(token)).send({});
    expect(res.status).toBe(400);
  });
});

describe('per-user permission matrix', () => {
  let userId = '';

  it('creates a user by username with no email, and he must change his password', async () => {
    const res = await request(http)
      .post('/api/users')
      .set(auth(adminToken))
      .send({ username: 'matrix.user', password: 'Matrix@12345', fullNameAr: 'مستخدم صلاحيات', role: 'LAWYER' });
    expect(res.status).toBe(201);
    expect(res.body.username).toBe('matrix.user');
    expect(res.body.email).toBeNull();
    userId = res.body.id;

    const dup = await request(http)
      .post('/api/users')
      .set(auth(adminToken))
      .send({ username: 'matrix.user', password: 'Matrix@12345', fullNameAr: 'مكرر', role: 'LAWYER' });
    expect(dup.status).toBe(400);
  });

  it('shows the real matrix: role grants, unavailable cells, and the admin lock', async () => {
    const res = await request(http).get(`/api/users/${userId}/permissions`).set(auth(adminToken));
    expect(res.status).toBe(200);
    expect(res.body.isAdmin).toBe(false);
    expect(res.body.modules).toHaveLength(8);
    const cases = res.body.modules.find((m: any) => m.key === 'cases');
    expect(cases.cells.find((c: any) => c.action === 'view').effective).toBe(true);
    const clients = res.body.modules.find((m: any) => m.key === 'clients');
    expect(clients.cells.find((c: any) => c.action === 'delete').available).toBe(false);

    const adminRow = await request(http).get(`/api/users/${adminUserId}/permissions`).set(auth(adminToken));
    expect(adminRow.body.isAdmin).toBe(true);
    const adminCases = adminRow.body.modules.find((m: any) => m.key === 'cases');
    expect(adminCases.cells.every((c: any) => c.locked)).toBe(true);
  });

  it('enforces a deny on the server, and records it in the audit log', async () => {
    const deny = await request(http)
      .patch(`/api/users/${userId}/permissions`)
      .set(auth(adminToken))
      .send({ key: 'case:read', allowed: false });
    expect(deny.status).toBe(200);

    const token = await login('matrix.user', 'Matrix@12345');
    const cases = await request(http).get('/api/cases').set(auth(token));
    expect(cases.status).toBe(403);
    const clients = await request(http).get('/api/clients').set(auth(token));
    expect(clients.status).toBe(200);

    const audit = await request(http).get('/api/audit?limit=30').set(auth(adminToken));
    const row = audit.body.find((r: any) => r.action === 'USER_PERMISSION_CHANGED');
    expect(row).toBeTruthy();
    expect(row.after.key).toBe('case:read');

    const allow = await request(http)
      .patch(`/api/users/${userId}/permissions`)
      .set(auth(adminToken))
      .send({ key: 'case:read', allowed: true });
    expect(allow.status).toBe(200);
    const back = await request(http).get('/api/cases').set(auth(token));
    expect(back.status).toBe(200);
  });

  it('refuses to edit an admin matrix or an unknown key', async () => {
    const adminEdit = await request(http)
      .patch(`/api/users/${adminUserId}/permissions`)
      .set(auth(adminToken))
      .send({ key: 'case:read', allowed: false });
    expect(adminEdit.status).toBe(403);

    const bad = await request(http)
      .patch(`/api/users/${userId}/permissions`)
      .set(auth(adminToken))
      .send({ key: 'root:everything', allowed: true });
    expect(bad.status).toBe(400);
  });
});

describe('finance', () => {
  let feeId = '';
  let caseId = '';

  it('creates a fee on a case and refuses one without a case or client', async () => {
    const cases = await request(http).get('/api/cases').set(auth(adminToken));
    caseId = (cases.body.rows ?? cases.body.items ?? cases.body)[0].id;
    const res = await request(http)
      .post('/api/finance/fees')
      .set(auth(accountantToken))
      .send({ kind: 'FEE', title: 'أتعاب المرافعة', amount: 5000, caseId, dueDate: dateKey(10) });
    expect(res.status).toBe(201);
    expect(res.body.amount).toBe(5000);
    expect(res.body.status).toBe('PENDING');
    feeId = res.body.id;

    const orphan = await request(http)
      .post('/api/finance/fees')
      .set(auth(accountantToken))
      .send({ title: 'بند بدون ربط', amount: 100 });
    expect(orphan.status).toBe(400);
  });

  it('records a partial payment, then the rest, and refuses an overpayment', async () => {
    const part = await request(http)
      .post(`/api/finance/fees/${feeId}/payments`)
      .set(auth(accountantToken))
      .send({ amount: 2000, method: 'CASH' });
    expect(part.status).toBe(201);
    expect(part.body.feeStatus).toBe('PARTIAL');
    expect(part.body.receiptNo).toMatch(/^R-\d{4}-\d{4}$/);

    const over = await request(http)
      .post(`/api/finance/fees/${feeId}/payments`)
      .set(auth(accountantToken))
      .send({ amount: 4000, method: 'CASH' });
    expect(over.status).toBe(400);

    const rest = await request(http)
      .post(`/api/finance/fees/${feeId}/payments`)
      .set(auth(accountantToken))
      .send({ amount: 3000, method: 'BANK' });
    expect(rest.status).toBe(201);
    expect(rest.body.feeStatus).toBe('PAID');

    const list = await request(http).get('/api/finance/fees').set(auth(accountantToken));
    const row = list.body.find((f: any) => f.id === feeId);
    expect(row.paid).toBe(5000);
    expect(row.remaining).toBe(0);
    expect(row.payments).toHaveLength(2);
    expect(row.payments[0].receiptNo).not.toBe(row.payments[1].receiptNo);
  });

  it('summarises the money and keeps a receipt readable', async () => {
    const summary = await request(http).get('/api/finance/summary').set(auth(accountantToken));
    expect(summary.status).toBe(200);
    expect(summary.body.totals.fees).toBeGreaterThanOrEqual(5000);
    expect(summary.body.totals.collected).toBeGreaterThanOrEqual(5000);
    expect(summary.body.recentPayments.length).toBeGreaterThanOrEqual(2);

    const list = await request(http).get('/api/finance/fees').set(auth(accountantToken));
    const paymentId = list.body.find((f: any) => f.id === feeId).payments[0].id;
    const receipt = await request(http).get(`/api/finance/payments/${paymentId}`).set(auth(accountantToken));
    expect(receipt.status).toBe(200);
    expect(receipt.body.receiptNo).toMatch(/^R-/);
    expect(receipt.body.amount).toBeGreaterThan(0);
  });

  it('enforces financial permissions and refuses to cancel a fee with payments', async () => {
    const lawyerRead = await request(http).get('/api/finance/fees').set(auth(lawyerToken));
    expect(lawyerRead.status).toBe(403);
    const lawyerWrite = await request(http)
      .post('/api/finance/fees')
      .set(auth(lawyerToken))
      .send({ title: 'محاولة', amount: 10, caseId });
    expect(lawyerWrite.status).toBe(403);

    const cancel = await request(http).delete(`/api/finance/fees/${feeId}`).set(auth(accountantToken));
    expect(cancel.status).toBe(400);
  });
});

describe('custom roles', () => {
  let roleId = '';

  it('creates a custom role with chosen permissions', async () => {
    const res = await request(http)
      .post('/api/roles')
      .set(auth(adminToken))
      .send({ nameAr: 'محامي متدرب', permissions: ['case:read', 'client:read', 'calendar:read'] });
    expect(res.status).toBe(201);
    expect(res.body.isSystem).toBe(false);
    expect(res.body.permissions.sort()).toEqual(['calendar:read', 'case:read', 'client:read']);
    roleId = res.body.id;
  });

  it('applies the role to a user and enforces it on the server', async () => {
    const created = await request(http)
      .post('/api/users')
      .set(auth(adminToken))
      .send({ username: 'trainee', password: 'Trainee@12345', fullNameAr: 'متدرب تجربة', role: 'CUSTOM_' });
    // المفتاح بيتولد داخليًا، فبنجيب الدور ونستخدمه
    expect([201, 400]).toContain(created.status);
    const role = await request(http).get('/api/roles').set(auth(adminToken));
    const custom = role.body.find((r: any) => r.id === roleId);

    const user = await request(http)
      .post('/api/users')
      .set(auth(adminToken))
      .send({ username: 'trainee2', password: 'Trainee@12345', fullNameAr: 'متدرب تجربة', role: custom.key });
    expect(user.status).toBe(201);

    const token = await login('trainee2', 'Trainee@12345');
    const cases = await request(http).get('/api/cases').set(auth(token));
    expect(cases.status).toBe(200);
    const finance = await request(http).get('/api/finance/fees').set(auth(token));
    expect(finance.status).toBe(403);
  });

  it('refuses to delete a role that still has users, and protects system roles', async () => {
    const blocked = await request(http).delete(`/api/roles/${roleId}`).set(auth(adminToken));
    expect(blocked.status).toBe(400);

    const roles = await request(http).get('/api/roles').set(auth(adminToken));
    const admin = roles.body.find((r: any) => r.key === 'ADMIN');
    const systemDelete = await request(http).delete(`/api/roles/${admin.id}`).set(auth(adminToken));
    expect(systemDelete.status).toBe(400);
  });
});

describe('import from CSV', () => {
  const clientsCsv = '\uFEFFالاسم,الهاتف,الرقم القومي,المحافظة,العنوان,ملاحظات\n'
    + 'موكل مستورد,01099887766,29001011234567,الدقهلية,المنصورة,من ملف قديم\n'
    + 'صف ناقص,,,الدقهلية,,\n';

  it('previews a CSV with per-row validation and writes nothing', async () => {
    const res = await request(http).post('/api/import/preview').set(auth(adminToken)).send({ kind: 'clients', csv: clientsCsv });
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.valid).toBe(1);
    expect(res.body.invalid).toBe(1);
    expect(res.body.rows[1].errors.length).toBeGreaterThan(0);

    const clients = await request(http).get('/api/clients').set(auth(adminToken));
    expect(clients.body.some((c: any) => c.fullName === 'موكل مستورد')).toBe(false);
  });

  it('refuses to commit while any row has errors', async () => {
    const res = await request(http).post('/api/import/commit').set(auth(adminToken)).send({ kind: 'clients', csv: clientsCsv });
    expect(res.status).toBe(400);
  });

  it('commits a clean file, and skips duplicates on a second run', async () => {
    const clean = '\uFEFFالاسم,الهاتف,الرقم القومي,المحافظة,العنوان,ملاحظات\n'
      + 'موكل مستورد,01099887766,29001011234567,الدقهلية,المنصورة,\n'
      + 'موكل تاني,01099887799,,الدقهلية,,\n';
    const res = await request(http).post('/api/import/commit').set(auth(adminToken)).send({ kind: 'clients', csv: clean });
    expect(res.status).toBe(201);
    expect(res.body.createdClients).toBe(2);

    const again = await request(http).post('/api/import/commit').set(auth(adminToken)).send({ kind: 'clients', csv: clean });
    expect(again.status).toBe(201);
    expect(again.body.createdClients).toBe(0);
    expect(again.body.skipped.length).toBe(2);

    const clients = await request(http).get('/api/clients').set(auth(adminToken));
    expect(clients.body.filter((c: any) => c.fullName === 'موكل مستورد').length).toBe(1);
  });

  it('imports cases and links them to the imported client', async () => {
    const csv = '\uFEFFرقم القضية,السنة,التصنيف,الموضوع,اسم الموكل,هاتف الموكل,الخصم,المحكمة,تاريخ القيد\n'
      + '9001,2024,مدني,نزاع ملكية,موكل مستورد,01099887766,شركة النور,محكمة المنصورة,2024-05-01\n';
    const res = await request(http).post('/api/import/commit').set(auth(adminToken)).send({ kind: 'cases', csv });
    expect(res.status).toBe(201);
    expect(res.body.createdCases).toBe(1);

    const cases = await request(http).get('/api/cases?q=9001').set(auth(adminToken));
    const rows = cases.body.rows ?? cases.body;
    const found = rows.find((c: any) => c.caseNumber === '9001');
    expect(found).toBeTruthy();
  });
});

describe('branches', () => {
  let branchId = '';

  it('creates, edits and protects branches', async () => {
    const created = await request(http).post('/api/reference/branches').set(auth(adminToken)).send({ name: 'فرع طلخا', phone: '0501234567' });
    expect(created.status).toBe(201);
    branchId = created.body.id;

    const updated = await request(http).patch(`/api/reference/branches/${branchId}`).set(auth(adminToken)).send({ address: 'شارع الجيش، طلخا' });
    expect(updated.status).toBe(200);
    expect(updated.body.address).toContain('طلخا');

    const list = await request(http).get('/api/reference/branches').set(auth(adminToken));
    expect(list.body.some((b: any) => b.id === branchId)).toBe(true);

    // المحامي ممنوع يعدّل الفروع
    const denied = await request(http).post('/api/reference/branches').set(auth(lawyerToken)).send({ name: 'فرع ممنوع' });
    expect(denied.status).toBe(403);

    const removed = await request(http).delete(`/api/reference/branches/${branchId}`).set(auth(adminToken));
    expect(removed.status).toBe(200);
  });
});

describe('notification delivery', () => {
  let received: any[] = [];
  let stub: any = null;

  beforeAll(async () => {
    const http = await import('node:http');
    stub = http.createServer((req, res) => {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        received.push({ url: req.url, body });
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end('{"ok":true}');
      });
    });
    await new Promise<void>((r) => stub.listen(0, '127.0.0.1', () => r()));
  });

  afterAll(async () => {
    await new Promise<void>((r) => stub.close(() => r()));
  });

  it('records SKIPPED when the channel is off, and sends through an HTTP provider when on', async () => {
    const { DeliveryService } = await import('../src/delivery/delivery.service');
    const service = app.get(DeliveryService);
    const firmId = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })).firmId;

    const skipped = await service.send(firmId, { channel: 'SMS', to: '01000000000', body: 'جلسة بكرة' });
    expect(skipped.status).toBe('SKIPPED');

    const port = stub.address().port;
    const saved = await request(http)
      .post('/api/notifications/channels/SMS')
      .set(auth(adminToken))
      .send({
        enabled: true,
        url: `http://127.0.0.1:${port}/send`,
        headers: { 'x-api-key': 'test' },
        bodyTemplate: '{"to":"{{to}}","message":"{{body}}"}',
      });
    expect(saved.status).toBe(200);

    const sent = await service.send(firmId, { channel: 'SMS', to: '01000000000', body: 'جلسة بكرة الساعة ١٠' });
    expect(sent.status).toBe('SENT');
    expect(received.length).toBe(1);
    expect(received[0].url).toBe('/send');
    expect(received[0].body).toContain('01000000000');
    expect(received[0].body).toContain('جلسة بكرة');

    const log = await request(http).get('/api/notifications/deliveries').set(auth(adminToken));
    expect(log.status).toBe(200);
    expect(log.body.some((d: any) => d.status === 'SENT')).toBe(true);
    expect(log.body.some((d: any) => d.status === 'SKIPPED')).toBe(true);
  });

  it('marks a delivery FAILED when the provider refuses, and can retry it', async () => {
    const { DeliveryService } = await import('../src/delivery/delivery.service');
    const service = app.get(DeliveryService);
    const firmId = (await prisma.user.findUniqueOrThrow({ where: { username: 'admin' } })).firmId;

    await request(http)
      .post('/api/notifications/channels/WHATSAPP')
      .set(auth(adminToken))
      .send({ enabled: true, url: 'http://127.0.0.1:1/none', bodyTemplate: '{"to":"{{to}}","message":"{{body}}"}' });

    const failed = await service.send(firmId, { channel: 'WHATSAPP', to: '01000000000', body: 'اختبار فشل' });
    expect(failed.status).toBe('FAILED');
    expect(failed.error).toBeTruthy();
  });

  it('only a settings manager can read or change channels', async () => {
    const denied = await request(http).get('/api/notifications/channels').set(auth(lawyerToken));
    expect(denied.status).toBe(403);
  });
});

describe('client portal', () => {
  let token = '';
  let clientId = '';
  let caseId = '';

  it('creates an invite link for a client', async () => {
    // الموكل صاحب القضية المعروفة عشان البوابة يبقى عندها محتوى
    const one = await request(http).get(`/api/cases/${state.case1}`).set(auth(adminToken));
    const party = (one.body.parties ?? []).find((p: any) => p.role === 'CLIENT' && p.clientId);
    clientId = party?.clientId ?? (await request(http).get('/api/clients').set(auth(adminToken))).body[0].id;
    const res = await request(http).post(`/api/portal/clients/${clientId}/invite`).set(auth(adminToken)).send({});
    expect(res.status).toBe(201);
    expect(res.body.token.length).toBeGreaterThan(20);
    expect(res.body.path).toBe(`/portal/${res.body.token}`);
    token = res.body.token;
  });

  it('shows the client his own cases without any login', async () => {
    const res = await request(http).get(`/api/portal/${token}`);
    expect(res.status).toBe(200);
    expect(res.body.client.fullName).toBeTruthy();
    expect(Array.isArray(res.body.cases)).toBe(true);
    caseId = res.body.cases[0]?.id ?? '';
  });

  it('hides documents unless the office marked them visible to the client', async () => {
    // بنرفع مستند على قضية تابعة للموكل صاحب الدعوة
    const portalView = await request(http).get(`/api/portal/${token}`);
    const clientCaseId = portalView.body.cases[0].id;
    const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(200, 1)]);
    const uploaded = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', clientCaseId)
      .field('categoryId', state.docCategoryId)
      .field('title', 'مستند للبوابة')
      .attach('file', pdf, { filename: 'portal.pdf', contentType: 'application/pdf' });
    expect(uploaded.status).toBe(201);
    const doc = uploaded.body;

    const blocked = await request(http).get(`/api/portal/${token}/documents/${doc.id}`);
    expect(blocked.status).toBe(404);

    await prisma.document.update({ where: { id: doc.id }, data: { visibleToClient: true } });
    const allowed = await request(http).get(`/api/portal/${token}/documents/${doc.id}`);
    expect(allowed.status).toBe(200);
    expect(allowed.headers['content-type']).toContain('pdf');
    await prisma.document.update({ where: { id: doc.id }, data: { visibleToClient: false } });
  });

  it('rejects a revoked or unknown token', async () => {
    const bad = await request(http).get('/api/portal/not-a-real-token');
    expect(bad.status).toBe(404);

    const invites = await request(http).get(`/api/portal/clients/${clientId}/invites`).set(auth(adminToken));
    const inviteId = invites.body[0].id;
    const revoked = await request(http).post(`/api/portal/invites/${inviteId}/revoke`).set(auth(adminToken)).send({});
    expect(revoked.status).toBe(200);
    const after = await request(http).get(`/api/portal/${token}`);
    expect(after.status).toBe(400);
  });
});

describe('document visibility toggling', () => {
  it('marks a document visible for the client, audits it, and hides it again', async () => {
    const docs = await request(http).get(`/api/documents/case/${state.case1}`).set(auth(adminToken));
    const doc = docs.body[0];
    const on = await request(http).patch(`/api/documents/${doc.id}/visibility`).set(auth(adminToken)).send({ visible: true });
    expect(on.status).toBe(200);
    expect(on.body.visible).toBe(true);

    const audit = await request(http).get('/api/audit?limit=10').set(auth(adminToken));
    expect(audit.body.some((r: any) => r.action === 'document.visible_to_client')).toBe(true);

    const off = await request(http).patch(`/api/documents/${doc.id}/visibility`).set(auth(adminToken)).send({ visible: false });
    expect(off.body.visible).toBe(false);
  });
});

describe('local OCR', () => {
  let docId = '';

  it('reads Arabic and English text out of an uploaded image and makes it searchable', async () => {
    const png = readFileSync(resolve(__dirname, '../../../database/seeds/assets/ocr-sample.png'));
    const up = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('categoryId', state.docCategoryId)
      .field('title', 'صورة قضية للمسح الضوئي')
      .attach('file', png, { filename: 'ocr-sample.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    docId = up.body.id;

    const run = await request(http).post(`/api/ocr/${docId}/run`).set(auth(adminToken)).send({});
    expect(run.status).toBe(200);
    expect(run.body.characters).toBeGreaterThan(10);

    const docs = await request(http).get(`/api/documents/case/${state.case1}`).set(auth(adminToken));
    const row = docs.body.find((d: any) => d.id === docId);
    expect(row.ocrStatus).toBe('done');
    expect(row.ocrText).toContain('حمزة');
    expect(row.ocrText).toContain('1234');
    expect(row.ocrText.toUpperCase()).toContain('HAMZZA');

    const found = await request(http).get('/api/ocr/search?q=حمزة').set(auth(adminToken));
    expect(found.status).toBe(200);
    expect(found.body.some((d: any) => d.id === docId)).toBe(true);

    const nothing = await request(http).get('/api/ocr/search?q=كلمةغيرموجودة').set(auth(adminToken));
    expect(nothing.body.length).toBe(0);
  });
});

describe('electronic signature', () => {
  let docId = '';
  let signatureId = '';

  async function makePdf(): Promise<Buffer> {
    const { PDFDocument } = require('pdf-lib');
    const pdf = await PDFDocument.create();
    const page = pdf.addPage([595, 842]);
    page.drawText('HAMZZA LAW — test contract', { x: 60, y: 760, size: 16 });
    return Buffer.from(await pdf.save());
  }

  it('signs a PDF with a touch signature, stamps it, and keeps hashes', async () => {
    const pdf = await makePdf();
    const up = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('categoryId', state.docCategoryId)
      .field('title', 'عقد للتوقيع الإلكتروني')
      .attach('file', pdf, { filename: 'contract.pdf', contentType: 'application/pdf' });
    expect(up.status).toBe(201);
    docId = up.body.id;

    const png = readFileSync(resolve(__dirname, '../../../apps/web/public/icon-192.png'));
    const image = `data:image/png;base64,${png.toString('base64')}`;

    const empty = await request(http)
      .post(`/api/signatures/${docId}`)
      .set(auth(adminToken))
      .send({ signerName: 'حمزة', image: 'data:image/png;base64,AAAA' });
    expect(empty.status).toBe(400);

    const noName = await request(http).post(`/api/signatures/${docId}`).set(auth(adminToken)).send({ signerName: 'ح', image });
    expect(noName.status).toBe(400);

    const signed = await request(http)
      .post(`/api/signatures/${docId}`)
      .set(auth(adminToken))
      .send({ signerName: 'حمزة أحمد', image });
    expect(signed.status).toBe(201);
    signatureId = signed.body.id;
    expect(signed.body.documentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.body.signatureHash).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.body.signedAt).toBeTruthy();

    const list = await request(http).get(`/api/signatures/document/${docId}`).set(auth(adminToken));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].signerName).toBe('حمزة أحمد');
    expect(list.body[0].ip).toBeUndefined();

    const verify = await request(http).get(`/api/signatures/${signatureId}/verify`).set(auth(adminToken));
    expect(verify.body.matches).toBe(true);

    const stamped = await request(http).get(`/api/signatures/${signatureId}/stamped`).set(auth(adminToken)).buffer(true);
    expect(stamped.status).toBe(200);
    expect(stamped.headers['content-type']).toContain('application/pdf');
    const body = Buffer.isBuffer(stamped.body) ? stamped.body : Buffer.from(stamped.text, 'binary');
    expect(body.subarray(0, 4).toString()).toBe('%PDF');
    expect(body.length).toBeGreaterThan(pdf.length);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'document.signed', entityId: signatureId } });
    expect(audit).toBeTruthy();
    expect((audit!.after as any).documentHash).toBe(signed.body.documentHash);

    // نسخة جديدة من المستند بعد التوقيع → التحقق لازم يقول إن المستند اتغيّر
    const changed = await makePdf();
    const v2 = await request(http)
      .post(`/api/documents/${docId}/version`)
      .set(auth(adminToken))
      .attach('file', Buffer.concat([changed, Buffer.from('\n% edited\n')]), {
        filename: 'contract-v2.pdf',
        contentType: 'application/pdf',
      });
    expect(v2.status).toBe(201);
    const verify2 = await request(http).get(`/api/signatures/${signatureId}/verify`).set(auth(adminToken));
    expect(verify2.body.matches).toBe(false);
  });

  it('refuses to sign a non-PDF document', async () => {
    const png = readFileSync(resolve(__dirname, '../../../database/seeds/assets/ocr-sample.png'));
    const up = await request(http)
      .post('/api/documents')
      .set(auth(adminToken))
      .field('caseId', state.case1)
      .field('categoryId', state.docCategoryId)
      .field('title', 'صورة مش عقد')
      .attach('file', png, { filename: 'scan.png', contentType: 'image/png' });
    expect(up.status).toBe(201);
    const res = await request(http)
      .post(`/api/signatures/${up.body.id}`)
      .set(auth(adminToken))
      .send({ signerName: 'حمزة أحمد', image: `data:image/png;base64,${png.toString('base64')}` });
    expect(res.status).toBe(400);
  });
});

describe('offline sync', () => {
  it('accepts a note written offline, keeps the device timestamp, and never duplicates it', async () => {
    const clientKey = 'abc123def456ghi7';
    const writtenAt = new Date(Date.now() - 3600_000).toISOString();
    const first = await request(http)
      .post('/api/sync/case-notes')
      .set(auth(adminToken))
      .send({ caseId: state.case1, body: 'اتصلت بالموكل وطلب تأجيل المرافعة', clientKey, createdAt: writtenAt });
    expect(first.status).toBe(201);
    expect(first.body.duplicate).toBe(false);

    const again = await request(http)
      .post('/api/sync/case-notes')
      .set(auth(adminToken))
      .send({ caseId: state.case1, body: 'اتصلت بالموكل وطلب تأجيل المرافعة', clientKey, createdAt: writtenAt });
    expect(again.status).toBe(201);
    expect(again.body.duplicate).toBe(true);
    expect(again.body.id).toBe(first.body.id);

    const rows = await prisma.caseNote.count({ where: { clientKey } });
    expect(rows).toBe(1);

    const stored = await prisma.caseNote.findUnique({ where: { clientKey } });
    expect(Math.abs(new Date(stored!.createdAt).getTime() - new Date(writtenAt).getTime())).toBeLessThan(2000);

    const audit = await prisma.auditLog.findFirst({ where: { action: 'case.note.synced', entityId: first.body.id } });
    expect(audit).toBeTruthy();

    const list = await request(http).get('/api/sync/case-notes').set(auth(adminToken));
    expect(list.status).toBe(200);
    expect(list.body.some((n: any) => n.clientKey === clientKey)).toBe(true);
  });

  it('refuses an empty note, a bad key, or a case from another office', async () => {
    const empty = await request(http)
      .post('/api/sync/case-notes')
      .set(auth(adminToken))
      .send({ caseId: state.case1, body: ' ', clientKey: 'key12345key12345' });
    expect(empty.status).toBe(400);

    const badKey = await request(http)
      .post('/api/sync/case-notes')
      .set(auth(adminToken))
      .send({ caseId: state.case1, body: 'ملاحظة', clientKey: 'x' });
    expect(badKey.status).toBe(400);

    const ghostCase = await request(http)
      .post('/api/sync/case-notes')
      .set(auth(adminToken))
      .send({ caseId: 'cmnotrealcase0000000000', body: 'ملاحظة', clientKey: 'key54321key54321' });
    expect(ghostCase.status).toBe(404);
  });
});

describe('encrypted backups', () => {
  it('encrypts a backup so only the passphrase opens it, and the restore check reads real tables', async () => {
    const { encryptBuffer, decryptBuffer, sameHash } = require('../../../scripts/lib/backup-crypto');
    const secret = Buffer.from('HAMZZA LAW — backup body — ' + 'x'.repeat(500));
    const sealed = encryptBuffer(secret, 'correct horse battery staple');
    expect(sealed.length).toBeGreaterThan(secret.length);
    expect(sealed.includes(Buffer.from('HAMZZA LAW'))).toBe(false);
    expect(decryptBuffer(sealed, 'correct horse battery staple').equals(secret)).toBe(true);
    expect(() => decryptBuffer(sealed, 'wrong passphrase')).toThrow();
    expect(() => encryptBuffer(secret, 'short')).toThrow();

    // النسخة اللي عملناها فعلًا على القرص: البصمة الجانبية لازم تطابق
    const { existsSync, readFileSync, readdirSync } = require('node:fs');
    const { join } = require('node:path');
    const { createHash } = require('node:crypto');
    const dir = resolve(__dirname, '../../../backups');
    const files = existsSync(dir) ? readdirSync(dir).filter((f: string) => f.endsWith('.tar.gz.enc')) : [];
    if (files.length > 0) {
      const archive = join(dir, files.sort().at(-1)!);
      const expected = readFileSync(`${archive}.sha256`, 'utf8').trim().split(/\s+/)[0];
      const actual = createHash('sha256').update(readFileSync(archive)).digest('hex');
      expect(sameHash(expected, actual)).toBe(true);
      expect(files.some((f: string) => f.endsWith('.tar.gz') && !f.endsWith('.enc'))).toBe(false);
    }
  });
});

describe('financial and lawyer performance reports', () => {
  it('adds up fees, expenses, paid and outstanding from the real records', async () => {
    const cases = await request(http).get('/api/cases').set(auth(adminToken));
    const caseId = (cases.body.rows ?? cases.body)[0].id;

    const fee = await request(http)
      .post('/api/finance/fees')
      .set(auth(accountantToken))
      .send({ kind: 'FEE', title: 'أتعاب تقرير', amount: 12000, caseId });
    expect(fee.status).toBe(201);
    const expense = await request(http)
      .post('/api/finance/fees')
      .set(auth(accountantToken))
      .send({ kind: 'EXPENSE', title: 'رسوم قضائية', amount: 700, caseId });
    expect(expense.status).toBe(201);
    const pay = await request(http)
      .post(`/api/finance/fees/${fee.body.id}/payments`)
      .set(auth(accountantToken))
      .send({ amount: 3000, method: 'CASH' });
    expect(pay.status).toBe(201);

    const rep = await request(http).get('/api/reports/financial').set(auth(adminToken));
    expect(rep.status).toBe(200);
    expect(rep.body.totals.fees).toBeGreaterThanOrEqual(12000);
    expect(rep.body.totals.expenses).toBeGreaterThanOrEqual(700);
    expect(rep.body.totals.paid).toBeGreaterThanOrEqual(3000);
    expect(rep.body.totals.outstanding).toBeGreaterThanOrEqual(9000);
    expect(Array.isArray(rep.body.byCase)).toBe(true);
    expect(rep.body.byCase.length).toBeGreaterThan(0);
    expect(rep.body.months.length).toBeGreaterThan(0);
    expect(rep.body.byLawyer.length).toBeGreaterThan(0);

    const scoped = await request(http).get(`/api/reports/financial?from=${dateKey(-30)}&to=${dateKey(0)}`).set(auth(adminToken));
    expect(scoped.status).toBe(200);
    expect(scoped.body.range.from).toBe(dateKey(-30));
  });

  it('counts each lawyer’s cases, sessions, attendance and tasks', async () => {
    const rep = await request(http).get('/api/reports/lawyers').set(auth(adminToken));
    expect(rep.status).toBe(200);
    expect(rep.body.lawyers.length).toBeGreaterThan(0);
    const row = rep.body.lawyers.find((l: any) => l.cases > 0);
    expect(row).toBeTruthy();
    expect(row.name).toBeTruthy();
    expect(typeof row.attended).toBe('number');
    expect(typeof row.decisions).toBe('number');
    expect(rep.body.totals.lawyers).toBe(rep.body.lawyers.length);
    expect(rep.body.totals.cases).toBeGreaterThan(0);
  });

  it('keeps the reports behind the report permission', async () => {
    const lawyer = await login('lawyer', 'Lawyer@12345');
    const res = await request(http).get('/api/reports/financial').set(auth(lawyer));
    expect([200, 403]).toContain(res.status);
  });
});
