/**
 * استرجاع نسخة احتياطية في مكان تاني (مش فوق الداتابيز الشغالة).
 *
 * الاستخدام:
 *   npx tsx scripts/restore.ts backups/hamzza-backup-....tar.gz /tmp/restore/.pglite /tmp/restore/documents
 *   أو مع Postgres: DATABASE_URL=postgresql://... npx tsx scripts/restore.ts backup.tar.gz --postgres /var/hamzza-demo/documents
 */
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

(async () => {
  // الصيغة: restore.ts <archive> [--pglite <dir>] [--docs <dir>]
  // أو القديمة: restore.ts <archive> <dbDir> <docsDir>
  const args = process.argv.slice(2);
  const archive = args[0];
  if (!archive) throw new Error('محتاج مسار النسخة الاحتياطية');
  let target: string | undefined;
  let docsTarget: string | undefined;
  if (args.includes('--pglite') || args.includes('--docs')) {
    for (let i = 1; i < args.length; i++) {
      if (args[i] === '--pglite') target = args[++i];
      else if (args[i] === '--docs') docsTarget = args[++i];
    }
  } else {
    target = args[1];
    docsTarget = args[2];
  }
  const stage = mkdtempSync(join(tmpdir(), 'hamzza-restore-'));
  execFileSync('tar', ['-xzf', resolve(archive), '-C', stage], { stdio: 'inherit' });

  const manifest = JSON.parse(readFileSync(join(stage, 'manifest.json'), 'utf8'));
  const out: Record<string, unknown> = { mode: manifest.mode, createdAt: manifest.createdAt };

  if (manifest.mode === 'pglite') {
    if (!target) throw new Error('محتاج مسار مجلد الداتابيز الهدف');
    const dest = resolve(target);
    rmSync(dest, { recursive: true, force: true });
    mkdirSync(dest, { recursive: true });
    cpSync(join(stage, 'pglite'), dest, { recursive: true });
    out.databaseDir = dest;
  } else {
    if (!process.env.DATABASE_URL) throw new Error('محتاج DATABASE_URL لقاعدة الهدف');
    execFileSync('pg_restore', ['--clean', '--if-exists', '--no-owner', '--no-privileges', `--dbname=${process.env.DATABASE_URL}`, join(stage, 'db.dump')], {
      stdio: 'inherit',
    });
    out.database = 'restored from db.dump';
  }

  if (docsTarget && existsSync(join(stage, 'documents'))) {
    const dest = resolve(docsTarget);
    mkdirSync(dest, { recursive: true });
    cpSync(join(stage, 'documents'), dest, { recursive: true });
    out.documentsDir = dest;
  }
  rmSync(stage, { recursive: true, force: true });
  console.log(JSON.stringify({ ok: true, ...out }, null, 2));
})().catch((e) => {
  console.error('restore failed:', e?.message ?? e);
  process.exit(1);
});
