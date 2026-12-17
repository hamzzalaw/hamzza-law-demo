'use client';

import { useEffect } from 'react';

/** بيسجّل الـService Worker مرة واحدة لكل زائر، فالإشعارات والعمل بدون إنترنت يشتغلوا من غير ما يفتح الإعدادات. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
    const id = window.setTimeout(() => {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }, 1500);
    return () => window.clearTimeout(id);
  }, []);
  return null;
}
