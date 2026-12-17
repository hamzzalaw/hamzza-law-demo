import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Applies every migration in database/migrations (sorted) to the embedded
 * development database, skipping the ones already applied. Production uses the
 * same SQL files through `prisma migrate deploy` (see README).
 *
 * Pass --fresh to drop the public schema first and rebuild from zero.
 */
(async () => {
  const dir = process.env.PGLITE_DIR;
  if (!dir) throw new Error('PGLITE_DIR is required');
  const fresh = process.argv.includes('--fresh');
  const pg = new PGlite(dir);
  if (fresh) {
    await pg.exec('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    console.log('dropped public schema (--fresh)');
  }
  await pg.exec(`CREATE TABLE IF NOT EXISTS "_dev_migrations" (
    name TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  const migrationsDir = resolve('database/migrations');
  for (const name of readdirSync(migrationsDir).sort()) {
    const done = await pg.query<{ name: string }>('SELECT name FROM "_dev_migrations" WHERE name = $1', [name]);
    if (done.rows.length > 0) {
      console.log('skip  ', name);
      continue;
    }
    await pg.exec(readFileSync(resolve(migrationsDir, name, 'migration.sql'), 'utf8'));
    await pg.query('INSERT INTO "_dev_migrations" (name) VALUES ($1)', [name]);
    console.log('applied', name);
  }
  await pg.close();
})();
