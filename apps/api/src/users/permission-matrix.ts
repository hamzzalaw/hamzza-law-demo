/**
 * مصفوفة الصلاحيات في شاشة المستخدمين: ٨ وحدات × ٤ أفعال،
 * وكل خانة مربوطة بمفتاح صلاحية حقيقي. الخانة اللي ملهاش مفتاح
 * بتظهر مقفولة بسبب واضح — مش بنخترع صلاحية مش مفروضة في السيرفر.
 */
export type MatrixAction = 'view' | 'add' | 'edit' | 'delete';

export type MatrixModule = {
  key: string;
  nameAr: string;
  note?: string;
  cells: Record<MatrixAction, { key: string | null; note?: string }>;
};

export const ACTION_LABELS: Record<MatrixAction, string> = {
  view: 'عرض',
  add: 'إضافة',
  edit: 'تعديل',
  delete: 'حذف',
};

export const PERMISSION_MATRIX: MatrixModule[] = [
  {
    key: 'cases',
    nameAr: 'القضايا',
    cells: {
      view: { key: 'case:read' },
      add: { key: 'case:create' },
      edit: { key: 'case:update' },
      delete: { key: 'case:archive', note: 'الحذف هنا معناه الأرشفة (القضايا مش بتتمسح)' },
    },
  },
  {
    key: 'clients',
    nameAr: 'الموكلون',
    cells: {
      view: { key: 'client:read' },
      add: { key: 'client:create' },
      edit: { key: 'client:update' },
      delete: { key: null, note: 'مفيش حذف للموكلين في النظام' },
    },
  },
  {
    key: 'sessions',
    nameAr: 'الجلسات',
    cells: {
      view: { key: 'session:read' },
      add: { key: 'session:create' },
      edit: { key: 'session:decision', note: 'التعديل = تسجيل قرار الجلسة' },
      delete: { key: null, note: 'الجلسات مش بتتمسح — التاريخ بيفضل' },
    },
  },
  {
    key: 'documents',
    nameAr: 'المستندات',
    cells: {
      view: { key: 'document:read' },
      add: { key: 'document:upload' },
      edit: { key: null, note: 'تعديل المستند = إصدار جديد (بيتحكم فيه الرفع)' },
      delete: { key: 'document:delete' },
    },
  },
  {
    key: 'reports',
    nameAr: 'التقارير',
    cells: {
      view: { key: 'report:read' },
      add: { key: null, note: 'التقارير بتتولد من البيانات، مفيش إضافة يدوية' },
      edit: { key: null, note: 'مفيش تعديل لتقرير' },
      delete: { key: null, note: 'مفيش حذف لتقرير' },
    },
  },
  {
    key: 'archive',
    nameAr: 'الأرشفة',
    cells: {
      view: { key: 'case:read', note: 'عرض الأرشيف من صلاحية عرض القضايا' },
      add: { key: null, note: 'الأرشفة إجراء على القضية نفسها' },
      edit: { key: 'case:restore', note: 'التعديل = استرجاع من الأرشيف' },
      delete: { key: 'case:archive' },
    },
  },
  {
    key: 'users',
    nameAr: 'المستخدمون',
    note: 'صلاحية واحدة بتحكم الوحدة كلها',
    cells: {
      view: { key: 'user:manage' },
      add: { key: 'user:manage' },
      edit: { key: 'user:manage' },
      delete: { key: 'user:manage' },
    },
  },
  {
    key: 'settings',
    nameAr: 'الإعدادات',
    note: 'صلاحية واحدة بتحكم الوحدة كلها',
    cells: {
      view: { key: 'settings:manage' },
      add: { key: 'settings:manage' },
      edit: { key: 'settings:manage' },
      delete: { key: 'settings:manage' },
    },
  },
];

export const ALL_PERMISSION_KEYS: string[] = [
  'client:read', 'client:create', 'client:update',
  'case:read', 'case:read:all', 'case:create', 'case:update', 'case:status', 'case:archive', 'case:restore',
  'session:read', 'session:create', 'session:decision',
  'calendar:read', 'task:read', 'task:create', 'task:update',
  'document:read', 'document:upload', 'document:delete',
  'financial:read', 'financial:write',
  'deadline:read', 'deadline:review',
  'expert:read', 'expert:write',
  'report:read', 'user:manage', 'role:manage', 'audit:read', 'settings:manage',
];
