'use client';

import { useEffect, useState } from 'react';

/** Applies the user's saved theme to <html> and toggles it in one tap. */
export function ThemeToggle({ initial }: { initial: string }) {
  const [theme, setTheme] = useState(initial === 'dark' ? 'dark' : 'light');

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  async function toggle() {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      await fetch('/api/preferences', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ theme: next }) });
    } catch {
      /* the visual change already happened; the server catches up on the next tap */
    }
  }

  return (
    <button onClick={toggle} className="theme-toggle" title={theme === 'dark' ? 'الوضع النهاري' : 'الوضع الليلي'} type="button">
      {theme === 'dark' ? '☀' : '☾'}
      <span>{theme === 'dark' ? 'نهاري' : 'ليلي'}</span>
    </button>
  );
}
