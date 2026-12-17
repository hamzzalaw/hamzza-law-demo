/**
 * نسخة احتياطية واحدة كاملة: الداتابيز + ملفات المستندات + بيان (manifest).
 *
 * - على Postgres الحقيقي: pg_dump بصيغة custom (بتسترجع بـpg_restore).
 * - على PGlite في التطوير: بناخد مجلد الداتابيز نفسه (نفس ملفات Postgres).
 *
 * الاستخدام:
 *   PGLITE_DIR=.pglite DOCUMENT_STORAGE_DIR=.storage/documents npx tsx scripts/backup.ts
 *   DATABASE_URL=postgresql://... DOCUMENT_STORAGE_DIR=/var/hamzza-demo/documents npx tsx scripts/backup.ts
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { encryptFile } from './lib/backup-crypto';

const OUT_DIR = resolve(process.env.BACKUP_DIR ?? 'backups');
const STORAGE = process.env.DOCUMENT_STORAGE_DIR ? resolve(process.env.DOCUMENT_STORAGE_DIR) : null;
const PG_DIR = process.env.PGLITE_DIR ? resolve(process.env.PGLITE_DIR) : null;
const DATABASE_URL = process.env.DATABASE_URL;

function walk(dir: string, base = dir): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full, base));
    else out.push(full.slice(base.length + 1));
  }
  return out;
}

function countRows(): Record<string, number> {
  // counts عبر Prisma — نفس اللي النظام بيقراه
  return {};
}

(async () => {
  if (!PG_DIR && !DATABASE_URL) throw new Error('لازم PGLITE_DIR أو DATABASE_URL');
  mkdirSync(OUT_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
  const stage = mkdtempSync(join(tmpdir(), 'hamzza-backup-'));
  const mode = PG_DIR ? 'pglite' : 'postgres';

  if (PG_DIR) {
    cpSync(PG_DIR, join(stage, 'pglite'), { recursive: true });
  } else {
    execFileSync('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${join(stage, 'db.dump')}`, DATABASE_URL!], {
      stdio: 'inherit',
    });
  }
  if (STORAGE && existsSync(STORAGE)) cpSync(STORAGE, join(stage, 'documents'), { recursive: true });

  const files = walk(stage).map((rel) => ({ path: rel, bytes: statSync(join(stage, rel)).size }));
  const manifest = {
    createdAt: new Date().toISOString(),
    mode,
    database: PG_DIR ? 'embedded (PGlite data directory)' : 'postgres (pg_dump custom format)',
    documentsDir: STORAGE,
    documentFiles: STORAGE ? walk(STORAGE).length : 0,
    files,
    node: process.version,
  };
  writeFileSync(join(stage, 'manifest.json'), JSON.stringify(manifest, null, 2));

  const plain = join(OUT_DIR, `hamzza-backup-${stamp}.tar.gz`);
  execFileSync('tar', ['-czf', plain, '-C', stage, '.'], { stdio: 'inherit' });
  rmSync(stage, { recursive: true, force: true });

  // التشفير إجباري: من غير كلمة سر مفيش نسخة بتتكتب
  const passphrase = process.env.BACKUP_PASSPHRASE ?? '';
  if (!passphrase) throw new Error('BACKUP_PASSPHRASE مطلوب — النسخ بتتكتب مشفّرة بس');
  const out = `${plain}.enc`;
  encryptFile(plain, out, passphrase);
  rmSync(plain, { force: true });

  const hash = createHash('sha256').update(readFileSync(out)).digest('hex');
  writeFileSync(`${out}.sha256`, `${hash}  ${out.split('/').pop()}\n`);
  const size = statSync(out).size;
  const meta = {
    file: out.split('/').pop(),
    bytes: size,
    sha256: hash,
    mode,
    documents: manifest.documentFiles,
    encrypted: 'aes-256-gcm + scrypt',
    createdAt: manifest.createdAt,
  };
  writeFileSync(`${out}.json`, JSON.stringify(meta, null, 2));

  // نسخة تانية خارج مجلد النسخ (على قرص/مسار تاني)
  let offsite: string | null = null;
  const offsiteDir = process.env.BACKUP_OFFSITE_DIR;
  if (offsiteDir) {
    mkdirSync(offsiteDir, { recursive: true });
    const target = join(offsiteDir, out.split('/').pop()!);
    cpSync(out, target);
    cpSync(`${out}.sha256`, `${target}.sha256`);
    cpSync(`${out}.json`, `${target}.json`);
    offsite = target;
  }

  console.log(JSON.stringify({ ok: true, file: out, bytes: size, sha256: hash, mode, documents: manifest.documentFiles, offsite }, null, 2));
})().catch((e) => {
  console.error('backup failed:', e?.message ?? e);
  process.exit(1);
});
