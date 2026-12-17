/**
 * تشغيل التطوير كامل بأمر واحد: الخادم (4000) والموقع (3000).
 * بيستخدم PGlite (داتابيز مدمجة) والمستندات في .storage — مفيش أي خدمة خارجية.
 *
 *   npm run demo
 */
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const env = {
  ...process.env,
  PGLITE_DIR: resolve(root, '.pglite'),
  DOCUMENT_STORAGE_DIR: resolve(root, '.storage/documents'),
  JWT_SECRET: process.env.JWT_SECRET ?? 'dev-only-secret',
  REMINDER_WORKER: 'off',
  PORT: '4000',
  API_URL: 'http://localhost:4000/api',
};

const children = [];
function run(name, command, args, cwd) {
  const child = spawn(command, args, { cwd, env, stdio: 'inherit', shell: false });
  child.on('exit', (code) => {
    console.log(`[${name}] خرج بالكود ${code ?? 0} — بقفل الباقي`);
    shutdown(code ?? 0);
  });
  children.push(child);
  return child;
}

function shutdown(code) {
  for (const child of children) {
    if (!child.killed) child.kill('SIGTERM');
  }
  process.exit(code);
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

console.log('بشغّل الخادم والموقع… (Ctrl+C بيقفل الاتنين)');
run('api', 'npm', ['run', 'dev:api'], root);
run('web', 'npm', ['run', 'dev:web'], root);
