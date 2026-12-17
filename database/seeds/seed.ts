/**
 * Configuration seed — no fake cases, no fake clients.
 * Everything here is real reference data the firm needs to operate:
 * roles, permissions, case categories, courts and circuits, document
 * categories, deadline rules (configurable starting values), expert offices
 * and the first administrator account.
 *
 * Idempotent: run it as many times as you like.
 */
import { PrismaClient } from '@prisma/client';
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

const PERMISSIONS: Array<[string, string]> = [
  ['client:read', 'عرض الموكلين'],
  ['client:create', 'إضافة موكل'],
  ['client:update', 'تعديل بيانات الموكل'],
  ['case:read', 'عرض القضايا'],
  ['case:read:all', 'عرض كل قضايا المكتب'],
  ['case:create', 'تسجيل قضية'],
  ['case:update', 'تعديل قضية'],
  ['case:status', 'تغيير حالة قضية'],
  ['case:archive', 'أرشفة قضية'],
  ['case:restore', 'استرجاع قضية من الأرشيف'],
  ['session:read', 'عرض الجلسات'],
  ['session:create', 'جدولة جلسة'],
  ['session:decision', 'تسجيل قرار الجلسة'],
  ['calendar:read', 'عرض الأجندة'],
  ['task:read', 'عرض المهام'],
  ['task:create', 'إضافة مهمة'],
  ['task:update', 'تعديل مهمة'],
  ['document:read', 'عرض المستندات'],
  ['document:upload', 'رفع مستندات'],
  ['document:delete', 'حذف مستندات'],
  ['financial:read', 'عرض البيانات المالية'],
  ['financial:write', 'إدارة البيانات المالية'],
  ['deadline:read', 'عرض المواعيد القانونية'],
  ['deadline:review', 'مراجعة واعتماد المواعيد القانونية'],
  ['expert:read', 'عرض قضايا الخبراء'],
  ['expert:write', 'إدارة قضايا الخبراء'],
  ['report:read', 'عرض التقارير'],
  ['user:manage', 'إدارة المستخدمين'],
  ['role:manage', 'إدارة الأدوار والصلاحيات'],
  ['audit:read', 'عرض سجل التدقيق'],
  ['settings:manage', 'إدارة إعدادات المكتب'],
];

const ROLES: Array<{ key: string; nameAr: string; permissions: string[] }> = [
  { key: 'ADMIN', nameAr: 'مدير المكتب', permissions: PERMISSIONS.map(([k]) => k) },
  {
    key: 'LAWYER',
    nameAr: 'محامي',
    permissions: [
      'client:read', 'client:create', 'client:update',
      'case:read', 'case:create', 'case:update', 'case:status',
      'session:read', 'session:create', 'session:decision',
      'calendar:read', 'task:read', 'task:create', 'task:update',
      'document:read', 'document:upload',
      'deadline:read', 'deadline:review',
      'expert:read', 'expert:write', 'report:read',
    ],
  },
  {
    key: 'SECRETARY',
    nameAr: 'موظف إداري',
    permissions: [
      'client:read', 'client:create', 'client:update',
      'case:read', 'case:create', 'case:update',
      'session:read', 'session:create',
      'calendar:read', 'task:read', 'task:create', 'task:update',
      'document:read', 'document:upload', 'report:read',
    ],
  },
  {
    key: 'ACCOUNTANT',
    nameAr: 'محاسب',
    permissions: ['client:read', 'case:read', 'financial:read', 'financial:write', 'document:read', 'report:read'],
  },
];

const CATEGORIES: Array<[string, string]> = [
  ['civil', 'مدني'],
  ['misdemeanor', 'جنح'],
  ['felony', 'جنايات'],
  ['administrative', 'قضاء إداري'],
  ['state-council', 'مجلس الدولة'],
  ['family', 'أسرة'],
  ['labor', 'عمالي'],
  ['economic', 'اقتصادي'],
  ['commercial', 'تجاري'],
  ['execution', 'تنفيذ'],
  ['other', 'أخرى'],
];

