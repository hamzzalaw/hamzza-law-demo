/**
 * TOTP (RFC 6238) + base32 (RFC 4648) بدون أي مكتبة خارجية.
 * SHA-1، ٦ أرقام، خطوة ٣٠ ثانية — المتوافق مع Google Authenticator
 * وAuthy و1Password وMicrosoft Authenticator.
 */
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[\s-]/g, '').replace(/=+$/, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = ALPHABET.indexOf(ch);
    if (idx < 0) throw new Error('كود سري غير صالح');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** سر جديد: ٢٠ بايت عشوائية = ١٦٠ بت، زي ما توصي به RFC 4226. */
export function generateSecret(bytes = 20): string {
  return base32Encode(randomBytes(bytes));
}

/** كود HOTP/TOTP لخطوة زمنية معيّنة. */
export function hotp(secret: string, counter: number, digits = 6): string {
  const key = base32Decode(secret);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const bin =
    ((hmac[offset] & 0x7f) << 24) | ((hmac[offset + 1] & 0xff) << 16) | ((hmac[offset + 2] & 0xff) << 8) | (hmac[offset + 3] & 0xff);
  return String(bin % 10 ** digits).padStart(digits, '0');
}

export function totp(secret: string, at: number = Date.now(), step = 30, digits = 6): string {
  return hotp(secret, Math.floor(at / 1000 / step), digits);
}

/**
 * تحقّق مع هامش خطوة واحدة قبل وبعد (٣٠ ثانية لكل ناحية) عشان فرق
 * ساعة الجهاز. بيقبل بس الأكواد اللي عددها صحيح.
 */
export function verifyTotp(secret: string, code: string, at: number = Date.now(), window = 1, step = 30, digits = 6): boolean {
  const clean = String(code ?? '').replace(/\D/g, '');
  if (clean.length !== digits) return false;
  const counter = Math.floor(at / 1000 / step);
  const given = Buffer.from(clean);
  let ok = false;
  for (let i = -window; i <= window; i++) {
    const expected = Buffer.from(hotp(secret, counter + i, digits));
    if (expected.length === given.length && timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

/** رابط otpauth:// اللي بيتحوّل QR أو يتكتب بإيد في تطبيق المصادقة. */
export function otpauthUrl(params: { secret: string; account: string; issuer: string }): string {
  const label = encodeURIComponent(`${params.issuer}:${params.account}`);
  const query = new URLSearchParams({
    secret: params.secret,
    issuer: params.issuer,
    algorithm: 'SHA1',
    digits: '6',
    period: '30',
  });
  return `otpauth://totp/${label}?${query.toString()}`;
}
