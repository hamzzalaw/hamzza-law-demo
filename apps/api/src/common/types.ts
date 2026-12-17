import { ForbiddenException } from '@nestjs/common';

export interface AuthUser {
  id: string;
  firmId: string;
  email: string;
  fullNameAr: string;
  roles: string[];
  permissions: Set<string>;
  sessionId: string;
  /** جلسة جاية من رابط المعاينة (بدون باسورد) */
  previewSession?: boolean;
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

export function has(user: AuthUser, permission: string): boolean {
  return user.permissions.has(permission);
}

export function requirePermission(user: AuthUser, permission: string, messageAr: string) {
  if (!has(user, permission)) {
    throw new ForbiddenException(messageAr);
  }
}

/** Case-level scope: admins (case:read:all) see the whole firm; everyone else only their cases. */
export function caseScope(user: AuthUser) {
  if (has(user, 'case:read:all')) return {};
  return {
    OR: [
      { responsibleLawyerId: user.id },
      { lawyers: { some: { userId: user.id } } },
      { accessGrants: { some: { userId: user.id } } },
    ],
  };
}