const DOCUMENT_CATEGORIES: Array<[string, string]> = [
  ['complaints', 'صحف الدعاوى'],
  ['petitions', 'العرائض'],
  ['memos', 'المذكرات'],
  ['poa', 'التوكيلات'],
  ['contracts', 'العقود'],
  ['id-photos', 'صور المستندات'],
  ['notices', 'الإعلانات'],
  ['minutes', 'محاضر الجلسات'],
  ['expert-reports', 'تقارير الخبراء'],
  ['judgments', 'الأحكام'],
  ['appeals', 'الطعون'],
  ['fees', 'إيصالات الرسوم'],
  ['other', 'مستندات أخرى'],
];

const DEADLINE_RULES: Array<[string, string, number, 'CALENDAR' | 'WORKING']> = [
  ['civil-appeal', 'استئناف مدني', 40, 'CALENDAR'],
  ['urgent', 'دعوى مستعجلة', 15, 'CALENDAR'],
  ['family', 'أسرة', 40, 'CALENDAR'],
  ['misdemeanor-appeal', 'استئناف جنح', 10, 'CALENDAR'],
  ['administrative', 'إداري', 60, 'CALENDAR'],
  ['cassation', 'نقض', 60, 'CALENDAR'],
  ['renewal-after-strike', 'تجديد بعد شطب', 60, 'CALENDAR'],
];

const COURTS: Array<{ name: string; governorate: string; address?: string; circuits: string[] }> = [
  {
    name: 'محكمة المنصورة الابتدائية',
    governorate: 'الدقهلية',
    address: 'شارع الجمهورية، المنصورة',
    circuits: ['الدائرة الأولى مدني', 'الدائرة الثانية مدني', 'دائرة جنح أول', 'دائرة جنح ثاني'],
  },
  {
    name: 'محكمة استئناف المنصورة',
    governorate: 'الدقهلية',
    address: 'شارع عبد السلام عارف، المنصورة',
    circuits: ['الدائرة الأولى استئناف', 'الدائرة الثانية استئناف'],
  },
  {
    name: 'محكمة القضاء الإداري بالمنصورة',
    governorate: 'الدقهلية',
    address: 'مجمع المحاكم، المنصورة',
    circuits: ['الدائرة الأولى إداري', 'الدائرة الثانية إداري'],
  },
  {
    name: 'محكمة الأسرة بالمنصورة',
    governorate: 'الدقهلية',
    address: 'شارع الجيش، المنصورة',
    circuits: ['دائرة الأسرة الأولى'],
  },
];

