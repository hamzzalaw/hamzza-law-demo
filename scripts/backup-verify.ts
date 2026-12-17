/**
 * فحص دوري للنسخة الاحتياطية: بيفك التشفير، بيتأكد من البصمة والبيان،
 * وبيفتح الداتابيز المسترجعة ويقرا منها جداول حقيقية — يعني «النسخة بتسترجع فعلًا»
 * مش بس إن الملف موجود.
 *
 * الاستخدام:
 *   BACKUP_PASSPHRASE=... npx tsx scripts/backup-verify.ts backups/hamzza-backup-....tar.gz.enc
 *   BACKUP_PASSPHRASE=... npx tsx scripts/backup-verify.ts            # ياخد أحدث نسخة
 */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { PGlite } from '@electric-sql/pglite';
import { decryptFile, sameHash } from './lib/backup-crypto';

const OUT_DIR = resolve(process.env.BACKUP_DIR ?? 'backups');

function latestArchive(): string {
  const files = readdirSync(OUT_DIR)
    .filter((f) => f.endsWith('.tar.gz.enc'))
    .map((f) => join(OUT_DIR, f))
    .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
  if (files.length === 0) throw new Error('مفيش نسخ احتياطية في ' + OUT_DIR);
  return files[0];
}

(async () => {
  const archive = process.argv[2] ? resolve(process.argv[2]) : latestArchive();
  const passphrase = process.env.BACKUP_PASSPHRASE ?? '';
  if (!passphrase) throw new Error('BACKUP_PASSPHRASE مطلوب');
  if (!existsSync(archive)) throw new Error('النسخة مش موجودة: ' + archive);

  const started = Date.now();
  const stage = mkdtempSync(join(tmpdir(), 'hamzza-verify-'));
  const problems: string[] = [];

  // 1) البصمة
  const sidecar = `${archive}.sha256`;
  const actualHash = createHash('sha256').update(readFileSync(archive)).digest('hex');
  if (existsSync(sidecar)) {
    const expected = readFileSync(sidecar, 'utf8').trim().split(/\s+/)[0];
    if (!sameHash(expected, actualHash)) problems.push('البصمة مش مطابقة للملف الجانبي');
  } else {
    problems.push('مفيش ملف بصمة جانبّي');
  }

  // 2) فك التشفير
  const tarPath = join(stage, 'backup.tar.gz');
  decryptFile(archive, tarPath, passphrase);

  // 3) فك الضغط
  execFileSync('tar', ['-xzf', tarPath, '-C', stage], { stdio: 'inherit' });

  const manifestPath = join(stage, 'manifest.json');
  if (!existsSync(manifestPath)) problems.push('مفيش manifest.json');
  const manifest = existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : null;
  if (manifest) {
    for (const f of manifest.files ?? []) {
      if (!existsSync(join(stage, f.path))) problems.push('ملف ناقص في النسخة: ' + f.path);
    }
  }

  // 4) استرجاع حقيقي: نفتح الداتابيز ونقرا منها
  let counts: Record<string, number> = {};
  const dbDir = join(stage, 'pglite');
  if (existsSync(dbDir)) {
    const pg = new PGlite(dbDir);
    try {
      const tables = ['User', 'Client', 'Case', 'Document', 'AuditLog'];
      for (const table of tables) {
        const res = await pg.query<{ count: string }>(`SELECT count(*)::text AS count FROM "${table}"`);
        counts[table] = Number(res.rows[0]?.count ?? '0');
      }
      if ((counts.User ?? 0) < 1) problems.push('النسخة مفيهاش ولا مستخدم');
    } finally {
      await pg.close();
    }
  } else if (manifest?.mode === 'postgres') {
    const dump = join(stage, 'db.dump');
    if (!existsSync(dump)) problems.push('مفيش db.dump');
    else execFileSync('pg_restore', ['--list', dump], { stdio: 'ignore' });
  }

  rmSync(stage, { recursive: true, force: true });

  const result = {
    ok: problems.length === 0,
    archive: archive.split('/').pop(),
    bytes: statSync(archive).size,
    sha256: actualHash,
    restoredTables: counts,
    documentFiles: manifest?.documentFiles ?? null,
    tookMs: Date.now() - started,
    problems,
  };
  console.log(JSON.stringify(result, null, 2));
  if (!result.ok) process.exit(1);
})().catch((e) => {
  console.error(JSON.stringify({ ok: false, error: e?.message ?? String(e) }));
  process.exit(1);
});
