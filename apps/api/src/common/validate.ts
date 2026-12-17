import { BadRequestException, NotFoundException } from '@nestjs/common';

export function requiredString(value: unknown, fieldAr: string, max = 500): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new BadRequestException(`${fieldAr} مطلوب`);
  }
  const v = value.trim();
  if (v.length > max) throw new BadRequestException(`${fieldAr} أطول من المسموح`);
  return v;
}

export function optionalString(value: unknown, fieldAr: string, max = 5000): string | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new BadRequestException(`${fieldAr} غير صالح`);
  const v = value.trim();
  if (v.length > max) throw new BadRequestException(`${fieldAr} أطول من المسموح`);
  return v || null;
}

export function requiredInt(value: unknown, fieldAr: string, min = -99999, max = 99999): number {
  const n = typeof value === 'string' ? Number(value) : (value as number);
  if (typeof n !== 'number' || !Number.isFinite(n) || !Number.isInteger(n)) {
    throw new BadRequestException(`${fieldAr} يجب أن يكون رقمًا صحيحًا`);
  }
  if (n < min || n > max) throw new BadRequestException(`${fieldAr} خارج النطاق المسموح`);
  return n;
}

export function optionalDecimal(value: unknown, fieldAr: string): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' ? Number(value) : (value as number);
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0) {
    throw new BadRequestException(`${fieldAr} غير صالح`);
  }
  return n;
}

export function requiredDate(value: unknown, fieldAr: string): string {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new BadRequestException(`${fieldAr} يجب أن يكون تاريخًا بصيغة YYYY-MM-DD`);
  return v;
}

export function optionalDate(value: unknown, fieldAr: string): string | null {
  if (value === undefined || value === null || value === '') return null;
  return requiredDate(value, fieldAr);
}

export function optionalTime(value: unknown): string {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v) return '09:00';
  if (!/^\d{2}:\d{2}$/.test(v)) throw new BadRequestException('وقت الجلسة غير صالح');
  return v;
}

export function oneOf<T extends string>(value: unknown, allowed: readonly T[], fieldAr: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new BadRequestException(`${fieldAr} غير صالح`);
  }
  return value as T;
}

export function notFoundAr(messageAr: string): never {
  throw new NotFoundException(messageAr);
}