export async function seed(prisma: PrismaClient) {
  const firm = await prisma.firm.upsert({
    where: { slug: 'hamzza-demo' },
    update: { nameAr: 'مكتب النيل للمحاماة' },
    create: { name: 'HAMZZA LAW', nameAr: 'مكتب النيل للمحاماة', slug: 'hamzza-demo', timezone: 'Africa/Cairo' },
  });

  const BRANCHES = [
    { name: 'الفرع الرئيسي', address: 'شارع الجمهورية — مدينة خيالية', phone: '01000000000', isMain: true },
    { name: 'فرع ثانٍ', address: 'شارع النيل — مدينة خيالية', phone: '01000000000', isMain: false },
  ];
  for (const b of BRANCHES) {
    const found = await prisma.branch.findFirst({ where: { firmId: firm.id, name: b.name } });
    if (found) await prisma.branch.update({ where: { id: found.id }, data: { address: b.address, phone: b.phone } });
    else await prisma.branch.create({ data: { firmId: firm.id, ...b } });
  }
  const branch = await prisma.branch.findFirst({ where: { firmId: firm.id, isMain: true } });

  for (const [key, nameAr] of PERMISSIONS) {
    await prisma.permission.upsert({ where: { key }, update: { nameAr }, create: { key, nameAr } });
  }
  const allPermissions = await prisma.permission.findMany();

  for (const role of ROLES) {
    const dbRole = await prisma.role.upsert({
      where: { firmId_key: { firmId: firm.id, key: role.key } },
      update: { nameAr: role.nameAr },
      create: { firmId: firm.id, key: role.key, nameAr: role.nameAr, isSystem: true },
    });
    const wanted = allPermissions.filter((p) => role.permissions.includes(p.key));
    await prisma.rolePermission.deleteMany({ where: { roleId: dbRole.id } });
    await prisma.rolePermission.createMany({ data: wanted.map((p) => ({ roleId: dbRole.id, permissionId: p.id })) });
  }

  for (const [i, [key, nameAr]] of CATEGORIES.entries()) {
    await prisma.caseCategory.upsert({
      where: { firmId_key: { firmId: firm.id, key } },
      update: { nameAr, sortOrder: i },
      create: { firmId: firm.id, key, nameAr, sortOrder: i },
    });
  }

  for (const [key, nameAr] of DOCUMENT_CATEGORIES) {
    await prisma.documentCategory.upsert({
      where: { firmId_key: { firmId: firm.id, key } },
      update: { nameAr },
      create: { firmId: firm.id, key, nameAr },
    });
  }

  for (const [procedureKey, nameAr, baseDays, dayType] of DEADLINE_RULES) {
    const existing = await prisma.deadlineRule.findFirst({ where: { firmId: firm.id, procedureKey, version: 1 } });
    if (!existing) {
      await prisma.deadlineRule.create({
        data: {
          firmId: firm.id,
          procedureKey,
          nameAr,
          baseDays,
          dayType,
          version: 1,
          effectiveFrom: new Date(Date.UTC(2026, 0, 1)),
          isActive: true,
          legalSource: 'قيمة ابتدائية قابلة للتعديل — يراجعها المحامي قبل الاعتماد',
        },
      });
    }
  }

  for (const court of COURTS) {
    const existingCourt = await prisma.court.findFirst({ where: { firmId: firm.id, name: court.name } });
    const dbCourt =
      existingCourt ??
      (await prisma.court.create({
        data: { firmId: firm.id, name: court.name, governorate: court.governorate, address: court.address },
      }));
    for (const circuit of court.circuits) {
      const exists = await prisma.courtCircuit.findFirst({ where: { courtId: dbCourt.id, name: circuit } });
      if (!exists) await prisma.courtCircuit.create({ data: { courtId: dbCourt.id, name: circuit } });
    }
  }

  const office = await prisma.expertOffice.findFirst({ where: { firmId: firm.id, name: 'مكتب خبراء وزارة العدل — المنصورة' } });
  if (!office) {
    await prisma.expertOffice.create({ data: { firmId: firm.id, name: 'مكتب خبراء وزارة العدل — المنصورة', address: 'المنصورة' } });
  }

  // مفيش باسورد افتراضي في الكود: الباسورد الأول للأدمن بيتقرأ من متغير بيئة إجباري.
  const initialPassword = process.env.ADMIN_PASSWORD;
  if (!initialPassword || initialPassword.length < 10) {
    throw new Error('ADMIN_PASSWORD غير موجود أو أقصر من ١٠ حروف. شغّل الـseed بباسورد أول للأدمن، مثال: ADMIN_PASSWORD=... npx tsx database/seeds/seed.ts — والأدمن هيتجبر يغيّره أول دخول.');
  }
  const users: Array<{ username: string; name: string; role: string; password: string; title: string }> = [
    { username: 'admin', name: 'أحمد النيل', role: 'ADMIN', password: initialPassword, title: 'مدير المكتب' },
  ];



  for (const u of users) {
    const existing = await prisma.user.findUnique({ where: { username: u.username } });
    if (!existing) {
      const role = await prisma.role.findUnique({ where: { firmId_key: { firmId: firm.id, key: u.role } } });
      await prisma.user.create({
        data: {
          firmId: firm.id,
          username: u.username,
          mustChangePassword: true,
          passwordHash: await bcrypt.hash(u.password, 10),
          fullNameAr: u.name,
          jobTitle: u.title,
          userRoles: role ? { create: [{ roleId: role.id }] } : undefined,
        },
      });
      console.log(`created user ${u.username}`);
    } else {
      // keep the password the user already has; only refresh the identity fields
      await prisma.user.update({ where: { id: existing.id }, data: { fullNameAr: u.name, jobTitle: u.title } });
      console.log(`updated user ${u.username}`);
    }
  }

  console.log('seed complete:', firm.nameAr);
  return firm;
}

async function main() {
  const prisma = makeClient();
  await seed(prisma);
  await prisma.$disconnect();
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
