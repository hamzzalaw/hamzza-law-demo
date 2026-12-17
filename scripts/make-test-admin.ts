/**
 * أداة تطوير فقط: بتنشئ/تحدّث حساب اختبار اسمه test-admin بدور ADMIN.
 * الباسورد بيتقرأ من TEST_ADMIN_PASSWORD — مفيش باسورد مكتوب في الكود.
 */
import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const dir = process.env.PGLITE_DIR;
let prisma: PrismaClient;
if (dir) {
  const { PGlite } = require('@electric-sql/pglite');
  const { PrismaPGlite } = require('pglite-prisma-adapter');
  prisma = new PrismaClient({ adapter: new PrismaPGlite(new PGlite(dir)) } as any);
} else {
  prisma = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL });
}

(async () => {
  const password = process.env.TEST_ADMIN_PASSWORD;
  if (!password || password.length < 10) throw new Error('TEST_ADMIN_PASSWORD مطلوب (١٠ حروف على الأقل)');
  const firm = await prisma.firm.findFirstOrThrow();
  const role = await prisma.role.findUniqueOrThrow({ where: { firmId_key: { firmId: firm.id, key: 'ADMIN' } } });
  const existing = await prisma.user.findUnique({ where: { username: 'test-admin' } });
  const base = {
    firmId: firm.id,
    username: 'test-admin',
    fullNameAr: 'حساب اختبار (هيتشال)',
    jobTitle: 'اختبار',
    passwordHash: await bcrypt.hash(password, 10),
    mustChangePassword: false,
    isActive: true,
    deletedAt: null,
    twoFactorEnabled: false,
    twoFactorSecret: null,
    failedLoginCount: 0,
    lockedUntil: null,
  };
  const user = existing
    ? await prisma.user.update({ where: { id: existing.id }, data: base })
    : await prisma.user.create({ data: { ...base, userRoles: { create: [{ roleId: role.id }] } } });
  if (existing) {
    const has = await prisma.userRole.findFirst({ where: { userId: existing.id, roleId: role.id } });
    if (!has) await prisma.userRole.create({ data: { userId: existing.id, roleId: role.id } });
  }
  await prisma.twoFactorRecoveryCode.deleteMany({ where: { userId: user.id } });
  console.log('test-admin ready:', user.id);
  await prisma.$disconnect();
})();
