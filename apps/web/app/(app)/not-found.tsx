import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md py-16 text-center">
      <div className="text-5xl">🔍</div>
      <h1 className="mt-4 text-xl font-bold text-navy">الصفحة أو السجل غير موجود</h1>
      <p className="muted mt-2">لو بتدور على قضية، ممكن تكون مش مصرح لك بالوصول إليها.</p>
      <Link href="/" className="btn-primary mt-6">رجوع للوحة التحكم</Link>
    </div>
  );
}
