/**
 * تشفير النسخ الاحتياطية: AES-256-GCM بمفتاح مشتق من كلمة سر بـscrypt.
 * الملف الناتج: [16 بايت salt][12 بايت IV][16 بايت tag][المحتوى المشفّر]
 * والكلمة نفسها مش بتتخزن في أي حتة — لو ضاعت، النسخة مش بتتفتح.
 */
import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_BYTES = 32;

export function deriveKey(passphrase: string, salt: Buffer): Buffer {
  return scryptSync(passphrase, salt, KEY_BYTES);
}

export function encryptBuffer(plain: Buffer, passphrase: string): Buffer {
  if (!passphrase || passphrase.length < 8) throw new Error('كلمة سر التشفير لازم ٨ حروف على الأقل');
  const salt = randomBytes(SALT_BYTES);
  const iv = randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([salt, iv, tag, body]);
}

export function decryptBuffer(payload: Buffer, passphrase: string): Buffer {
  if (payload.length < SALT_BYTES + IV_BYTES + TAG_BYTES) throw new Error('ملف النسخة مش صالح');
  const salt = payload.subarray(0, SALT_BYTES);
  const iv = payload.subarray(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const tag = payload.subarray(SALT_BYTES + IV_BYTES, SALT_BYTES + IV_BYTES + TAG_BYTES);
  const body = payload.subarray(SALT_BYTES + IV_BYTES + TAG_BYTES);
  const key = deriveKey(passphrase, salt);
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]);
}

export function encryptFile(inputPath: string, outputPath: string, passphrase: string): { bytes: number } {
  const out = encryptBuffer(readFileSync(inputPath), passphrase);
  writeFileSync(outputPath, out, { mode: 0o600 });
  return { bytes: out.length };
}

export function decryptFile(inputPath: string, outputPath: string, passphrase: string): { bytes: number } {
  const out = decryptBuffer(readFileSync(inputPath), passphrase);
  writeFileSync(outputPath, out, { mode: 0o600 });
  return { bytes: out.length };
}

/** مقارنة ثابتة الزمن لبصمتين hex. */
export function sameHash(a: string, b: string): boolean {
  const ba = Buffer.from(a, 'hex');
  const bb = Buffer.from(b, 'hex');
  if (ba.length !== bb.length) return false;
  return timingSafeEqual(ba, bb);
}
